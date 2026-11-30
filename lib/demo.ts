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
} from "./types";
import { compact, deltaText, ms, number, percent, rangeOption, rangeStart } from "./format";

interface DemoState {
  rules: WafRule[];
}

const globalForDemo = globalThis as unknown as { __agwWafDashboardDemo?: DemoState };

function state(): DemoState {
  if (!globalForDemo.__agwWafDashboardDemo) {
    globalForDemo.__agwWafDashboardDemo = {
      rules: [
        {
          name: "AGWDashBlock-1729000001",
          priority: 10,
          action: "Block",
          ruleType: "MatchRule",
          enabled: true,
          managed: false,
          matchConditions: [
            {
              matchVariable: "RemoteAddr",
              operator: "IPMatch",
              matchValues: ["203.0.113.42"],
              transforms: [],
            },
          ],
        },
        {
          name: "AGWDashBlock-1729000002",
          priority: 20,
          action: "Block",
          ruleType: "MatchRule",
          enabled: true,
          managed: false,
          matchConditions: [
            {
              matchVariable: "RequestUri",
              operator: "Contains",
              matchValues: ["/wp-login.php"],
              transforms: ["Lowercase"],
            },
          ],
        },
      ],
    };
  }
  return globalForDemo.__agwWafDashboardDemo;
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildPoints(range: RangeKey, seed: number): { points: SeriesPoint[]; start: Date } {
  const opt = rangeOption(range);
  const count = range === "15m" ? 15 : range === "1h" ? 60 : range === "6h" ? 72 : 96;
  const stepMs = (opt.minutes * 60_000) / (count - 1);
  const start = rangeStart(range);
  const random = rng(seed);
  const points: SeriesPoint[] = [];
  for (let i = 0; i < count; i += 1) {
    points.push({
      t: new Date(start.getTime() + i * stepMs).toISOString(),
      v: random(),
    });
  }
  return { points, start };
}

function shape(points: SeriesPoint[], fn: (x: number, i: number, n: number) => number): SeriesPoint[] {
  return points.map((p, i) => ({ t: p.t, v: fn(p.v, i, points.length) }));
}

function metricSeries(points: SeriesPoint[], key: string, label: string, unit: MetricSeries["unit"]): MetricSeries {
  return { key, label, unit, points };
}

function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}

function average(values: number[]): number {
  return values.length ? sum(values) / values.length : 0;
}

