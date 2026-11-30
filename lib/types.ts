export type RangeKey = "15m" | "1h" | "6h" | "24h";
export type LogKind = "access" | "waf";
export type MatchType = "ip" | "uri" | "header";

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

export interface WafSummary {
  mode: "Detection" | "Prevention" | "Unknown";
  total: number;
  blocked: number;
  managedMatches: number;
  customMatches: number;
}

export interface MetricsResponse {
  demo: boolean;
  range: RangeKey;
  generatedAt: string;
  appGateway: {
    name: string;
    resourceGroup: string;
    subscriptionId: string;
  };
  kpis: Kpi[];
  series: MetricSeries[];
  waf: WafSummary;
}

export interface AccessLogRow {
  time: string;
  clientIp: string;
  method: string;
  uri: string;
  status: number | string;
  timeTaken: number | string;
  host: string;
  backendStatus: number | string;
  backend: string;
  userAgent: string;
  wafMode: string;
}

export interface WafLogRow {
  time: string;
  clientIp: string;
  uri: string;
  ruleId: string;
  action: string;
  message: string;
  details: string;
  policyId: string;
  hostname: string;
}

export interface LogsResponse {
  demo: boolean;
  kind: LogKind;
  range: RangeKey;
  generatedAt: string;
  rows: AccessLogRow[] | WafLogRow[];
  partial: boolean;
}

export interface MatchConditionView {
  matchVariable: string;
  operator: string;
  selector?: string;
  matchValues: string[];
  transforms?: string[];
}

export interface WafRule {
  name: string;
  priority: number;
  action: string;
  ruleType: string;
  enabled: boolean;
  matchConditions: MatchConditionView[];
  managed: boolean;
}

export interface RulesResponse {
  demo: boolean;
  mode: "Detection" | "Prevention" | "Unknown";
  policyName: string;
  rules: WafRule[];
  generatedAt: string;
}

export interface BlockRequest {
  matchType: MatchType;
  value: string;
  headerName?: string;
  note?: string;
  priority?: number;
}

export interface BlockResult {
  ok: boolean;
  demo: boolean;
  rule: WafRule;
  mode: "Detection" | "Prevention" | "Unknown";
  warning?: string;
}

export interface DashboardStatus {
  demo: boolean;
  title: string;
  timezone: string;
  missing: string[];
  config: {
    subscriptionId: string;
    resourceGroup: string;
    appGatewayName: string;
    wafPolicyName: string;
    wafPolicyResourceGroup: string;
    workspaceId: string;
    metricsEndpoint: string;
    logSchema: string;
  };
  npmplus: {
    configured: boolean;
    logDir: string;
    accessLog: string;
    errorLog: string;
    blockFile: string;
    reloadConfigured: boolean;
  };
  features: {
    metrics: boolean;
    logs: boolean;
    customBlocks: boolean;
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
  rows: NpmplusAccessLogRow[] | NpmplusErrorLogRow[];
  partial: boolean;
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
