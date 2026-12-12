import type { APIRequestContext } from '@playwright/test';
import { expectSuccessEnvelope } from './envelope';
import { MINIO_STACK_URL, storageSettings } from './env';

/** The storage connection the suite registers for the stack's MinIO bucket. */
export const E2E_STORAGE_NAME = 'E2E MinIO';

interface ListedStorageConnection {
  id: string;
  name: string;
  isDefault: boolean;
}

/**
 * Makes the stack's MinIO bucket the default storage connection, the way an
 * admin would from the Storage page, so new backups land where the specs look
 * for them. Idempotent: a later run against the same stack finds the
 * connection and only makes sure it is still the default.
 */
export async function ensureE2eStorage(api: APIRequestContext): Promise<void> {
  const connections = await expectSuccessEnvelope<ListedStorageConnection[]>(await api.get('storage'));
  const existing = connections.find((connection) => connection.name === E2E_STORAGE_NAME);

  if (existing) {
    if (!existing.isDefault) {
      await expectSuccessEnvelope(await api.patch(`storage/${existing.id}`, { data: { isDefault: true } }));
    }
    return;
  }

  const { accessKeyId, secretAccessKey, bucket } = storageSettings();
  await expectSuccessEnvelope(
    await api.post('storage', {
      data: {
        name: E2E_STORAGE_NAME,
        storageType: 's3',
        color: '#06b6d4',
        isDefault: true,
        // The api reaches MinIO by its service name inside the compose network.
        endpoint: MINIO_STACK_URL,
        // No region: the provider then signs with `auto`, which MinIO accepts
        // when it has none configured (support/storage.ts does the same).
        bucket,
        // A bare service name cannot serve `<bucket>.<host>` addressing.
        forcePathStyle: true,
        accessKey: accessKeyId,
        secretKey: secretAccessKey,
      },
    }),
    201,
  );
}
