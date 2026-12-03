export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

// `Intl.supportedValuesOf` leaves UTC out and a stored zone may be one this
// browser does not list, so both are added to keep the select able to show it.
export function listTimeZones(current: string): string[] {
  const supported =
    typeof Intl.supportedValuesOf === "function"
      ? Intl.supportedValuesOf("timeZone")
      : [];
  return Array.from(new Set(["UTC", ...supported, current]));
}
