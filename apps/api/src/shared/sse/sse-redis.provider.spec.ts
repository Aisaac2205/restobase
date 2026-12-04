/// <reference types="jest" />
import { ConfigService } from '@nestjs/config';
import type { Redis } from 'ioredis';
import { createSseRedisClient } from './sse-redis.provider';

/** Empty config → buildRedisConnectionOptions falls back to localhost:6379. */
const emptyConfig = { get: () => undefined } as unknown as ConfigService;

describe('createSseRedisClient', () => {
  let client: Redis;

  afterEach(() => {
    // lazyConnect means no socket was opened; drop the client without a round-trip.
    client?.disconnect();
  });

  it('registers an error listener so a connection error is not an uncaughtException', () => {
    client = createSseRedisClient(emptyConfig, 'restobase-sse-publisher');

    expect(client.listenerCount('error')).toBeGreaterThanOrEqual(1);
    // With a listener present, emitting 'error' is handled rather than re-thrown.
    expect(() => client.emit('error', new Error('ECONNRESET'))).not.toThrow();
  });
});
