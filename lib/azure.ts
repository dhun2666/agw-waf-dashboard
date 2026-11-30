import { ClientSecretCredential, DefaultAzureCredential } from "@azure/identity";
import { LogsQueryClient, LogsQueryResultStatus } from "@azure/monitor-query-logs";
import { MetricsClient } from "@azure/monitor-query-metrics";
import { NetworkManagementClient } from "@azure/arm-network";
import type {
  MatchCondition,
  WebApplicationFirewallCustomRule,
  WebApplicationFirewallPolicy,
} from "@azure/arm-network";
import type { Metric, MetricValue } from "@azure/monitor-query-metrics";
import type { LogsTable } from "@azure/monitor-query-logs";
import type { DashboardConfig } from "./config";
import { appGatewayResourceId, hasClientSecret, wafPolicyResourceId } from "./config";
import { compact, deltaText, ms, number, percent, rangeOption, rangeStart } from "./format";
import type {
  AccessLogRow,
  BlockRequest,
  BlockResult,
  Kpi,
  LogsResponse,
  MatchConditionView,
  MetricSeries,
  MetricsResponse,
  RangeKey,
  RulesResponse,
  SeriesPoint,
  WafLogRow,
  WafRule,
  WafSummary,
} from "./types";

type Credential = ReturnType<typeof credentialFor>;
type WafMode = "Detection" | "Prevention" | "Unknown";

function credentialFor(config: DashboardConfig) {
  if (hasClientSecret(config)) {
    return new ClientSecretCredential(config.tenantId, config.clientId, config.clientSecret);
  }
  return new DefaultAzureCredential();
}

function metricsClient(config: DashboardConfig, credential: Credential): MetricsClient {
  if (!config.metricsEndpoint) throw new Error("AZURE_METRICS_ENDPOINT is required for live metrics");
  return new MetricsClient(config.metricsEndpoint, credential);
}

function logsClient(credential: Credential): LogsQueryClient {
  return new LogsQueryClient(credential);
}

function networkClient(config: DashboardConfig, credential: Credential): NetworkManagementClient {
  return new NetworkManagementClient(credential, config.subscriptionId);
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Unknown Azure error";
}

