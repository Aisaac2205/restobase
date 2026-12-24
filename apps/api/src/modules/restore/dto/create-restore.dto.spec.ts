/// <reference types="jest" />
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { validationPipeOptions } from '../../../common/pipes/validation-pipe.options';
import { CreateRestoreDto } from './create-restore.dto';

// A restore needs a source: either the id of a completed backup or the key of a
// dump in object storage. These cases run through the same pipe options as the
// application, so they describe what POST /api/restores accepts and rejects.
describe('CreateRestoreDto source validation', () => {
  const pipe = new ValidationPipe(validationPipeOptions);
  const targetConnectionId = '00000000-0000-4000-8000-000000000001';
  const backupId = '00000000-0000-4000-8000-000000000002';
  const storageKey = 'billing/manual/2026-01-01.dump';
  const storageConnectionId = '00000000-0000-4000-8000-000000000003';

  const validate = (source: Record<string, unknown>) =>
    pipe.transform(
      { targetConnectionId, isDryRun: true, ...source },
      { type: 'body', metatype: CreateRestoreDto },
    ) as Promise<CreateRestoreDto>;

  describe('accepts', () => {
    it('a backup id alone', async () => {
      await expect(validate({ sourceBackupId: backupId })).resolves.toMatchObject({
        sourceBackupId: backupId,
      });
    });

    it('an object key with the storage connection it is in', async () => {
      await expect(validate({ storageKey, storageConnectionId })).resolves.toMatchObject({
        storageKey,
        storageConnectionId,
      });
    });
  });

  describe('rejects with 400', () => {
    const rejected: Array<[string, Record<string, unknown>]> = [
      ['neither field', {}],
      ['an undefined backup id and an undefined key', { sourceBackupId: undefined, storageKey: undefined }],
      ['null in both fields', { sourceBackupId: null, storageKey: null }],
      ['an empty backup id alone', { sourceBackupId: '' }],
      ['an empty object key alone', { storageKey: '' }],
      ['an object key without its storage connection', { storageKey }],
      ['an object key with a null storage connection', { storageKey, storageConnectionId: null }],
      ['a malformed storage connection', { storageKey, storageConnectionId: 'not-a-uuid' }],
      ['both fields empty', { sourceBackupId: '', storageKey: '' }],
      ['both sourceBackupId and storageKey together (SEC-09)', { sourceBackupId: backupId, storageKey, storageConnectionId }],
      ['a backup id next to an empty object key (SEC-09)', { sourceBackupId: backupId, storageKey: '' }],
      ['a malformed backup id alone', { sourceBackupId: 'not-a-uuid' }],
      ['a malformed backup id next to a valid key (SEC-09)', { sourceBackupId: 'not-a-uuid', storageKey, storageConnectionId }],
      ['a malformed backup id next to an empty key', { sourceBackupId: 'not-a-uuid', storageKey: '' }],
    ];

    it.each(rejected)('%s', async (_title, source) => {
      await expect(validate(source)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('names both source fields when neither is given', async () => {
      const error = (await validate({}).catch((e: unknown) => e)) as BadRequestException;
      const { message } = error.getResponse() as { message: string[] };

      expect(message.join(' ')).toMatch(/sourceBackupId/);
      expect(message.join(' ')).toMatch(/storageKey/);
    });
  });
});
