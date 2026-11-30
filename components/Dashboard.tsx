"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  BlockResult,
  DashboardStatus,
  LogKind,
  LogsResponse,
  MetricsResponse,
  RangeKey,
  RulesResponse,
  WafRule,
} from "@/lib/types";
import { RANGE_OPTIONS, compact, dateTimeLabel, number, percent } from "@/lib/format";
import Icon from "./Icon";
import Sparkline from "./Sparkline";
import TrendChart from "./TrendChart";
import LogsTable from "./LogsTable";
import BlockPanel from "./BlockPanel";

interface ToastState {
  message: string;
  type: "ok" | "error";
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  const body = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(body.error ?? `Request failed with ${response.status}`);
  return body;
}

function kpiColor(tone: string): string {
  if (tone === "bad") return "#ff6b7f";
  if (tone === "warn") return "#f4bd55";
  if (tone === "good") return "#5bdb94";
  return "#4de3c1";
}

export default function Dashboard() {
  const [status, setStatus] = useState<DashboardStatus | null>(null);
  const [metrics, setMetrics] = useState<MetricsResponse | null>(null);
  const [logs, setLogs] = useState<LogsResponse | null>(null);
  const [rules, setRules] = useState<RulesResponse | null>(null);
  const [range, setRange] = useState<RangeKey>("1h");
  const [kind, setKind] = useState<LogKind>("access");
  const [search, setSearch] = useState("");
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [logsLoading, setLogsLoading] = useState(true);
  const [rulesLoading, setRulesLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<ToastState | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const timezone = status?.timezone ?? "UTC";
  const title = status?.title ?? "AGW / WAF Command Center";
  const appGateway = metrics?.appGateway.name ?? status?.config.appGatewayName ?? "not configured";
  const mode = rules?.mode ?? metrics?.waf.mode ?? "Unknown";
  const customRules = rules?.rules ?? [];
  const demo = status?.demo ?? false;

  function notify(message: string, type: "ok" | "error" = "ok") {
    setToast({ message, type });
    window.setTimeout(() => setToast((current) => (current?.message === message ? null : current)), 6500);
  }

  async function loadStatus() {
    try {
      setStatus(await fetchJson<DashboardStatus>("/api/status"));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load dashboard status");
    }
  }

  async function loadMetrics(nextRange = range) {
    setMetricsLoading(true);
    try {
      const next = await fetchJson<MetricsResponse>(`/api/metrics?range=${nextRange}`);
      setMetrics(next);
      setLastUpdated(new Date(next.generatedAt));
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load metrics");
    } finally {
      setMetricsLoading(false);
    }
  }

  async function loadLogs(nextKind = kind, nextRange = range) {
    setLogsLoading(true);
    try {
      setLogs(await fetchJson<LogsResponse>(`/api/logs?type=${nextKind}&range=${nextRange}`));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load logs");
    } finally {
      setLogsLoading(false);
    }
  }

  async function loadRules() {
    setRulesLoading(true);
    try {
      setRules(await fetchJson<RulesResponse>("/api/rules"));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load WAF rules");
    } finally {
      setRulesLoading(false);
    }
  }

  async function refreshAll() {
    setRefreshing(true);
    await Promise.all([loadStatus(), loadMetrics(), loadLogs(), loadRules()]);
    setRefreshing(false);
  }

  useEffect(() => {
    void loadStatus();
    void loadRules();
  }, []);

  useEffect(() => {
    void loadMetrics(range);
  }, [range]);

  useEffect(() => {
    void loadLogs(kind, range);
  }, [kind, range]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadMetrics(range);
      void loadLogs(kind, range);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [range, kind]);

  const filteredLogs = useMemo(() => {
    if (!logs) return [];
    const needle = search.trim().toLowerCase();
    if (!needle) return logs.rows;
    return logs.rows.filter((row) => {
      if (kind === "access") {
        const access = row as { clientIp: string; uri: string; method: string; backend: string; status: number | string };
        return [access.clientIp, access.uri, access.method, access.backend, access.status].some((value) => String(value ?? "").toLowerCase().includes(needle));
      }
      const waf = row as { clientIp: string; uri: string; ruleId: string; action: string; message: string };
      return [waf.clientIp, waf.uri, waf.ruleId, waf.action, waf.message].some((value) => String(value ?? "").toLowerCase().includes(needle));
    });
  }, [logs, search, kind]);

  const trafficSeries = useMemo(() => metrics?.series.filter((series) => series.key === "requests" || series.key === "failed") ?? [], [metrics]);
  const latencySeries = useMemo(() => metrics?.series.filter((series) => series.key === "latency") ?? [], [metrics]);
  const wafBlockedSeries = useMemo(() => metrics?.series.filter((series) => series.key === "wafBlocked") ?? [], [metrics]);
  const requestsSeries = metrics?.series.find((series) => series.key === "requests");
  const failedSeries = metrics?.series.find((series) => series.key === "failed");
  const latencyKpiSeries = metrics?.series.find((series) => series.key === "latency");

  function onRuleCreated(result: BlockResult) {
    setRules((current) => {
      if (!current) return { demo: result.demo, mode: result.mode, policyName: "unknown", rules: [result.rule], generatedAt: new Date().toISOString() };
      const nextRules: WafRule[] = current.rules.some((rule) => rule.name === result.rule.name)
        ? current.rules
        : [...current.rules, result.rule];
      return { ...current, mode: result.mode, rules: nextRules, generatedAt: new Date().toISOString() };
    });
    void loadMetrics();
  }

  function onRuleDeleted(name: string) {
    setRules((current) => (current ? { ...current, rules: current.rules.filter((rule) => rule.name !== name) } : current));
    void loadMetrics();
  }

  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <Icon name="shield" size={22} />
          </div>
          <div className="brand-copy">
            <span className="brand-name">{title}</span>
            <span className="brand-sub">Azure Application Gateway · WAF</span>
          </div>
        </div>
        <div className="top-actions">
          <span className="status-pill" title={demo ? "Sample data; Azure is not connected" : "Live Azure telemetry"}>
            <span className={`status-dot ${demo ? "demo" : error ? "error" : ""}`} />
            {demo ? "Demo" : error ? "Degraded" : "Live"}
          </span>
          <a className="btn" href="/npmplus">
            <Icon name="layers" size={14} />
            <span>NPMplus</span>
          </a>
          <button className="btn" type="button" onClick={refreshAll} disabled={refreshing} title="Refresh all data">
            {refreshing ? <span className="spinner" /> : <Icon name="refresh" size={14} />}
            <span>Refresh</span>
          </button>
        </div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">
            <Icon name="activity" size={13} />
            Gateway observability
          </div>
          <h1>
            Traffic, threats and <span>rules</span> in one place.
          </h1>
          <p>
            Live Application Gateway metrics, WAF matches and access logs — with a direct path from a suspicious request to a
            blocking rule.
          </p>
        </div>
        <div className="hero-meta">
          <div className="range-tabs" role="tablist" aria-label="Time range">
            {RANGE_OPTIONS.map((option) => (
              <button
                key={option.key}
                type="button"
                className={`range-tab ${range === option.key ? "active" : ""}`}
                onClick={() => setRange(option.key)}
                role="tab"
                aria-selected={range === option.key}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="meta-line">
            <Icon name="globe" size={12} />
            <strong>{appGateway}</strong>
            <span>·</span>
            <span>{range}</span>
          </div>
          <div className="meta-line">
            <Icon name="clock" size={12} />
            {lastUpdated ? dateTimeLabel(lastUpdated.toISOString(), timezone) : "waiting for first sample"}
          </div>
        </div>
      </section>

      {demo && (
        <div className="demo-banner">
          <Icon name="alert" size={16} className="banner-icon" />
          <div>
            <strong>Demo mode.</strong> The dashboard is rendering deterministic sample data. Set{" "}
            <code>AZURE_DEMO_MODE=0</code> and the Azure identifiers in <code>.env.local</code> to connect a real Application
            Gateway.
            {status?.missing.length ? <div style={{ marginTop: 4 }}>Missing: <code>{status.missing.join(", ")}</code></div> : null}
          </div>
        </div>
      )}

      {error && (
        <div className="error-banner">
          <Icon name="alert" size={16} className="banner-icon" />
          <div>
            <strong>Azure request failed.</strong> <code>{error}</code>
            <div style={{ marginTop: 4 }}>The dashboard is still usable; check credentials, RBAC and the resource names in <code>.env.local</code>.</div>
          </div>
        </div>
      )}

      <section className="kpi-grid" aria-label="Key metrics">
        {metrics
          ? metrics.kpis.map((kpi) => {
              const spark = metrics.series.find((series) => series.key === kpi.key);
              return (
                <article className="kpi-card" key={kpi.key}>
                  <div className="kpi-top">
                    <span>{kpi.label}</span>
                    <span className="kpi-icon">
                      <Icon name={kpi.key === "requests" ? "activity" : kpi.key === "failed" ? "alert" : kpi.key === "latency" ? "clock" : kpi.key === "hosts" ? "server" : "ban"} size={14} />
                    </span>
                  </div>
                  <div className={`kpi-value ${kpi.tone}`}>{kpi.value}</div>
                  <div className="kpi-bottom">
                    <div className="kpi-hint">{kpi.hint}</div>
                    {kpi.delta ? <div className="kpi-delta">{kpi.delta}</div> : null}
                  </div>
                  {spark ? <Sparkline points={spark.points} color={kpiColor(kpi.tone)} /> : null}
                </article>
              );
            })
          : Array.from({ length: 5 }).map((_, index) => (
              <article className="kpi-card" key={`skeleton-${index}`}>
                <div className="skeleton" style={{ width: 90, height: 10 }} />
                <div className="skeleton" style={{ width: 120, height: 30, marginTop: 16 }} />
                <div className="skeleton" style={{ width: 150, height: 9, marginTop: 14 }} />
              </article>
            ))}
      </section>

      <div className="layout">
        <div className="stack">
          <section className="card">
            <div className="card-head">
              <div>
                <div className="card-title">
                  <Icon name="activity" size={16} />
                  Request volume
                </div>
                <p className="card-sub">TotalRequests and FailedRequests · Azure Monitor</p>
              </div>
              <div className="legend">
                <span className="legend-item">
                  <span className="legend-dot" style={{ background: "#4de3c1" }} />
                  Requests
                </span>
                <span className="legend-item">
                  <span className="legend-dot" style={{ background: "#ff6b7f" }} />
                  Failed
                </span>
              </div>
            </div>
            <div className="card-body">
              {metricsLoading && !metrics ? (
                <div className="chart-empty">
                  <span className="spinner" style={{ color: "var(--accent)" }} />
                </div>
              ) : (
                <TrendChart series={trafficSeries} unit="count" timezone={timezone} height={248} />
              )}
              {requestsSeries && failedSeries && (
                <div className="meta-line" style={{ marginTop: 10 }}>
                  <Icon name="layers" size={12} />
                  <span>{compact(requestsSeries.points.reduce((total, point) => total + point.v, 0))} requests</span>
                  <span>·</span>
                  <span>{compact(failedSeries.points.reduce((total, point) => total + point.v, 0))} failed</span>
                  {latencyKpiSeries ? (
                    <>
                      <span>·</span>
                      <span>{metrics?.kpis.find((kpi) => kpi.key === "latency")?.value ?? "—"} avg</span>
                    </>
                  ) : null}
                </div>
              )}
            </div>
          </section>

          <section className="card">
            <div className="logs-head">
              <div>
                <div className="card-title">
                  <Icon name="terminal" size={16} />
                  Recent requests
                </div>
                <p className="card-sub" style={{ marginTop: 4 }}>AGWAccessLogs / AGWFirewallLogs · latest 200 rows</p>
              </div>
              <div className="logs-tabs" role="tablist" aria-label="Log type">
                <button className={`logs-tab ${kind === "access" ? "active" : ""}`} type="button" onClick={() => setKind("access")} role="tab" aria-selected={kind === "access"}>
                  Access
                </button>
                <button className={`logs-tab ${kind === "waf" ? "active" : ""}`} type="button" onClick={() => setKind("waf")} role="tab" aria-selected={kind === "waf"}>
                  WAF
                </button>
              </div>
              <div className="search">
                <Icon name="search" size={13} />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="filter IP, URI, rule…" aria-label="Filter logs" />
              </div>
            </div>
            {logs?.partial && <div className="partial-note">The Log Analytics query returned partial results; the table may be incomplete.</div>}
            {logsLoading && !logs ? (
              <div className="empty-state">
                <span className="spinner" style={{ color: "var(--blue)" }} />
              </div>
            ) : (
              <LogsTable rows={filteredLogs} kind={kind} timezone={timezone} />
            )}
            <div className="card-body" style={{ paddingTop: 0, display: "flex", justifyContent: "space-between", color: "var(--muted)", fontSize: 10 }}>
              <span>{logs ? `${filteredLogs.length} of ${logs.rows.length} rows` : "no data"}</span>
              <span>{logs?.demo ? "sample rows" : "Log Analytics"}</span>
            </div>
          </section>
        </div>

        <div className="stack">
          <section className="card">
            <div className="card-head">
              <div>
                <div className="card-title">
                  <Icon name="shield" size={16} />
                  WAF posture
                </div>
                <p className="card-sub">AzwafTotalRequests · managed and custom matches</p>
              </div>
              <span className={`mode-pill ${mode.toLowerCase()}`}>{mode}</span>
            </div>
            <div className="card-body">
              <div className="waf-grid">
                <div className="waf-stat">
                  <div className="waf-stat-label">WAF requests</div>
                  <div className="waf-stat-value">{metrics ? compact(metrics.waf.total) : "—"}</div>
                </div>
                <div className="waf-stat">
                  <div className="waf-stat-label">Blocked</div>
                  <div className="waf-stat-value blocked">{metrics ? compact(metrics.waf.blocked) : "—"}</div>
                </div>
                <div className="waf-stat">
                  <div className="waf-stat-label">Managed matches</div>
                  <div className="waf-stat-value">{metrics ? compact(metrics.waf.managedMatches) : "—"}</div>
                </div>
                <div className="waf-stat">
                  <div className="waf-stat-label">Custom matches</div>
                  <div className="waf-stat-value">{metrics ? compact(metrics.waf.customMatches) : "—"}</div>
                </div>
              </div>
              <div style={{ marginTop: 12 }}>
                <div className="meta-line">
                  <Icon name="ban" size={12} />
                  <span>Blocked request trend</span>
                </div>
                <TrendChart series={wafBlockedSeries} unit="count" timezone={timezone} height={142} />
              </div>
              {metrics && metrics.waf.total > 0 && (
                <div className="meta-line" style={{ marginTop: 8 }}>
                  <Icon name="layers" size={12} />
                  <span>{percent((metrics.waf.blocked / metrics.waf.total) * 100)} blocked</span>
                  <span>·</span>
                  <span>{number(metrics.waf.total - metrics.waf.blocked)} allowed</span>
                </div>
              )}
              {mode === "Detection" && (
                <div className="warn-note">
                  <Icon name="alert" size={14} />
                  Detection mode: rules are logged but not enforced. Switch the policy to Prevention before relying on blocks.
                </div>
              )}
            </div>
          </section>

          <BlockPanel
            rules={customRules}
            mode={mode}
            demo={demo}
            onCreated={onRuleCreated}
            onDeleted={onRuleDeleted}
            notify={notify}
          />

          <section className="card">
            <div className="card-head">
              <div>
                <div className="card-title">
                  <Icon name="code" size={16} />
                  API surface
                </div>
                <p className="card-sub">Everything the UI does is available over HTTP.</p>
              </div>
            </div>
            <div className="card-body">
              <div className="preview">
                <strong>GET</strong> /api/metrics?range=1h
                <br />
                <strong>GET</strong> /api/logs?type=waf&range=1h
                <br />
                <strong>GET</strong> /api/rules
                <br />
                <strong>POST</strong> /api/block
                <br />
                <strong>DELETE</strong> /api/block?name=AGWDashBlock-…
              </div>
              <div className="form-hint" style={{ marginTop: 10 }}>
                Metrics: Azure Monitor · Logs: Log Analytics · Rules: Application Gateway WAF policy (ARM).
              </div>
            </div>
          </section>
        </div>
      </div>

      <footer className="footer">
        <div className="footer-left">
          <Icon name="lock" size={12} />
          <span>MIT licensed · built for Application Gateway v2 / WAF v2</span>
        </div>
        <div className="footer-right">
          <span>Azure Monitor</span>
          <span>·</span>
          <span>Log Analytics</span>
          <span>·</span>
          <a href="https://github.com/dhun2666/agw-waf-dashboard" target="_blank" rel="noreferrer">
            <Icon name="github" size={12} style={{ display: "inline", verticalAlign: "-2px", marginRight: 4 }} />
            GitHub
          </a>
        </div>
      </footer>

      {toast && (
        <div className={`toast ${toast.type === "error" ? "error" : ""}`} role="status">
          <span className="toast-icon" style={{ color: toast.type === "error" ? "var(--bad)" : "var(--good)" }}>
            <Icon name={toast.type === "error" ? "alert" : "check"} size={15} />
          </span>
          <div>{toast.message}</div>
        </div>
      )}
    </main>
  );
}
