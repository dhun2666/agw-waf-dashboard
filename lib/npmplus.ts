import { exec } from "node:child_process";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";
import { gunzipSync } from "node:zlib";
import type { DashboardConfig } from "./config";
import { compact, deltaText, ms, number, percent, rangeOption, rangeStart } from "./format";
import type {
  Kpi,
  MetricSeries,
  NpmplusAccessLogRow,
  NpmplusBlockResult,
  NpmplusBlockRule,
  NpmplusErrorLogRow,
  NpmplusHostCount,
  NpmplusLogsResponse,
  NpmplusMetricsResponse,
  NpmplusRulesResponse,
  NpmplusStatusCount,
  RangeKey,
  SeriesPoint,
} from "./types";

const execAsync = promisify(exec);

const MONTHS: Record<string, number> = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
};

const ACCESS_RE =
  /^\[([^\]]+)\]\s+(\S+)\s+(\S+)\s+(\S+)\s+"([^"]*)"\s+(\d{3})\s+(\S+)\s+(\S+)\s+(\S+)\s+(.*)$/;
const ERROR_RE = /^(\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}) \[(\w+)\] (\d+)#(\d+): (.*)$/;
const DENY_RE = /^\s*deny\s+([^\s;]+)\s*;\s*$/;

function parseAccessTime(value: string): Date | null {
  const match = value.match(/^(\d{2})\/([A-Za-z]{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2})$/);
  if (!match) return null;
  const month = MONTHS[match[2]];
  if (month === undefined) return null;
  const local = Date.UTC(Number(match[3]), month, Number(match[1]), Number(match[4]), Number(match[5]), Number(match[6]));
  const offset = (Number(match[8]) * 60 + Number(match[9])) * 60_000;
  return new Date(local - (match[7] === "+" ? offset : -offset));
}

function parseErrorTime(value: string): Date | null {
  const match = value.match(/^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
  if (!match) return null;
  // NPMplus logs error.log in the container's local timezone (TZ=Asia/Seoul here).
  const local = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6]));
  return new Date(local - 9 * 60 * 60_000);
}

export function parseAccessLine(line: string): NpmplusAccessLogRow | null {
  const match = line.match(ACCESS_RE);
  if (!match) return null;
  const time = parseAccessTime(match[1]);
  const request = match[5].match(/^(\S+)\s+(\S+)\s+(\S+)$/);
  if (!time || !request) return null;
  return {
    time: time.toISOString(),
    host: match[2],
    clientIp: match[3],
    requestTime: Number(match[4]) || 0,
    method: request[1],
    uri: request[2],
    protocol: request[3],
    status: Number(match[6]),
    bodyBytes: Number(match[7]) || 0,
    sentBytes: Number(match[8]) || 0,
    referer: match[9] === "-" ? "" : match[9],
    userAgent: match[10] ?? "",
  };
}

export function parseErrorLine(line: string): NpmplusErrorLogRow | null {
  const match = line.match(ERROR_RE);
  if (!match) return null;
  const time = parseErrorTime(match[1]);
  if (!time) return null;
  const message = match[5];
  const client = message.match(/client:\s*([^,]+)/)?.[1] ?? "";
  const server = message.match(/server:\s*([^,]+)/)?.[1] ?? "";
  return {
    time: time.toISOString(),
    level: match[2],
    message,
    client: client.trim(),
    server: server.trim(),
    raw: line,
  };
}

interface LogRead {
  lines: string[];
  files: string[];
  partial: boolean;
}

async function listLogFiles(path: string): Promise<string[]> {
  const dir = dirname(path);
  const base = basename(path);
  try {
    const names = await readdir(dir);
    const candidates = names.filter((name) => {
      if (name === base) return true;
      if (!name.startsWith(`${base}.`)) return false;
      return /^\d+(?:\.gz)?$/.test(name.slice(base.length + 1));
    });
    return candidates
      .sort((a, b) => {
        if (a === base) return 1;
        if (b === base) return -1;
        const rotation = (name: string) => Number(name.slice(base.length + 1).replace(/\.gz$/, ""));
        return rotation(a) - rotation(b);
      })
      .map((name) => join(dir, name));
  } catch {
    return [path];
  }
}

async function readOneLog(path: string): Promise<{ lines: string[]; ok: boolean }> {
  try {
    const buffer = await readFile(path);
    const text = path.endsWith(".gz") ? gunzipSync(buffer).toString("utf8") : buffer.toString("utf8");
    return { lines: text.split(/\r?\n/).filter(Boolean), ok: true };
  } catch {
    return { lines: [], ok: false };
  }
}

