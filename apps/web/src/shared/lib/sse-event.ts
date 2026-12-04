function isTypedEvent<T extends { type: string }>(value: unknown): value is T {
  return (
    !!value &&
    typeof value === "object" &&
    "type" in value &&
    typeof value.type === "string"
  );
}

/**
 * Parses an SSE `message.data` payload. The API's global TransformInterceptor
 * wraps frames as `{ data: event }`, while bare events are also accepted.
 */
export function parseSseEvent<T extends { type: string }>(raw: unknown): T | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isTypedEvent<T>(parsed)) return parsed;
    if (
      parsed &&
      typeof parsed === "object" &&
      "data" in parsed &&
      isTypedEvent<T>(parsed.data)
    ) {
      return parsed.data;
    }
  } catch {
    // Malformed frames are ignored; callers settle state via terminal events or status polling.
  }
  return null;
}
