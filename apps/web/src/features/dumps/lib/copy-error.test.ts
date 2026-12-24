import { describe, expect, it } from "vitest";
import en from "@/locales/en/dumps.json";
import es from "@/locales/es/dumps.json";
import { copyErrorKey } from "./copy-error";

describe("copyErrorKey", () => {
  it.each([
    ["ENOTDIR", "copies.reason.notDirectory"],
    ["EACCES", "copies.reason.denied"],
    ["ENOSPC", "copies.reason.diskFull"],
    ["EROFS", "copies.reason.readOnly"],
    ["ENOENT", "copies.reason.notFound"],
    ["path is on /proc, /sys or /dev", "copies.reason.kernelPath"],
    ["toString", "copies.reason.unknown"],
    [undefined, "copies.reason.unknown"],
  ])("explains %s in both languages", (error, key) => {
    expect(copyErrorKey(error)).toBe(key);
    expect(es).toHaveProperty([key]);
    expect(en).toHaveProperty([key]);
  });
});
