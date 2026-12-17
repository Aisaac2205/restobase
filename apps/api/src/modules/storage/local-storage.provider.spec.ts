import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { Readable } from 'stream';
import { LocalStorageProvider } from './local-storage.provider';

const streamOf = (...chunks: string[]) => Readable.from(chunks.map((c) => Buffer.from(c)));

const filesUnder = async (dir: string) =>
  (await readdir(dir, { recursive: true, withFileTypes: true })).filter((e) => e.isFile()).map((e) => e.name);

describe('LocalStorageProvider', () => {
  let base: string;
  let rootA: string;
  let rootB: string;

  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), 'restobase-local-'));
    rootA = join(base, 'a');
    rootB = join(base, 'b');
  });

  afterEach(() => rm(base, { recursive: true, force: true }));

  it('writes the whole dump to every path and leaves no temporary file', async () => {
    const provider = new LocalStorageProvider([rootA, rootB]);
    const results = await provider.upload('shop/backup/x.dump', streamOf('hello ', 'world'));
    expect(results.map((r) => r.success)).toEqual([true, true]);
    for (const root of [rootA, rootB]) {
      expect(await readFile(join(root, 'shop', 'backup', 'x.dump'), 'utf8')).toBe('hello world');
      expect(await filesUnder(root)).toEqual(['x.dump']);
    }
  });

  it('succeeds while one path accepts the dump, reports the others, fails when none does', async () => {
    const blocked = join(base, 'blocked');
    await writeFile(blocked, 'not a directory');

    const results = await new LocalStorageProvider([blocked, rootB]).upload('shop/x.dump', streamOf('data'));

    expect(results[0]).toMatchObject({ index: 0, path: blocked, success: false, error: expect.any(String) });
    expect(results[1]).toMatchObject({ index: 1, path: rootB, success: true });
    expect(await readFile(join(rootB, 'shop', 'x.dump'), 'utf8')).toBe('data');
    await expect(
      new LocalStorageProvider([blocked]).upload('shop/y.dump', streamOf('data')),
    ).rejects.toThrow('No local path accepted shop/y.dump');
  });

  it('skips a kernel filesystem path instead of creating directories in it', async () => {
    const provider = new LocalStorageProvider(['/proc/restobase-dumps', rootB]);

    const results = await provider.upload('shop/x.dump', streamOf('data'));

    expect(results[0]).toMatchObject({ index: 0, success: false, error: expect.stringContaining('/proc') });
    expect(results[1]).toMatchObject({ index: 1, success: true });
    await expect(new LocalStorageProvider(['/sys/restobase']).checkHealth()).resolves.toMatchObject({
      status: 'down',
    });
  });

  it('removes partial files when the upload is aborted', async () => {
    const provider = new LocalStorageProvider([rootA]);
    const controller = new AbortController();
    const source = new Readable({ read() {} });
    source.push('partial');

    const upload = provider.upload('shop/x.dump', source, { abortSignal: controller.signal });
    setImmediate(() => controller.abort());

    await expect(upload).rejects.toThrow();
    expect(await filesUnder(rootA)).toEqual([]);
  });

  it.each(['', '../x', 'a/../../x', '/etc/passwd', 'a\0b', 'a\\..\\x', 'a//b', './x'])(
    'refuses the unsafe key %j',
    async (key) => {
      const provider = new LocalStorageProvider([rootA]);
      await expect(provider.upload(key, streamOf('x'))).rejects.toThrow();
      await expect(provider.download(key)).rejects.toThrow();
      await expect(provider.delete(key)).rejects.toThrow();
    },
  );

  it('reads from the next path when the first does not have the file', async () => {
    await mkdir(join(rootB, 'shop'), { recursive: true });
    await writeFile(join(rootB, 'shop', 'm.json'), '{"ok":true}');
    const provider = new LocalStorageProvider([rootA, rootB]);

    expect(await provider.downloadJson('shop/m.json')).toEqual({ ok: true });
    expect(await provider.getObjectSize('shop/m.json')).toBe(11);
    expect(await provider.getObjectSize('shop/missing.json')).toBeUndefined();
    await expect(provider.download('shop/missing.json')).rejects.toThrow('not found');
    // Asking for one copy reads only that path.
    await expect(provider.download('shop/m.json', { replica: 0 })).rejects.toThrow('not found');
    expect(await provider.downloadJson('shop/m.json', { replica: 1 })).toEqual({ ok: true });
  });

  it('lists the union of every path by prefix, once per key, without temporary files', async () => {
    const provider = new LocalStorageProvider([rootA, rootB]);
    await provider.upload('shop/backup/1.dump', streamOf('1'));
    await mkdir(join(rootB, 'shop', 'backup'), { recursive: true });
    await writeFile(join(rootB, 'shop', 'backup', '2.dump'), '22');
    await writeFile(join(rootB, 'shop', 'backup', '3.dump.abc.tmp'), 'partial');
    await mkdir(join(rootB, 'other'), { recursive: true });
    await writeFile(join(rootB, 'other', '4.dump'), '4');

    const listed = await provider.list('shop/');

    expect(listed.map((o) => o.key).sort()).toEqual(['shop/backup/1.dump', 'shop/backup/2.dump']);
    expect(listed.find((o) => o.key === 'shop/backup/2.dump')?.size).toBe(2);
    expect((await provider.list()).map((o) => o.key)).toContain('other/4.dump');
    // A path that does not exist yet lists as empty.
    expect(await new LocalStorageProvider([join(base, 'new')]).list('shop/')).toEqual([]);
  });

  it('deletes a key from every path', async () => {
    const provider = new LocalStorageProvider([rootA, rootB]);
    await provider.upload('shop/x.dump', streamOf('x'));

    const result = await provider.deleteMany(['shop/x.dump', 'shop/never-written.dump', '../bad']);

    expect(result.deleted).toEqual(['shop/x.dump', 'shop/never-written.dump']);
    expect(result.errors.map((e) => e.key)).toEqual(['../bad']);
    expect(await filesUnder(rootA)).toEqual([]);
    expect(await filesUnder(rootB)).toEqual([]);
  });

  it('signs download links only through the signer it was given, for safe keys', async () => {
    await expect(new LocalStorageProvider([rootA]).getSignedUrl('shop/x.dump')).rejects.toThrow();
    const signer = jest.fn(() => 'downloads/dump?token=t');
    const provider = new LocalStorageProvider([rootA], 'test', signer);

    expect(await provider.getSignedUrl('shop/x.dump', 900)).toBe('downloads/dump?token=t');
    expect(signer).toHaveBeenCalledWith('shop/x.dump', 900);
    await expect(provider.getSignedUrl('../etc/passwd')).rejects.toThrow();
  });

  it('is up while one path is writable, down when none is, and needs absolute paths', async () => {
    const blocked = join(base, 'blocked');
    await writeFile(blocked, 'not a directory');

    const partial = await new LocalStorageProvider([blocked, rootB]).checkHealth();
    expect(partial.status).toBe('up');
    expect(partial.error).toContain('path 1');

    expect((await new LocalStorageProvider([blocked]).checkHealth()).status).toBe('down');
    expect(() => new LocalStorageProvider([])).toThrow();
    expect(() => new LocalStorageProvider(['relative/dir'])).toThrow();
  });
});
