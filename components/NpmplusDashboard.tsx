"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  DashboardStatus,
  NpmplusAccessLogRow,
  NpmplusBlockResult,
  NpmplusErrorLogRow,
  NpmplusLogsResponse,
  NpmplusMetricsResponse,
  NpmplusRulesResponse,
  RangeKey,
} from "@/lib/types";
import { RANGE_OPTIONS, compact, dateTimeLabel, number, percent } from "@/lib/format";
import Icon from "./Icon";
import Sparkline from "./Sparkline";
import TrendChart from "./TrendChart";
import NpmplusLogsTable from "./NpmplusLogsTable";
import NpmplusBlockPanel from "./NpmplusBlockPanel";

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

function statusColor(code: string): string {
  if (code === "5xx") return "#ff6b7f";
  if (code === "4xx") return "#f4bd55";
  if (code === "3xx") return "#67a7ff";
  return "#4de3c1";
}

export default function NpmplusDashboard() {
  const [status, setStatus] = useState<DashboardStatus | null>(null);
  const [metrics, setMetrics] = useState<NpmplusMetricsResponse | null>(null);
  const [logs, setLogs] = useState<NpmplusLogsResponse | null>(null);
  const [rules, setRules] = useState<NpmplusRulesResponse | null>(null);
  const [range, setRange] = useState<RangeKey>("1h");
  const [kind, setKind] = useState<"access" | "error">("access");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [hostFilter, setHostFilter] = useState("");
  const [levelFilter, setLevelFilter] = useState("");
  const [pageSize, setPageSize] = useState(500);
  const [pageLoading, setPageLoading] = useState(false);
  const [blockAddress, setBlockAddress] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<ToastState | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const timezone = status?.timezone ?? "Asia/Seoul";
  const accessPath = status?.npmplus.accessLog ?? metrics?.logFile ?? "not configured";
  const blockFile = status?.npmplus.blockFile ?? "/data/custom_nginx/server_proxy.conf";
  const reloadConfigured = status?.npmplus.reloadConfigured ?? false;
  const rangeLabel = RANGE_OPTIONS.find((option) => option.key === range)?.label ?? range;

  function notify(message: string, type: "ok" | "error" = "ok") {
    setToast({ message, type });
    window.setTimeout(() => setToast((current) => (current?.message === message ? null : current)), 7000);
  }

  async function loadStatus() {
    try {
      setStatus(await fetchJson<DashboardStatus>("/api/status"));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load status");
    }
  }

  async function loadMetrics(nextRange = range) {
    try {
      const next = await fetchJson<NpmplusMetricsResponse>(`/api/npmplus/metrics?range=${nextRange}`);
      setMetrics(next);
      setLastUpdated(new Date(next.generatedAt));
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not read NPMplus access log");
    }
  }

  function logQuery(nextKind = kind, nextRange = range, offset = 0) {
    const params = new URLSearchParams({
      type: nextKind,
      range: nextRange,
      limit: String(pageSize),
      offset: String(offset),
    });
    if (statusFilter) params.set("status", statusFilter);
    if (hostFilter) params.set("host", hostFilter);
    if (levelFilter) params.set("level", levelFilter);
    if (search.trim()) params.set("q", search.trim());
    return params.toString();
  }

  async function loadLogs(nextKind = kind, nextRange = range, offset = 0) {
    try {
      setLogs(await fetchJson<NpmplusLogsResponse>(`/api/npmplus/logs?${logQuery(nextKind, nextRange, offset)}`));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not read NPMplus logs");
    }
  }

  async function loadPage(offset: number) {
    if (pageLoading) return;
    setPageLoading(true);
    try {
      await loadLogs(kind, range, offset);
    } finally {
      setPageLoading(false);
    }
  }

  function clearFilters() {
    setStatusFilter("");
    setHostFilter("");
    setLevelFilter("");
    setSearch("");
  }

  function exportCsv() {
    const rows = logs?.rows ?? [];
    if (!rows.length) return;
    const header =
      kind === "access"
        ? ["time", "host", "client_ip", "method", "uri", "status", "request_ms", "bytes"]
        : ["time", "level", "client", "server", "message"];
    const escape = (value: unknown) => {
      const text = String(value ?? "");
      return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const lines = rows.map((row) => {
      if (kind === "access") {
        const access = row as NpmplusAccessLogRow;
        return [access.time, access.host, access.clientIp, access.method, access.uri, access.status, Math.round(access.requestTime * 1000), access.sentBytes].map(escape);
      }
      const err = row as NpmplusErrorLogRow;
      return [err.time, err.level, err.client, err.server, err.message].map(escape);
    });
    const csv = [header, ...lines].map((line) => line.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `npmplus-${kind}-${range}-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
    notify(`Exported ${rows.length} ${kind} rows to CSV.`, "ok");
  }

  async function loadRules() {
    try {
      setRules(await fetchJson<NpmplusRulesResponse>("/api/npmplus/rules"));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not read block rules");
    }
  }

  async function refreshAll() {
    setRefreshing(true);
    await Promise.all([loadStatus(), loadMetrics(), loadLogs(kind, range, logs?.offset ?? 0), loadRules()]);
    setRefreshing(false);
    setLoading(false);
  }

  useEffect(() => {
    void refreshAll();
  }, []);

  useEffect(() => {
    void loadMetrics(range);
  }, [range]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadLogs(kind, range, 0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [range, kind, statusFilter, hostFilter, levelFilter, search, pageSize]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadMetrics(range);
      void loadLogs(kind, range, logs?.offset ?? 0);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [range, kind, statusFilter, hostFilter, levelFilter, search, pageSize, logs?.offset]);

  const filteredLogs = logs?.rows ?? [];
  const trafficSeries = useMemo(() => metrics?.series.filter((series) => series.key === "requests" || series.key === "failed") ?? [], [metrics]);
  const latencySeries = useMemo(() => metrics?.series.filter((series) => series.key === "latency") ?? [], [metrics]);
  const maxHost = Math.max(1, ...(metrics?.hosts.map((host) => host.count) ?? [1]));
  const totalStatuses = Math.max(1, metrics?.statuses.reduce((sum, item) => sum + item.count, 0) ?? 1);
  const hostOptions = metrics?.hosts.map((host) => host.host) ?? [];
  if (hostFilter && !hostOptions.includes(hostFilter)) hostOptions.push(hostFilter);
  const totalPages = logs ? Math.max(1, Math.ceil(logs.total / logs.limit)) : 1;
  const currentPage = logs ? Math.floor(logs.offset / logs.limit) + 1 : 1;
  const hasFilters = Boolean(statusFilter || hostFilter || levelFilter || search.trim());

  function onCreated(result: NpmplusBlockResult) {
    setRules((current) => {
      if (!current) return { source: "npmplus", configured: true, blockFile, reloadConfigured, rules: [result.rule], generatedAt: new Date().toISOString() };
      if (current.rules.some((rule) => rule.address === result.rule.address)) return current;
      return { ...current, rules: [...current.rules, result.rule] };
    });
  }

  function onDeleted(address: string) {
    setRules((current) => (current ? { ...current, rules: current.rules.filter((rule) => rule.address !== address) } : current));
  }

  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <Icon name="layers" size={22} />
          </div>
          <div className="brand-copy">
            <span className="brand-name">NPMplus Edge Lens</span>
            <span className="brand-sub">MS-01 · Nginx Proxy Manager Plus</span>
          </div>
        </div>
        <div className="top-actions">
          <span className="status-pill" title={status?.npmplus.configured ? "Reading NPMplus access logs" : "NPMplus log path not configured"}>
            <span className={`status-dot ${error ? "error" : status?.npmplus.configured ? "" : "demo"}`} />
            {error ? "Degraded" : status?.npmplus.configured ? "Live logs" : "No source"}
          </span>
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
            NPMplus traffic observability
          </div>
          <h1>
            Every request through <span>NPMplus</span>, in one view.
          </h1>
          <p>
            Access and error logs from the MS-01 proxy, parsed into request, status and latency metrics — plus a direct IP
            deny action.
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
            <Icon name="server" size={12} />
            <strong>MS-01 · NPMplus</strong>
            <span>·</span>
            <span>{rangeLabel}</span>
          </div>
          <div className="meta-line">
            <Icon name="clock" size={12} />
            {lastUpdated ? dateTimeLabel(lastUpdated.toISOString(), timezone) : "waiting for first sample"}
          </div>
        </div>
      </section>

      {!status?.npmplus.configured && status && (
        <div className="demo-banner">
          <Icon name="alert" size={16} className="banner-icon" />
          <div>
            <strong>NPMplus log path not configured.</strong> Set <code>NPMPLUS_LOG_DIR=/data/nginx/logs</code> or{" "}
            <code>NPMPLUS_ACCESS_LOG</code> to point the dashboard at the container&apos;s access log.
          </div>
        </div>
      )}

      {error && (
        <div className="error-banner">
          <Icon name="alert" size={16} className="banner-icon" />
          <div>
            <strong>Could not read NPMplus logs.</strong> <code>{error}</code>
            <div style={{ marginTop: 4 }}>Check the mounted log path, file permissions and that NPMplus writes access.log.</div>
          </div>
        </div>
      )}

      <section className="kpi-grid" aria-label="NPMplus metrics">
        {metrics
          ? metrics.kpis.map((kpi) => {
              const spark = metrics.series.find((series) => series.key === kpi.key);
              return (
                <article className="kpi-card" key={kpi.key}>
                  <div className="kpi-top">
                    <span>{kpi.label}</span>
                    <span className="kpi-icon">
                      <Icon
                        name={kpi.key === "requests" ? "activity" : kpi.key === "failed" ? "alert" : kpi.key === "latency" ? "clock" : kpi.key === "hosts" ? "server" : "database"}
                        size={14}
                      />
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
                <p className="card-sub">NPMplus access.log + rotated files · request count and 5xx errors</p>
              </div>
              <div className="legend">
                <span className="legend-item">
                  <span className="legend-dot" style={{ background: "#4de3c1" }} />
                  Requests
                </span>
                <span className="legend-item">
                  <span className="legend-dot" style={{ background: "#ff6b7f" }} />
                  5xx
                </span>
              </div>
            </div>
            <div className="card-body">
              {loading && !metrics ? (
                <div className="chart-empty"><span className="spinner" style={{ color: "var(--accent)" }} /></div>
              ) : (
                <TrendChart series={trafficSeries} unit="count" timezone={timezone} height={248} />
              )}
              {metrics && (
                <div className="meta-line" style={{ marginTop: 10 }}>
                  <Icon name="layers" size={12} />
                  <span>{compact(metrics.totalRequests)} requests</span>
                  <span>·</span>
                  <span>{compact(metrics.totalErrors)} 5xx</span>
                  <span>·</span>
                  <span>{percent(metrics.totalRequests ? (metrics.totalErrors / metrics.totalRequests) * 100 : 0)} error rate</span>
                </div>
              )}
            </div>
          </section>

          <section className="card">
            <div className="logs-head">
              <div>
                <div className="card-title">
                  <Icon name="terminal" size={16} />
                  NPMplus logs
                </div>
                <p className="card-sub" style={{ marginTop: 4 }}>access.log + rotated files · {pageSize} rows per page</p>
              </div>
              <div className="logs-tabs" role="tablist" aria-label="Log type">
                <button className={`logs-tab ${kind === "access" ? "active" : ""}`} type="button" onClick={() => setKind("access")} role="tab" aria-selected={kind === "access"}>
                  Access
                </button>
                <button className={`logs-tab ${kind === "error" ? "active" : ""}`} type="button" onClick={() => setKind("error")} role="tab" aria-selected={kind === "error"}>
                  Error
                </button>
              </div>
            </div>
            <div className="logs-toolbar">
              <div className="filter-chips" role="group" aria-label={kind === "access" ? "Status filter" : "Level filter"}>
                {kind === "access"
                  ? ["", "2xx", "3xx", "4xx", "5xx"].map((value) => (
                      <button
                        key={value || "all"}
                        type="button"
                        className={`filter-chip ${statusFilter === value ? "active" : ""}`}
                        onClick={() => setStatusFilter(value)}
                      >
                        {value || "All"}
                      </button>
                    ))
                  : ["", "error", "warn", "notice", "info"].map((value) => (
                      <button
                        key={value || "all"}
                        type="button"
                        className={`filter-chip ${levelFilter === value ? "active" : ""}`}
                        onClick={() => setLevelFilter(value)}
                      >
                        {value ? value[0].toUpperCase() + value.slice(1) : "All"}
                      </button>
                    ))}
              </div>
              {kind === "access" && (
                <select className="filter-select" value={hostFilter} onChange={(event) => setHostFilter(event.target.value)} aria-label="Filter by host">
                  <option value="">All hosts</option>
                  {hostOptions.map((host) => (
                    <option key={host} value={host}>
                      {host}
                    </option>
                  ))}
                </select>
              )}
              <div className="search">
                <Icon name="search" size={13} />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="search all logs…"
                  aria-label="Search all logs"
                />
              </div>
              <button className="btn" type="button" onClick={clearFilters} disabled={!hasFilters}>
                <Icon name="x" size={13} />
                <span>Clear</span>
              </button>
            </div>
            {logs?.partial && <div className="partial-note">One of the NPMplus log files could not be read; the table may be incomplete.</div>}
            {loading && !logs ? (
              <div className="empty-state"><span className="spinner" style={{ color: "var(--blue)" }} /></div>
            ) : (
              <NpmplusLogsTable
                kind={kind}
                rows={filteredLogs}
                timezone={timezone}
                onHostClick={(host) => setHostFilter(host)}
                onBlockIp={(ip) => {
                  setBlockAddress(ip);
                  notify(`${ip} ready in the Block panel.`, "ok");
                }}
              />
            )}
            <div className="logs-footer">
              <div className="logs-footer-meta">
                <span>{logs ? `${filteredLogs.length} shown · ${logs.total} matching` : "no data"}</span>
                {logs?.files.length ? <span>{logs.files.length} files</span> : null}
              </div>
              <div className="logs-footer-actions">
                <select className="filter-select" value={pageSize} onChange={(event) => setPageSize(Number(event.target.value))} aria-label="Rows per page">
                  {[100, 500, 1000, 2000].map((size) => (
                    <option key={size} value={size}>{size} / page</option>
                  ))}
                </select>
                <button className="btn btn-icon" type="button" onClick={() => loadPage(Math.max(0, (currentPage - 2) * pageSize))} disabled={pageLoading || currentPage <= 1} title="Previous page">
                  <Icon name="arrowUpRight" size={13} style={{ transform: "rotate(-135deg)" }} />
                </button>
                <span className="page-indicator">Page {currentPage} / {totalPages}</span>
                <button className="btn btn-icon" type="button" onClick={() => loadPage(currentPage * pageSize)} disabled={pageLoading || currentPage >= totalPages} title="Next page">
                  {pageLoading ? <span className="spinner" /> : <Icon name="arrowUpRight" size={13} style={{ transform: "rotate(45deg)" }} />}
                </button>
                <button className="btn" type="button" onClick={exportCsv} disabled={!filteredLogs.length} title="Export current page as CSV">
                  <Icon name="download" size={13} />
                  <span>CSV</span>
                </button>
              </div>
            </div>
          </section>
        </div>

        <div className="stack">
          <section className="card">
            <div className="card-head">
              <div>
                <div className="card-title">
                  <Icon name="shield" size={16} />
                  Traffic mix
                </div>
                <p className="card-sub">Status distribution from the access log</p>
              </div>
            </div>
            <div className="card-body">
              <div className="status-bars">
                {metrics?.statuses.map((item) => (
                  <div className="status-bar" key={item.code}>
                    <div className="status-bar-head">
                      <span>{item.label}</span>
                      <strong>{compact(item.count)}</strong>
                    </div>
                    <div className="status-bar-track">
                      <div className="status-bar-fill" style={{ width: `${(item.count / totalStatuses) * 100}%`, background: statusColor(item.code) }} />
                    </div>
                  </div>
                ))}
                {!metrics && <div className="empty-state">No status data yet.</div>}
              </div>
              <div style={{ marginTop: 14 }}>
                <div className="meta-line">
                  <Icon name="clock" size={12} />
                  <span>Request time trend</span>
                </div>
                <TrendChart series={latencySeries} unit="ms" timezone={timezone} height={132} />
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <div>
                <div className="card-title">
                  <Icon name="globe" size={16} />
                  Top hosts
                </div>
                <p className="card-sub">Requests per Host header</p>
              </div>
            </div>
            <div className="card-body">
              <div className="host-list">
                {metrics?.hosts.length ? (
                  metrics.hosts.map((host) => (
                    <button
                      className={`host-row ${hostFilter === host.host ? "selected" : ""}`}
                      key={host.host}
                      type="button"
                      onClick={() => setHostFilter(host.host)}
                      title={`Filter logs by ${host.host}`}
                    >
                      <div className="host-main">
                        <div className="host-name" title={host.host}>{host.host}</div>
                        <div className="host-meta">
                          {compact(host.count)} req · {host.errors} err · {Math.round(host.avgMs)} ms avg
                        </div>
                      </div>
                      <div className="host-bar-track">
                        <div className="host-bar-fill" style={{ width: `${(host.count / maxHost) * 100}%` }} />
                      </div>
                    </button>
                  ))
                ) : (
                  <div className="empty-state" style={{ minHeight: 80 }}>No host data in this window.</div>
                )}
              </div>
            </div>
          </section>

          <NpmplusBlockPanel
            rules={rules?.rules ?? []}
            blockFile={blockFile}
            reloadConfigured={reloadConfigured}
            initialAddress={blockAddress}
            onCreated={onCreated}
            onDeleted={onDeleted}
            notify={notify}
          />

          <section className="card">
            <div className="card-head">
              <div>
                <div className="card-title">
                  <Icon name="code" size={16} />
                  Log source
                </div>
                <p className="card-sub">NPMplus container on MS-01</p>
              </div>
            </div>
            <div className="card-body">
              <div className="preview">
                <strong>access</strong> {accessPath}
                <br />
                <strong>error</strong> {status?.npmplus.errorLog ?? "not configured"}
                <br />
                <strong>block</strong> {blockFile}
              </div>
              <div className="form-hint" style={{ marginTop: 10 }}>
                Mount <code>/data/nginx/logs</code> read-only and <code>/data/custom_nginx</code> read-write. Set{" "}
                <code>NPMPLUS_RELOAD_COMMAND=&quot;docker exec NPMplus nginx -s reload&quot;</code> to reload after a block.
              </div>
            </div>
          </section>
        </div>
      </div>

      <footer className="footer">
        <div className="footer-left">
          <Icon name="lock" size={12} />
          <span>MIT licensed · NPMplus access/error log lens</span>
        </div>
        <div className="footer-right">
          <span>NPMplus</span>
          <span>·</span>
          <span>Nginx access log</span>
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
