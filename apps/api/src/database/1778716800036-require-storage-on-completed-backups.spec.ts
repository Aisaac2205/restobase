import { RequireStorageOnCompletedBackups1778716800036 } from './migrations/1778716800036-require-storage-on-completed-backups';

const createQueryRunner = (unpinned: number) => {
  const queries: string[] = [];
  return {
    queries,
    queryRunner: {
      query: async (statement: string): Promise<Array<{ count: number }> | undefined> => {
        queries.push(statement.replace(/\s+/g, ' ').trim());
        return /count\(\*\)/i.test(statement) ? [{ count: unpinned }] : undefined;
      },
    },
  };
};

describe('RequireStorageOnCompletedBackups1778716800036', () => {
  const migration = new RequireStorageOnCompletedBackups1778716800036();

  it('requires a storage connection on completed backups with a file, and only on those', async () => {
    const { queryRunner, queries } = createQueryRunner(0);

    await migration.up(queryRunner as never);

    expect(queries[0]).toContain(
      `WHERE "status" = 'completed' AND "fileKey" IS NOT NULL AND "storageConnectionId" IS NULL`,
    );
    expect(queries[1]).toContain(
      `CHECK ("status" <> 'completed' OR "fileKey" IS NULL OR "storageConnectionId" IS NOT NULL)`,
    );
  });

  it('aborts, touching nothing, with how many backups are left and how to link them', async () => {
    const { queryRunner, queries } = createQueryRunner(3);

    await expect(migration.up(queryRunner as never)).rejects.toThrow(
      /3 completed backup\(s\).*latest 1\.x release.*R2_\*/s,
    );
    expect(queries).toHaveLength(1);
  });

  it('drops the constraint on down', async () => {
    const { queryRunner, queries } = createQueryRunner(0);

    await migration.down(queryRunner as never);

    expect(queries[0]).toContain('DROP CONSTRAINT IF EXISTS "CHK_backup_jobs_completed_storage"');
  });
});
