import { describe, expect, it } from "vitest";
import { ENGINE_DEFAULTS, isValidPort } from "./engine";

describe("isValidPort", () => {
  it.each(["1", "5432", "65535", " 3306 "])("accepts %j", (value) => {
    expect(isValidPort(value)).toBe(true);
  });

  it.each(["", "0", "65536", "70000", "-1", "1.5", "1e3", "abc"])("rejects %j", (value) => {
    expect(isValidPort(value)).toBe(false);
  });
});

describe("ENGINE_DEFAULTS", () => {
  it("hints each engine's own port and user", () => {
    expect(ENGINE_DEFAULTS.postgres).toEqual({ port: "5432", username: "postgres" });
    expect(ENGINE_DEFAULTS.mysql).toEqual({ port: "3306", username: "root" });
  });
});