export function demoMetrics(range: RangeKey): MetricsResponse {
  const { points } = buildPoints(range, 0x5eed + range.length * 17);
  const requests = shape(points, (x, i, n) => Math.round(210 + 140 * Math.sin(i / n * Math.PI * 3.2) + 90 * x));
  const failed = shape(points, (x, i, n) => Math.round(requests[i].v * (0.012 + 0.025 * x) + (i % 13 === 0 ? 2 : 0)));
  const latency = shape(points, (x, i, n) => Math.round(48 + 35 * Math.sin(i / n * Math.PI * 2.5) + 24 * x));
  const healthy = shape(points, () => 3);
  const unhealthy = shape(points, (x, i) => (i % 29 === 0 ? 1 : x > 0.96 ? 1 : 0));
  const bytesIn = shape(points, (x, i) => Math.round(requests[i].v * (820 + 380 * x)));
  const bytesOut = shape(points, (x, i) => Math.round(requests[i].v * (2_900 + 1_500 * x)));
  const wafTotal = shape(points, (x, i) => Math.round(requests[i].v * (0.92 + 0.05 * x)));
  const wafBlocked = shape(points, (x, i) => Math.round(requests[i].v * (0.003 + 0.011 * x) + (i % 17 === 0 ? 1 : 0)));
  const wafManaged = shape(points, (x, i) => Math.round(wafBlocked[i].v * (0.45 + 0.2 * x)));
  const wafCustom = shape(points, (x, i) => Math.round(wafBlocked[i].v * (0.2 + 0.15 * x)));

  const requestTotal = Math.round(sum(requests.map((p) => p.v)));
  const failedTotal = Math.round(sum(failed.map((p) => p.v)));
  const failedRate = (failedTotal / Math.max(requestTotal, 1)) * 100;
  const avgLatency = average(latency.map((p) => p.v));
  const wafBlockedTotal = Math.round(sum(wafBlocked.map((p) => p.v)));
  const wafTotalTotal = Math.round(sum(wafTotal.map((p) => p.v)));
  const wafManagedTotal = Math.round(sum(wafManaged.map((p) => p.v)));
  const wafCustomTotal = Math.round(sum(wafCustom.map((p) => p.v)));
  const healthyNow = healthy[healthy.length - 1]?.v ?? 3;
  const unhealthyNow = unhealthy[unhealthy.length - 1]?.v ?? 0;
  const prevRequests = Math.round(requestTotal * 0.93);

  const kpis: Kpi[] = [
    {
      key: "requests",
      label: "Requests",
      value: compact(requestTotal),
      raw: requestTotal,
      hint: "TotalRequests · selected window",
      tone: "neutral",
      delta: deltaText(requestTotal, prevRequests),
    },
    {
      key: "failed",
      label: "Failed requests",
      value: `${percent(failedRate)}`,
      raw: failedRate,
      hint: `${number(failedTotal)} 5xx / 4xx · FailedRequests`,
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
      delta: `${percent((wafBlockedTotal / Math.max(wafTotalTotal, 1)) * 100)} of WAF traffic`,
    },
  ];

  return {
    demo: true,
    range,
    generatedAt: new Date().toISOString(),
    appGateway: {
      name: "agw-demo-eastus",
      resourceGroup: "rg-demo",
      subscriptionId: "00000000-0000-0000-0000-000000000000",
    },
    kpis,
    series: [
      metricSeries(requests, "requests", "Requests", "count"),
      metricSeries(failed, "failed", "Failed requests", "count"),
      metricSeries(latency, "latency", "Total time", "ms"),
      metricSeries(healthy, "healthy", "Healthy hosts", "hosts"),
      metricSeries(wafBlocked, "wafBlocked", "WAF blocked", "count"),
      metricSeries(bytesIn, "bytesIn", "Bytes received", "bytes"),
      metricSeries(bytesOut, "bytesOut", "Bytes sent", "bytes"),
    ],
    waf: {
      mode: "Prevention",
      total: wafTotalTotal,
      blocked: wafBlockedTotal,
      managedMatches: wafManagedTotal,
      customMatches: wafCustomTotal,
    },
  };
}

const URI_PARTS = [
  "/",
  "/api/v1/checkout",
  "/api/v1/cart",
  "/products/aurora-hoodie",
  "/products/terra-runner",
  "/account/orders",
  "/search?q=linen",
  "/assets/app.js",
  "/health",
  "/wp-login.php",
  "/api/v1/webhook/stripe",
];

const AGENTS = [
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/142.0 Safari/537.36",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
  "curl/8.14.1",
  "Googlebot/2.1 (+http://www.google.com/bot.html)",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/142.0 Safari/537.36",
];