async function readLogLines(path: string): Promise<LogRead> {
  const files = await listLogFiles(path);
  const results = await Promise.all(files.map(readOneLog));
  return {
    lines: results.flatMap((result) => result.lines),
    files: files.map((file) => basename(file)),
    partial: results.some((result) => !result.ok),
  };
}

function filterAccess(rows: NpmplusAccessLogRow[], start: Date, end: Date): NpmplusAccessLogRow[] {
  return rows.filter((row) => {
    const time = new Date(row.time).getTime();
    return time >= start.getTime() && time <= end.getTime();
  });
}

function filterErrors(rows: NpmplusErrorLogRow[], start: Date, end: Date): NpmplusErrorLogRow[] {
  return rows.filter((row) => {
    const time = new Date(row.time).getTime();
    return time >= start.getTime() && time <= end.getTime();
  });
}

interface LogFilters {
  status?: string;
  host?: string;
  level?: string;
  q?: string;
}

function matchesAccessFilter(row: NpmplusAccessLogRow, filters: LogFilters): boolean {
  if (filters.status && `${Math.floor(row.status / 100)}xx` !== filters.status) return false;
  if (filters.host && row.host.toLowerCase() !== filters.host.toLowerCase()) return false;
  if (filters.q) {
    const needle = filters.q.toLowerCase();
    return [row.host, row.clientIp, row.method, row.uri, row.status, row.referer, row.userAgent].some((value) =>
      String(value ?? "").toLowerCase().includes(needle),
    );
  }
  return true;
}

function matchesErrorFilter(row: NpmplusErrorLogRow, filters: LogFilters): boolean {
  if (filters.level && row.level.toLowerCase() !== filters.level.toLowerCase()) return false;
  if (filters.q) {
    const needle = filters.q.toLowerCase();
    return [row.level, row.client, row.server, row.message, row.raw].some((value) =>
      String(value ?? "").toLowerCase().includes(needle),
    );
  }
  return true;
}

async function accessRows(config: DashboardConfig): Promise<{ rows: NpmplusAccessLogRow[]; partial: boolean; files: string[] }> {
  const { lines, partial, files } = await readLogLines(config.npmplusAccessLog);
  return { rows: lines.map(parseAccessLine).filter((row): row is NpmplusAccessLogRow => Boolean(row)), partial, files };
}

async function errorRows(config: DashboardConfig): Promise<{ rows: NpmplusErrorLogRow[]; partial: boolean; files: string[] }> {
  const { lines, partial, files } = await readLogLines(config.npmplusErrorLog);
  return { rows: lines.map(parseErrorLine).filter((row): row is NpmplusErrorLogRow => Boolean(row)), partial, files };
}

function bucketMs(range: RangeKey): number {
  if (range === "15m") return 60_000;
  if (range === "1h") return 60_000;
  if (range === "6h") return 5 * 60_000;
  return 15 * 60_000;
}

function buildBuckets(range: RangeKey, start: Date, end: Date) {
  const size = bucketMs(range);
  const count = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / size));
  return {
    size,
    count,
    index: (iso: string) => Math.min(count - 1, Math.max(0, Math.floor((new Date(iso).getTime() - start.getTime()) / size))),
    time: (index: number) => new Date(start.getTime() + index * size).toISOString(),
  };
}

function seriesFromBuckets(
  buckets: ReturnType<typeof buildBuckets>,
  values: number[],
  key: string,
  label: string,
  unit: MetricSeries["unit"],
): MetricSeries {
  return {
    key,
    label,
    unit,
    points: values.map((value, index) => ({ t: buckets.time(index), v: value })) as SeriesPoint[],
  };
}

