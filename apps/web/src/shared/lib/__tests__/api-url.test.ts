import { describe, expect, it } from "vitest";
import { resolveApiUrl } from "../api-url";

describe("resolveApiUrl", () => {
  it("keeps an absolute URL, such as an S3 presigned link", () => {
    const signed = "https://bucket.s3.amazonaws.com/dump?X-Amz-Signature=abc";
    expect(resolveApiUrl(signed, "/api", "https://panel.example.com")).toBe(signed);
  });

  it("resolves a relative link against a same-origin API base", () => {
    expect(resolveApiUrl("downloads/dump?token=a.b", "/api", "https://panel.example.com")).toBe(
      "https://panel.example.com/api/downloads/dump?token=a.b",
    );
  });

  it("resolves a relative link against an API on another origin", () => {
    expect(
      resolveApiUrl("downloads/dump?token=a.b", "https://api.example.com/api/", "https://panel.example.com"),
    ).toBe("https://api.example.com/api/downloads/dump?token=a.b");
  });
});
