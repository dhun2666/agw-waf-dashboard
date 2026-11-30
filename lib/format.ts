import type { RangeKey } from "./types";

export const RANGE_OPTIONS: Array<{ key: RangeKey; label: string; minutes: number; granularity: string; ago: string }> = [
  { key: "15m", label: "15 min", minutes: 15, granularity: "PT1M", ago: "15m" },
  { key: "1h", label: "1 hour", minutes: 60, granularity: "PT1M", ago: "1h" },
  { key: "6h", label: "6 hours", minutes: 360, granularity: "PT5M", ago: "6h" },
  { key: "24h", label: "24 hours", minutes: 1440, granularity: "PT15M", ago: "24h" },
  { key: "all", label: "All logs", minutes: 0, granularity: "PT15M", ago: "all" },
];

export function normalizeRange(input: string | null): RangeKey {
  return RANGE_OPTIONS.some((r) => r.key === input) ? (input as RangeKey) : "1h";
}

export function rangeOption(range: RangeKey) {
  return RANGE_OPTIONS.find((r) => r.key === range) ?? RANGE_OPTIONS[1];
}

export function rangeStart(range: RangeKey): Date {
  if (range === "all") return new Date(0);
  return new Date(Date.now() - rangeOption(range).minutes * 60_000);
}

export function compact(value: number): string {
  if (!Number.isFinite(value)) return "—";
  if (Math.abs(value) >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`;
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (Math.abs(value) >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

export function number(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

export function ms(value: number): string {
  if (!Number.isFinite(value)) return "—";
  if (value >= 1000) return `${(value / 1000).toFixed(2)} s`;
  return `${Math.round(value)} ms`;
}

export function bytes(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let n = value;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${n.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function percent(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return `${value.toFixed(2)}%`;
}

export function timeLabel(iso: string, timezone: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso.slice(11, 19);
  }
}

export function dateTimeLabel(iso: string, timezone: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso.replace("T", " ").slice(0, 19);
  }
}

export function isoNow(): string {
  return new Date().toISOString();
}

export function deltaText(current: number, previous: number, suffix = ""): string | undefined {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return undefined;
  const change = ((current - previous) / previous) * 100;
  const sign = change >= 0 ? "+" : "";
  return `${sign}${change.toFixed(1)}%${suffix}`;
}
