import type { SelectOption } from "@/components/select";

/** True for any IANA timezone the runtime knows. */
export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function offset(tz: string, at: Date): string {
  const part = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName")?.value;
  return part === "GMT" ? "GMT+0" : (part ?? "");
}

/** Every timezone, labelled by city with its region and current GMT offset, sorted by offset. */
export function timezoneOptions(at = new Date()): SelectOption[] {
  const all = Array.from(new Set(["UTC", ...Intl.supportedValuesOf("timeZone")]));
  return all
    .map((tz) => {
      const parts = tz.split("/");
      const city = (parts.at(-1) ?? tz).replaceAll("_", " ");
      const region = parts.length > 1 ? parts.slice(0, -1).join(" / ").replaceAll("_", " ") : "";
      const off = offset(tz, at);
      return { value: tz, label: city, hint: region ? `${region}, ${off}` : off, sortKey: offsetMinutes(off) };
    })
    .sort((a, b) => a.sortKey - b.sortKey || a.label.localeCompare(b.label))
    .map(({ sortKey: _s, ...o }) => o);
}

function offsetMinutes(off: string): number {
  const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(off);
  if (!m) return 0;
  const mins = Number(m[2]) * 60 + Number(m[3] ?? 0);
  return m[1] === "-" ? -mins : mins;
}