function metricValue(point: MetricValue, aggregation: "total" | "average"): number | undefined {
  const value = point[aggregation];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function pointsFromMetric(metric: Metric | undefined, aggregation: "total" | "average"): SeriesPoint[] {
  if (!metric || metric.errorMessage || !metric.timeseries?.length) return [];
  const values = new Map<string, number>();
  for (const ts of metric.timeseries) {
    for (const point of ts.data ?? []) {
      const value = metricValue(point, aggregation);
      if (value === undefined) continue;
      const t = point.timeStamp instanceof Date ? point.timeStamp.toISOString() : String(point.timeStamp);
      values.set(t, (values.get(t) ?? 0) + value);
    }
  }
  return [...values.entries()]
    .map(([t, v]) => ({ t, v }))
    .sort((a, b) => a.t.localeCompare(b.t));
}

function series(metric: Metric | undefined, key: string, label: string, unit: MetricSeries["unit"], aggregation: "total" | "average"): MetricSeries {
  return { key, label, unit, points: pointsFromMetric(metric, aggregation) };
}

function sum(points: SeriesPoint[]): number {
  return points.reduce((total, point) => total + point.v, 0);
}

function average(points: SeriesPoint[]): number {
  return points.length ? sum(points) / points.length : 0;
}

function latest(points: SeriesPoint[]): number {
  return points.length ? points[points.length - 1].v : 0;
}

function kpisFromSeries(
  requests: SeriesPoint[],
  failed: SeriesPoint[],
  latency: SeriesPoint[],
  healthy: SeriesPoint[],
  unhealthy: SeriesPoint[],
  wafBlocked: SeriesPoint[],
  wafTotal: SeriesPoint[],
): Kpi[] {
  const requestTotal = Math.round(sum(requests));
  const failedTotal = Math.round(sum(failed));
  const failedRate = requestTotal > 0 ? (failedTotal / requestTotal) * 100 : 0;
  const avgLatency = average(latency);
  const healthyNow = latest(healthy);
  const unhealthyNow = latest(unhealthy);
  const wafBlockedTotal = Math.round(sum(wafBlocked));
  const wafTotalTotal = Math.round(sum(wafTotal));
  const half = Math.max(1, Math.floor(requests.length / 2));
  const firstHalf = Math.round(sum(requests.slice(0, half)));
  const secondHalf = Math.round(sum(requests.slice(half)));
  const wafRate = wafTotalTotal > 0 ? (wafBlockedTotal / wafTotalTotal) * 100 : 0;

  return [
    {
      key: "requests",
      label: "Requests",
      value: compact(requestTotal),
      raw: requestTotal,
      hint: "TotalRequests · selected window",
      tone: "neutral",
      delta: deltaText(secondHalf, firstHalf),
    },
    {
      key: "failed",
      label: "Failed requests",
      value: percent(failedRate),
      raw: failedRate,
      hint: `${number(failedTotal)} · FailedRequests`,
      tone: failedRate > 2 ? "bad" : failedRate > 0.8 ? "warn" : "good",
    },
    {
      key: "latency",
      label: "Avg total time",
      value: ms(avgLatency),
      raw: avgLatency,
      hint: "ApplicationGatewayTotalTime · average",
      tone: avgLatency > 200 ? "bad" : avgLatency > 100 ? "warn" : "good",
    },
    {
      key: "hosts",
      label: "Healthy backends",
      value: `${number(healthyNow)} / ${number(healthyNow + unhealthyNow)}`,
      raw: healthyNow,
      hint: "HealthyHostCount · latest sample",
      tone: unhealthyNow > 0 ? "warn" : "good",
    },
    {
      key: "waf",
      label: "WAF blocked",
      value: compact(wafBlockedTotal),
      raw: wafBlockedTotal,
      hint: "AzwafTotalRequests · Action=Blocked",
      tone: wafBlockedTotal > 0 ? "warn" : "good",
      delta: `${percent(wafRate)} of WAF traffic`,
    },
  ];
}

function modeFromPolicy(policy: WebApplicationFirewallPolicy | undefined): WafMode {
  const mode = policy?.policySettings?.mode;
  if (mode === "Prevention") return "Prevention";
  if (mode === "Detection") return "Detection";
  return "Unknown";
}

function mapRule(rule: WebApplicationFirewallCustomRule): WafRule {
  const matchConditions: MatchConditionView[] = (rule.matchConditions ?? []).map((condition) => {
    const variable = condition.matchVariables?.[0];
    return {
      matchVariable: variable?.variableName ?? "Unknown",
      operator: condition.operator ?? "Unknown",
      selector: variable?.selector,
      matchValues: condition.matchValues ?? [],
      transforms: condition.transforms ?? [],
    };
  });

  return {
    name: rule.name ?? "unnamed",
    priority: rule.priority,
    action: rule.action ?? "Unknown",
    ruleType: rule.ruleType ?? "MatchRule",
    enabled: rule.state !== "Disabled",
    managed: false,
    matchConditions,
  };
}

async function getPolicy(config: DashboardConfig, credential: Credential): Promise<WebApplicationFirewallPolicy> {
  if (!config.wafPolicyName) throw new Error("AZURE_WAF_POLICY_NAME is required");
  const client = networkClient(config, credential);
  return client.webApplicationFirewallPolicies.get(config.wafPolicyResourceGroup, config.wafPolicyName);
}

async function getWafMode(config: DashboardConfig, credential: Credential): Promise<WafMode> {
  try {
    return modeFromPolicy(await getPolicy(config, credential));
  } catch {
    return "Unknown";
  }
}

export async function liveMetrics(config: DashboardConfig, range: RangeKey): Promise<MetricsResponse> {
  const credential = credentialFor(config);
  const client = metricsClient(config, credential);
  const resourceId = appGatewayResourceId(config);
  const startTime = rangeStart(range);
  const endTime = new Date();
  const interval = rangeOption(range).granularity;

  const coreNames = [
    "TotalRequests",
    "FailedRequests",
    "ApplicationGatewayTotalTime",
    "HealthyHostCount",
    "UnhealthyHostCount",
    "BytesReceived",
    "BytesSent",
    "CurrentConnections",
  ];
  const wafNames = ["AzwafTotalRequests", "AzwafCustomRule", "AzwafSecRule", "AzwafBotProtection"];

  const [coreResults, wafResults, blockedResults, mode] = await Promise.all([
    client.queryResources([resourceId], coreNames, config.metricsNamespace, {
      startTime,
      endTime,
      interval,
      aggregation: "Total,Average",
    }),
    client.queryResources([resourceId], wafNames, config.metricsNamespace, {
      startTime,
      endTime,
      interval,
      aggregation: "Total",
    }),
    client.queryResources([resourceId], ["AzwafTotalRequests"], config.metricsNamespace, {
      startTime,
      endTime,
      interval,
      aggregation: "Total",
      filter: "Action eq 'Blocked'",
    }),
    getWafMode(config, credential),
  ]);

  const core = coreResults[0];
  const waf = wafResults[0];
  const blocked = blockedResults[0];
  if (!core) throw new Error("Azure Monitor returned no metric result for the Application Gateway");

  const requests = series(core.getMetricByName("TotalRequests"), "requests", "Requests", "count", "total");
  const failed = series(core.getMetricByName("FailedRequests"), "failed", "Failed requests", "count", "total");
  const latency = series(core.getMetricByName("ApplicationGatewayTotalTime"), "latency", "Total time", "ms", "average");
  const healthy = series(core.getMetricByName("HealthyHostCount"), "healthy", "Healthy hosts", "hosts", "average");
  const unhealthy = series(core.getMetricByName("UnhealthyHostCount"), "unhealthy", "Unhealthy hosts", "hosts", "average");
  const bytesIn = series(core.getMetricByName("BytesReceived"), "bytesIn", "Bytes received", "bytes", "total");
  const bytesOut = series(core.getMetricByName("BytesSent"), "bytesOut", "Bytes sent", "bytes", "total");
  const connections = series(core.getMetricByName("CurrentConnections"), "connections", "Current connections", "count", "total");

  const wafTotal = series(waf?.getMetricByName("AzwafTotalRequests"), "wafTotal", "WAF requests", "count", "total");
  const wafBlocked = series(blocked?.getMetricByName("AzwafTotalRequests"), "wafBlocked", "WAF blocked", "count", "total");
  const wafManaged = series(waf?.getMetricByName("AzwafSecRule"), "wafManaged", "Managed rule matches", "count", "total");
  const wafCustom = series(waf?.getMetricByName("AzwafCustomRule"), "wafCustom", "Custom rule matches", "count", "total");

  const wafSummary: WafSummary = {
    mode,
    total: Math.round(sum(wafTotal.points)),
    blocked: Math.round(sum(wafBlocked.points)),
    managedMatches: Math.round(sum(wafManaged.points)),
    customMatches: Math.round(sum(wafCustom.points)),
  };

  return {
    demo: false,
    range,
    generatedAt: new Date().toISOString(),
    appGateway: {
      name: config.appGatewayName,
      resourceGroup: config.resourceGroup,
      subscriptionId: config.subscriptionId,
    },
    kpis: kpisFromSeries(requests.points, failed.points, latency.points, healthy.points, unhealthy.points, wafBlocked.points, wafTotal.points),
    series: [requests, failed, latency, healthy, unhealthy, bytesIn, bytesOut, connections, wafTotal, wafBlocked, wafManaged, wafCustom],
    waf: wafSummary,
  };
}

function tableRows(table: LogsTable): Array<Record<string, unknown>> {
  const names = table.columnDescriptors.map((column) => column.name);
  return table.rows.map((row) => {
    const record: Record<string, unknown> = {};
    names.forEach((name, index) => {
      record[name] = row[index];
    });
    return record;
  });
}

function asIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString();
  }
  return String(value ?? "");
}