export function demoLogs(kind: "access" | "waf", range: RangeKey): LogsResponse {
  const random = rng(kind === "access" ? 0xa11ce : 0xfa1e + range.length);
  const now = Date.now();
  const count = kind === "access" ? 64 : 48;
  const rows: AccessLogRow[] | WafLogRow[] = [];

  for (let i = 0; i < count; i += 1) {
    const t = new Date(now - Math.round(random() * rangeOption(range).minutes * 60_000) - i * 1_700).toISOString();
    const ip = `198.51.100.${Math.floor(random() * 220) + 10}`;
    const uri = URI_PARTS[Math.floor(random() * URI_PARTS.length)];
    if (kind === "access") {
      const bad = uri === "/wp-login.php" || random() > 0.93;
      const status = bad ? (random() > 0.5 ? 403 : 502) : 200;
      (rows as AccessLogRow[]).push({
        time: t,
        clientIp: ip,
        method: random() > 0.82 ? "POST" : "GET",
        uri,
        status,
        timeTaken: Math.round((random() * 180 + 18) * 1000) / 1000,
        host: "shop.example.com",
        backendStatus: status === 502 ? 502 : 200,
        backend: "pool-shop-prod",
        userAgent: AGENTS[Math.floor(random() * AGENTS.length)],
        wafMode: "Prevention",
      });
    } else {
      const blocked = random() > 0.55;
      const rule = blocked ? (random() > 0.5 ? "942100" : "AGWDashBlock-1729000002") : "920350";
      (rows as WafLogRow[]).push({
        time: t,
        clientIp: ip,
        uri,
        ruleId: rule,
        action: blocked ? "Blocked" : "Matched",
        message: blocked
          ? rule.startsWith("AGW")
            ? "Custom rule matched: blocked request URI"
            : "SQL injection attack detected"
          : "Request body inspected; no action",
        details: blocked ? "Matched value: /wp-login.php" : "Matched variable: RequestBody",
        policyId: "/subscriptions/demo/resourceGroups/rg-demo/providers/Microsoft.Network/applicationGatewayWebApplicationFirewallPolicies/waf-demo",
        hostname: "agw-demo-eastus",
      });
    }
  }

  return {
    demo: true,
    kind,
    range,
    generatedAt: new Date().toISOString(),
    rows,
    partial: false,
  };
}

export function demoRules(): RulesResponse {
  const rules = state().rules;
  return {
    demo: true,
    mode: "Prevention",
    policyName: "waf-demo",
    rules: rules.map((r) => ({ ...r, matchConditions: r.matchConditions.map((m) => ({ ...m })) })),
    generatedAt: new Date().toISOString(),
  };
}

export function demoBlock(input: BlockRequest): BlockResult {
  const rules = state().rules;
  const used = new Set(rules.map((r) => r.priority));
  let priority = input.priority ?? 1;
  if (input.priority === undefined) {
    while (used.has(priority) && priority < 100) priority += 1;
  }
  if (priority < 1 || priority > 100) throw new Error("Priority must be between 1 and 100");
  if (rules.some((r) => r.priority === priority)) throw new Error(`Priority ${priority} is already in use`);

  const name = `AGWDashBlock-${Date.now()}`;
  const conditions: MatchConditionView[] = [];
  if (input.matchType === "ip") {
    conditions.push({
      matchVariable: "RemoteAddr",
      operator: "IPMatch",
      matchValues: [input.value],
      transforms: [],
    });
  } else if (input.matchType === "uri") {
    conditions.push({
      matchVariable: "RequestUri",
      operator: "Contains",
      matchValues: [input.value],
      transforms: ["Lowercase"],
    });
  } else {
    if (!input.headerName) throw new Error("Header name is required");
    conditions.push({
      matchVariable: "RequestHeader",
      operator: "Contains",
      selector: input.headerName,
      matchValues: [input.value],
      transforms: ["Lowercase"],
    });
  }

  const rule: WafRule = {
    name,
    priority,
    action: "Block",
    ruleType: "MatchRule",
    enabled: true,
    managed: false,
    matchConditions: conditions,
  };
  rules.push(rule);

  return {
    ok: true,
    demo: true,
    rule,
    mode: "Prevention",
    warning: "Demo mode: this rule is stored in memory only and is not applied to Azure.",
  };
}

export function demoDelete(name: string): void {
  const rules = state().rules;
  const idx = rules.findIndex((r) => r.name === name && r.name.startsWith("AGWDashBlock-"));
  if (idx === -1) throw new Error("Only dashboard-created custom rules can be deleted");
  rules.splice(idx, 1);
}
