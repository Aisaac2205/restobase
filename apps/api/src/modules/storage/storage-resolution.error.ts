/** Why a storage connection could not be used; the message is user-facing. */
export class StorageResolutionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageResolutionError';
  }
}