function asString(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value);
}

function asNumber(value: unknown): number | string {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && !Number.isNaN(Number(value))) return Number(value);
  return asString(value);
}

function safeTable(value: string): string {
  return /^[A-Za-z][A-Za-z0-9_]*$/.test(value) ? value : "AGWAccessLogs";
}

function accessQuery(config: DashboardConfig, range: RangeKey): string {
  const ago = rangeOption(range).ago;
  const table = safeTable(config.accessLogTable);
  if (config.logSchema === "classic") {
    return `AzureDiagnostics
| where TimeGenerated > ago(${ago})
| where ResourceProvider == "MICROSOFT.NETWORK" and Category == "ApplicationGatewayAccessLog"
| project TimeGenerated, clientIP_s, httpMethod_s, requestUri_s, httpStatus_d, timeTaken_d, host_s, serverStatus_d, serverRouted_s, userAgent_s, wafMode_s
| order by TimeGenerated desc
| take 200`;
  }
  return `${table}
| where TimeGenerated > ago(${ago})
| project TimeGenerated, ClientIp, HttpMethod, RequestUri, HttpStatus, TimeTaken, Host, ServerStatus, ServerRouted, UserAgent, WafMode
| order by TimeGenerated desc
| take 200`;
}

function wafQuery(config: DashboardConfig, range: RangeKey): string {
  const ago = rangeOption(range).ago;
  const table = safeTable(config.wafLogTable);
  if (config.logSchema === "classic") {
    return `AzureDiagnostics
| where TimeGenerated > ago(${ago})
| where ResourceProvider == "MICROSOFT.NETWORK" and Category == "ApplicationGatewayFirewallLog"
| project TimeGenerated, clientIP_s, requestUri_s, ruleId_s, action_s, message_s, details_message_s, policyId_s, hostname_s
| order by TimeGenerated desc
| take 200`;
  }
  return `${table}
| where TimeGenerated > ago(${ago})
| project TimeGenerated, ClientIp, RequestUri, RuleId, Action, Message, DetailedMessage, PolicyId, Hostname
| order by TimeGenerated desc
| take 200`;
}