export async function npmplusMetrics(config: DashboardConfig, range: RangeKey): Promise<NpmplusMetricsResponse> {
  if (!config.npmplusAccessLog) throw new Error("NPMPLUS_LOG_DIR or NPMPLUS_ACCESS_LOG is required");
  const { rows: allRows, partial, files } = await accessRows(config);
  const end = new Date();
  const earliest = allRows.length
    ? new Date(Math.min(...allRows.map((row) => new Date(row.time).getTime())))
    : new Date(end.getTime() - 24 * 60 * 60_000);
  const start = range === "all" ? earliest : rangeStart(range);
  const rows = filterAccess(allRows, start, end);
  const buckets = buildBuckets(range, start, end);
  const requests = new Array(buckets.count).fill(0);
  const failed = new Array(buckets.count).fill(0);
  const latency = new Array(buckets.count).fill(0);
  const latencyCounts = new Array(buckets.count).fill(0);
  const bytes = new Array(buckets.count).fill(0);
  const hosts = new Map<string, { count: number; errors: number; latency: number }>();
  const uris = new Map<string, { count: number; errors: number }>();
  const statusBuckets = new Map<string, number>();

  for (const row of rows) {
    const index = buckets.index(row.time);
    requests[index] += 1;
    const isError = row.status >= 500;
    if (isError) failed[index] += 1;
    latency[index] += row.requestTime;
    latencyCounts[index] += 1;
    bytes[index] += row.sentBytes;
    const host = hosts.get(row.host) ?? { count: 0, errors: 0, latency: 0 };
    host.count += 1;
    host.errors += isError ? 1 : 0;
    host.latency += row.requestTime;
    hosts.set(row.host, host);
    const uri = uris.get(row.uri) ?? { count: 0, errors: 0 };
    uri.count += 1;
    uri.errors += isError ? 1 : 0;
    uris.set(row.uri, uri);
    const statusKey = `${Math.floor(row.status / 100)}xx`;
    statusBuckets.set(statusKey, (statusBuckets.get(statusKey) ?? 0) + 1);
  }

  const latencySeries = latency.map((value, index) => (latencyCounts[index] ? (value / latencyCounts[index]) * 1000 : 0));
  const totalRequests = rows.length;
  const totalErrors = rows.filter((row) => row.status >= 500).length;
  const avgMs = totalRequests ? (rows.reduce((sum, row) => sum + row.requestTime, 0) / totalRequests) * 1000 : 0;
  const totalBytes = rows.reduce((sum, row) => sum + row.sentBytes, 0);
  const errorRate = totalRequests ? (totalErrors / totalRequests) * 100 : 0;
  const firstHalf = Math.max(1, Math.floor(requests.length / 2));
  const firstHalfCount = requests.slice(0, firstHalf).reduce((sum, value) => sum + value, 0);
  const secondHalfCount = requests.slice(firstHalf).reduce((sum, value) => sum + value, 0);

  const hostRows: NpmplusHostCount[] = [...hosts.entries()]
    .map(([host, value]) => ({
      host,
      count: value.count,
      errors: value.errors,
      avgMs: value.count ? (value.latency / value.count) * 1000 : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const statusOrder = ["2xx", "3xx", "4xx", "5xx"];
  const statuses: NpmplusStatusCount[] = statusOrder.map((code) => ({
    code,
    label: code === "2xx" ? "2xx success" : code === "3xx" ? "3xx redirect" : code === "4xx" ? "4xx client" : "5xx server",
    count: statusBuckets.get(code) ?? 0,
  }));

  const topUris = [...uris.entries()]
    .map(([uri, value]) => ({ uri, count: value.count, errors: value.errors }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const kpis: Kpi[] = [
    {
      key: "requests",
      label: "Requests",
      value: compact(totalRequests),
      raw: totalRequests,
      hint: "NPMplus access.log + rotated · selected window",
      tone: "neutral",
      delta: deltaText(secondHalfCount, firstHalfCount),
    },
    {
      key: "failed",
      label: "5xx rate",
      value: percent(errorRate),
      raw: errorRate,
      hint: `${number(totalErrors)} server errors`,
      tone: errorRate > 2 ? "bad" : errorRate > 0.5 ? "warn" : "good",
    },
    {
      key: "latency",
      label: "Avg request time",
      value: ms(avgMs),
      raw: avgMs,
      hint: "Upstream request time · access.log + rotated",
      tone: avgMs > 500 ? "bad" : avgMs > 200 ? "warn" : "good",
    },
    {
      key: "hosts",
      label: "Active hosts",
      value: number(hosts.size),
      raw: hosts.size,
      hint: "Distinct Host headers",
      tone: "neutral",
    },
    {
      key: "bytes",
      label: "Bytes sent",
      value: compact(totalBytes),
      raw: totalBytes,
      hint: "Sent bytes · access.log + rotated",
      tone: "neutral",
    },
  ];

  return {
    source: "npmplus",
    range,
    generatedAt: new Date().toISOString(),
    logFile: config.npmplusAccessLog,
    files,
    kpis,
    series: [
      seriesFromBuckets(buckets, requests, "requests", "Requests", "count"),
      seriesFromBuckets(buckets, failed, "failed", "5xx errors", "count"),
      seriesFromBuckets(buckets, latencySeries, "latency", "Request time", "ms"),
      seriesFromBuckets(buckets, bytes, "bytes", "Bytes sent", "bytes"),
    ],
    statuses,
    hosts: hostRows,
    topUris,
    totalRequests,
    totalErrors,
    ...(partial ? { partial: true } : {}),
  } as NpmplusMetricsResponse;
}

export async function npmplusLogs(
  config: DashboardConfig,
  range: RangeKey,
  kind: "access" | "error",
  limitInput = 500,
  offsetInput = 0,
  filters: LogFilters = {},
): Promise<NpmplusLogsResponse> {
  const limit = Math.min(2000, Math.max(1, Math.trunc(limitInput) || 500));
  const offset = Math.max(0, Math.trunc(offsetInput) || 0);
  const end = new Date();

  const source = kind === "access" ? accessRows(config) : errorRows(config);
  const { rows, partial, files } = await source;
  const earliest = rows.length
    ? new Date(Math.min(...rows.map((row) => new Date(row.time).getTime())))
    : new Date(end.getTime() - 24 * 60 * 60_000);
  const start = range === "all" ? earliest : rangeStart(range);
  const filtered = (
    kind === "access"
      ? filterAccess(rows as NpmplusAccessLogRow[], start, end).filter((row) => matchesAccessFilter(row, filters))
      : filterErrors(rows as NpmplusErrorLogRow[], start, end).filter((row) => matchesErrorFilter(row, filters))
  ).sort((a, b) => b.time.localeCompare(a.time));
  const page = filtered.slice(offset, offset + limit);

  return {
    source: "npmplus",
    kind,
    range,
    generatedAt: new Date().toISOString(),
    rows: page,
    partial,
    total: filtered.length,
    limit,
    offset,
    hasMore: offset + page.length < filtered.length,
    files,
  } as NpmplusLogsResponse;
}

async function readBlockRules(path: string): Promise<NpmplusBlockRule[]> {
  try {
    const text = await readFile(path, "utf8");
    return text
      .split(/\r?\n/)
      .map((line) => {
        const match = line.match(DENY_RE);
        return match ? { address: match[1], line } : null;
      })
      .filter((rule): rule is NpmplusBlockRule => Boolean(rule));
  } catch {
    return [];
  }
}

async function reloadNpmplus(config: DashboardConfig): Promise<string | undefined> {
  if (!config.npmplusReloadCommand) {
    return "Rule written to the custom Nginx file. Reload NPMplus to apply it (set NPMPLUS_RELOAD_COMMAND to automate this).";
  }
  try {
    await execAsync(config.npmplusReloadCommand, { timeout: 20_000 });
    return undefined;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Rule written, but Nginx reload failed: ${message}`);
  }
}

export async function npmplusRules(config: DashboardConfig): Promise<NpmplusRulesResponse> {
  return {
    source: "npmplus",
    configured: Boolean(config.npmplusAccessLog),
    blockFile: config.npmplusBlockFile,
    reloadConfigured: Boolean(config.npmplusReloadCommand),
    rules: await readBlockRules(config.npmplusBlockFile),
    generatedAt: new Date().toISOString(),
  };
}

function validAddress(value: string): boolean {
  return /^(?:\d{1,3}\.){3}\d{1,3}(?:\/\d{1,2})?$/.test(value) || /^[0-9a-fA-F:]+(?:\/\d{1,3})?$/.test(value);
}

export async function npmplusBlock(config: DashboardConfig, addressInput: string): Promise<NpmplusBlockResult> {
  const address = addressInput.trim();
  if (!validAddress(address)) throw new Error("Enter a valid IPv4/IPv6 address or CIDR range");
  const existing = await readBlockRules(config.npmplusBlockFile);
  if (existing.some((rule) => rule.address === address)) throw new Error(`${address} is already blocked`);
  const path = config.npmplusBlockFile;
  await mkdir(dirname(path), { recursive: true }).catch(() => undefined);
  const text = await readFile(path, "utf8").catch(() => "");
  const line = `deny ${address};`;
  const next = text.trimEnd() ? `${text.trimEnd()}\n${line}\n` : `${line}\n`;
  await writeFile(path, next, "utf8");
  const warning = await reloadNpmplus(config);
  return { ok: true, rule: { address, line }, warning };
}

export async function npmplusUnblock(config: DashboardConfig, address: string): Promise<void> {
  const existing = await readBlockRules(config.npmplusBlockFile);
  if (!existing.some((rule) => rule.address === address)) throw new Error(`${address} is not in the block file`);
  const text = await readFile(config.npmplusBlockFile, "utf8");
  const next = text
    .split(/\r?\n/)
    .filter((line) => {
      const match = line.match(DENY_RE);
      return !match || match[1] !== address;
    })
    .join("\n");
  await writeFile(config.npmplusBlockFile, next.trimEnd() + "\n", "utf8");
  await reloadNpmplus(config);
}
