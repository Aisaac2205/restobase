import type { APIRequestContext } from '@playwright/test';
import { expectSuccessEnvelope } from './envelope';
import { S3_REGION, S3_STACK_URL, storageSettings } from './env';

/** The storage connection the suite registers for the stack's Garage bucket. */
export const E2E_STORAGE_NAME = 'E2E Garage';
export const E2E_STORAGE_COLOR = '#06b6d4';

interface ListedStorageConnection {
  id: string;
  name: string;
  isDefault: boolean;
}

/**
 * Makes the stack's Garage bucket the default storage connection, the way an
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
        color: E2E_STORAGE_COLOR,
        isDefault: true,
        // The api reaches Garage by its service name inside the compose network.
        endpoint: S3_STACK_URL,
        region: S3_REGION,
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