export async function liveLogs(config: DashboardConfig, range: RangeKey, kind: "access" | "waf"): Promise<LogsResponse> {
  if (!config.workspaceId) throw new Error("AZURE_LOG_ANALYTICS_WORKSPACE_ID is required for live logs");
  const credential = credentialFor(config);
  const client = logsClient(credential);
  const result = await client.queryWorkspace(config.workspaceId, kind === "access" ? accessQuery(config, range) : wafQuery(config, range), {
    startTime: rangeStart(range),
    endTime: new Date(),
  });

  const partial = result.status === LogsQueryResultStatus.PartialFailure;
  const tables = result.status === LogsQueryResultStatus.Success ? result.tables : result.status === LogsQueryResultStatus.PartialFailure ? result.partialTables : [];
  const rows = tables.flatMap(tableRows);

  if (kind === "access") {
    const mapped: AccessLogRow[] = rows.map((row) => {
      const classic = config.logSchema === "classic";
      return {
        time: asIso(row.TimeGenerated),
        clientIp: asString(classic ? row.clientIP_s : row.ClientIp),
        method: asString(classic ? row.httpMethod_s : row.HttpMethod),
        uri: asString(classic ? row.requestUri_s : row.RequestUri),
        status: asNumber(classic ? row.httpStatus_d : row.HttpStatus),
        timeTaken: asNumber(classic ? row.timeTaken_d : row.TimeTaken),
        host: asString(classic ? row.host_s : row.Host),
        backendStatus: asNumber(classic ? row.serverStatus_d : row.ServerStatus),
        backend: asString(classic ? row.serverRouted_s : row.ServerRouted),
        userAgent: asString(classic ? row.userAgent_s : row.UserAgent),
        wafMode: asString(classic ? row.wafMode_s : row.WafMode),
      };
    });
    return { demo: false, kind, range, generatedAt: new Date().toISOString(), rows: mapped, partial };
  }

  const mapped: WafLogRow[] = rows.map((row) => {
    const classic = config.logSchema === "classic";
    return {
      time: asIso(row.TimeGenerated),
      clientIp: asString(classic ? row.clientIP_s : row.ClientIp),
      uri: asString(classic ? row.requestUri_s : row.RequestUri),
      ruleId: asString(classic ? row.ruleId_s : row.RuleId),
      action: asString(classic ? row.action_s : row.Action),
      message: asString(classic ? row.message_s : row.Message),
      details: asString(classic ? row.details_message_s : row.DetailedMessage),
      policyId: asString(classic ? row.policyId_s : row.PolicyId),
      hostname: asString(classic ? row.hostname_s : row.Hostname),
    };
  });
  return { demo: false, kind, range, generatedAt: new Date().toISOString(), rows: mapped, partial };
}

