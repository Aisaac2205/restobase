import { describe, it, expect } from "vitest";
import { parseSseEvent } from "./sse-event";

describe("parseSseEvent", () => {
  it("parses bare SSE event payloads", () => {
    const raw = JSON.stringify({ type: "progress", payload: { percent: 50 } });
    expect(parseSseEvent(raw)).toEqual({ type: "progress", payload: { percent: 50 } });
  });

  it("unwraps events wrapped by the API TransformInterceptor", () => {
    const raw = JSON.stringify({
      data: { type: "completed", payload: { jobId: "job-1" } },
    });
    expect(parseSseEvent(raw)).toEqual({
      type: "completed",
      payload: { jobId: "job-1" },
    });
  });

  it("returns null for non-string, malformed, or untyped frames", () => {
    expect(parseSseEvent(null)).toBeNull();
    expect(parseSseEvent("{bad json")).toBeNull();
    expect(parseSseEvent(JSON.stringify({ payload: 1 }))).toBeNull();
    expect(parseSseEvent(JSON.stringify({ data: { type: 123 } }))).toBeNull();
  });
});
