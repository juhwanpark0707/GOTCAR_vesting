import { locales, type Language } from "./i18n";
export const timeZones = [
  "Asia/Seoul",
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Asia/Tokyo",
  "Asia/Singapore",
];
export function wallTime(timestamp: number, zone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(timestamp));
  const get = (key: string) => parts.find((p) => p.type === key)!.value;
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:${get("second")}`;
}
// Resolve a selected wall-clock time through IANA rules. Reject DST gaps and
// overlaps instead of silently choosing a different instant.
export function wallTimeToUnix(input: string, zone: string): bigint {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(input))
    throw new Error("invalid-time");
  const normalized = input.length === 16 ? `${input}:00` : input;
  const naive = Date.parse(`${normalized}Z`);
  if (
    !Number.isFinite(naive) ||
    new Date(naive).toISOString().slice(0, 19) !== normalized
  )
    throw new Error("invalid-time");
  const offsets = new Set<number>();
  for (let hours = -36; hours <= 36; hours += 3) {
    const sample = naive + hours * 3_600_000;
    offsets.add(Date.parse(`${wallTime(sample, zone)}Z`) - sample);
  }
  const matches = [...offsets]
    .map((offset) => naive - offset)
    .filter((instant) => wallTime(instant, zone) === normalized);
  if (matches.length !== 1)
    throw new Error(matches.length ? "ambiguous-time" : "nonexistent-time");
  return BigInt(Math.floor(matches[0] / 1000));
}
export function formatTime(timestamp: bigint, zone: string, lang: Language) {
  return new Intl.DateTimeFormat(locales[lang], {
    timeZone: zone,
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZoneName: "shortOffset",
  }).format(new Date(Number(timestamp) * 1000));
}