export async function liveRules(config: DashboardConfig): Promise<RulesResponse> {
  const credential = credentialFor(config);
  const policy = await getPolicy(config, credential);
  const rules = (policy.customRules ?? []).map(mapRule);
  return {
    demo: false,
    mode: modeFromPolicy(policy),
    policyName: config.wafPolicyName,
    rules,
    generatedAt: new Date().toISOString(),
  };
}

function validateBlock(input: BlockRequest): BlockRequest {
  const value = (input.value ?? "").trim();
  if (!value) throw new Error("A match value is required");
  if (value.length > 200) throw new Error("Match value must be 200 characters or fewer");

  if (input.matchType === "ip") {
    if (!/^(?:\d{1,3}\.){3}\d{1,3}(?:\/\d{1,2})?$/.test(value) && !/^[0-9a-fA-F:]+(?:\/\d{1,3})?$/.test(value)) {
      throw new Error("Enter a valid IPv4/IPv6 address or CIDR range");
    }
  } else if (input.matchType === "uri") {
    if (!value.startsWith("/")) throw new Error("URI match values must start with /");
  } else if (input.matchType === "header") {
    if (!input.headerName || !/^[A-Za-z0-9-]+$/.test(input.headerName)) {
      throw new Error("Header name must contain only letters, numbers and hyphens");
    }
  } else {
    throw new Error("matchType must be ip, uri or header");
  }

  return { ...input, value, headerName: input.headerName?.trim() };
}

function conditionFor(input: BlockRequest): MatchCondition {
  if (input.matchType === "ip") {
    return {
      matchVariables: [{ variableName: "RemoteAddr" }],
      operator: "IPMatch",
      matchValues: [input.value],
      transforms: [],
    };
  }
  if (input.matchType === "uri") {
    return {
      matchVariables: [{ variableName: "RequestUri" }],
      operator: "Contains",
      matchValues: [input.value],
      transforms: ["Lowercase"],
    };
  }
  return {
    matchVariables: [{ variableName: "RequestHeaders", selector: input.headerName }],
    operator: "Contains",
    matchValues: [input.value],
    transforms: ["Lowercase"],
  };
}

export async function createLiveBlock(config: DashboardConfig, rawInput: BlockRequest): Promise<BlockResult> {
  const input = validateBlock(rawInput);
  const credential = credentialFor(config);
  const client = networkClient(config, credential);
  const policy = await getPolicy(config, credential);
  const customRules = [...(policy.customRules ?? [])];
  const used = new Set(customRules.map((rule) => rule.priority));
  let priority = input.priority ?? 1;
  if (input.priority === undefined) {
    while (used.has(priority) && priority < 100) priority += 1;
  }
  if (!Number.isInteger(priority) || priority < 1 || priority > 100) throw new Error("Priority must be an integer between 1 and 100");
  if (used.has(priority)) throw new Error(`Priority ${priority} is already in use`);

  const name = `AGWDashBlock-${Date.now()}`;
  const rule: WebApplicationFirewallCustomRule = {
    name,
    priority,
    state: "Enabled",
    ruleType: "MatchRule",
    matchConditions: [conditionFor(input)],
    action: "Block",
  };

  policy.customRules = [...customRules, rule];
  await client.webApplicationFirewallPolicies.createOrUpdate(config.wafPolicyResourceGroup, config.wafPolicyName, policy);

  const mode = modeFromPolicy(policy);
  return {
    ok: true,
    demo: false,
    rule: mapRule(rule),
    mode,
    warning:
      mode === "Detection"
        ? "WAF policy is in Detection mode: the rule logs matches but does not block traffic until the policy is switched to Prevention."
        : undefined,
  };
}

export async function deleteLiveBlock(config: DashboardConfig, name: string): Promise<void> {
  if (!name || !name.startsWith("AGWDashBlock-")) {
    throw new Error("Only rules created by this dashboard (AGWDashBlock-*) can be deleted");
  }
  const credential = credentialFor(config);
  const client = networkClient(config, credential);
  const policy = await getPolicy(config, credential);
  const existing = policy.customRules ?? [];
  const next = existing.filter((rule) => rule.name !== name);
  if (next.length === existing.length) throw new Error(`Rule ${name} was not found in the WAF policy`);
  policy.customRules = next;
  await client.webApplicationFirewallPolicies.createOrUpdate(config.wafPolicyResourceGroup, config.wafPolicyName, policy);
}

export { errorMessage, wafPolicyResourceId };
