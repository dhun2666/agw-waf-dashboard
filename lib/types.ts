export type RangeKey = "15m" | "1h" | "6h" | "24h" | "all";

export interface SeriesPoint {
  t: string;
  v: number;
}

export interface MetricSeries {
  key: string;
  label: string;
  unit: "count" | "ms" | "bytes" | "hosts";
  points: SeriesPoint[];
}

export interface Kpi {
  key: string;
  label: string;
  value: string;
  raw: number;
  hint: string;
  tone: "neutral" | "good" | "warn" | "bad";
  delta?: string;
}

export interface DashboardStatus {
  title: string;
  timezone: string;
  npmplus: {
    configured: boolean;
    logDir: string;
    accessLog: string;
    errorLog: string;
    blockFile: string;
    reloadConfigured: boolean;
  };
}

export interface NpmplusAccessLogRow {
  time: string;
  host: string;
  clientIp: string;
  requestTime: number;
  method: string;
  uri: string;
  protocol: string;
  status: number;
  bodyBytes: number;
  sentBytes: number;
  referer: string;
  userAgent: string;
}

export interface NpmplusErrorLogRow {
  time: string;
  level: string;
  message: string;
  client: string;
  server: string;
  raw: string;
}

export interface NpmplusStatusCount {
  code: string;
  label: string;
  count: number;
}

export interface NpmplusHostCount {
  host: string;
  count: number;
  errors: number;
  avgMs: number;
}

export interface NpmplusMetricsResponse {
  source: "npmplus";
  range: RangeKey;
  generatedAt: string;
  logFile: string;
  files?: string[];
  kpis: Kpi[];
  series: MetricSeries[];
  statuses: NpmplusStatusCount[];
  hosts: NpmplusHostCount[];
  topUris: Array<{ uri: string; count: number; errors: number }>;
  totalRequests: number;
  totalErrors: number;
  partial?: boolean;
}

export interface NpmplusLogsResponse {
  source: "npmplus";
  kind: "access" | "error";
  range: RangeKey;
  generatedAt: string;
  rows: Array<NpmplusAccessLogRow | NpmplusErrorLogRow>;
  partial: boolean;
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  files: string[];
}

export interface NpmplusBlockRule {
  address: string;
  line: string;
}

export interface NpmplusRulesResponse {
  source: "npmplus";
  configured: boolean;
  blockFile: string;
  reloadConfigured: boolean;
  rules: NpmplusBlockRule[];
  generatedAt: string;
}

export interface NpmplusBlockResult {
  ok: boolean;
  rule: NpmplusBlockRule;
  warning?: string;
}
