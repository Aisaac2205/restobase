import { posix } from 'path';

// Kernel pseudo-filesystems are never a backup destination, and Node's
// recursive mkdir under /proc never settles: each attempt pins a libuv thread
// for good, until every later fs call (health included) hangs.
const KERNEL_FS_ROOTS = new Set(['proc', 'sys', 'dev']);

/** True for a POSIX path on /proc, /sys or /dev, or below them. */
export function isKernelFsPath(path: string): boolean {
  const trimmed = path.trim();
  if (!trimmed.startsWith('/')) return false;
  const [first] = posix.normalize(trimmed).split('/').filter(Boolean);
  return first !== undefined && KERNEL_FS_ROOTS.has(first);
}
