// What the API records for a copy it refused on a kernel filesystem: a message,
// since no filesystem call was made and there is no error code.
const KERNEL_FS_MESSAGE = "path is on /proc, /sys or /dev";

const REASON_KEYS = {
  ENOTDIR: "copies.reason.notDirectory",
  EEXIST: "copies.reason.notDirectory",
  EACCES: "copies.reason.denied",
  EPERM: "copies.reason.denied",
  ENOSPC: "copies.reason.diskFull",
  EDQUOT: "copies.reason.diskFull",
  EROFS: "copies.reason.readOnly",
  ENOENT: "copies.reason.notFound",
  EIO: "copies.reason.diskError",
  [KERNEL_FS_MESSAGE]: "copies.reason.kernelPath",
} as const;

type CopyErrorKey = (typeof REASON_KEYS)[keyof typeof REASON_KEYS] | "copies.reason.unknown";

const isKnown = (error: string): error is keyof typeof REASON_KEYS => Object.hasOwn(REASON_KEYS, error);

/** The `dumps` translation key that explains why a copy was not saved. */
export function copyErrorKey(error: string | undefined): CopyErrorKey {
  return error !== undefined && isKnown(error) ? REASON_KEYS[error] : "copies.reason.unknown";
}
