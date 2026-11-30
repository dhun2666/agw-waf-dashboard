"use client";

import type { AccessLogRow, LogKind, WafLogRow } from "@/lib/types";
import { dateTimeLabel } from "@/lib/format";
import Icon from "./Icon";

interface LogsTableProps {
  rows: Array<AccessLogRow | WafLogRow>;
  kind: LogKind;
  timezone: string;
}

function statusClass(status: number | string): string {
  const value = Number(status);
  if (!Number.isFinite(value)) return "warn";
  if (value >= 500) return "bad";
  if (value >= 400) return "warn";
  return "ok";
}

function actionClass(action: string): string {
  const value = action.toLowerCase();
  if (value.includes("block")) return "blocked";
  if (value.includes("match") || value.includes("detect")) return "matched";
  return "allowed";
}

export default function LogsTable({ rows, kind, timezone }: LogsTableProps) {
  if (!rows.length) {
    return (
      <div className="empty-state">
        <div>
          <Icon name="terminal" size={24} />
          <div style={{ marginTop: 8 }}>No log rows match this window and filter.</div>
        </div>
      </div>
    );
  }

  if (kind === "access") {
    const accessRows = rows as AccessLogRow[];
    return (
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Time</th>
              <th>Client</th>
              <th>Method</th>
              <th>Request URI</th>
              <th>Status</th>
              <th className="num">Latency</th>
              <th>Backend</th>
            </tr>
          </thead>
          <tbody>
            {accessRows.map((row, index) => (
              <tr key={`${row.time}-${row.clientIp}-${index}`}>
                <td className="time">{dateTimeLabel(row.time, timezone)}</td>
                <td>{row.clientIp || "—"}</td>
                <td>{row.method || "—"}</td>
                <td className="uri" title={row.uri}>
                  {row.uri || "—"}
                </td>
                <td>
                  <span className={`status-code ${statusClass(row.status)}`}>{row.status || "—"}</span>
                </td>
                <td className="num">
                  {typeof row.timeTaken === "number" ? `${Math.round(row.timeTaken * 1000)} ms` : row.timeTaken || "—"}
                </td>
                <td title={row.backend}>{row.backend || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const wafRows = rows as WafLogRow[];
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Time</th>
            <th>Client</th>
            <th>Request URI</th>
            <th>Rule</th>
            <th>Action</th>
            <th>Message</th>
          </tr>
        </thead>
        <tbody>
          {wafRows.map((row, index) => (
            <tr key={`${row.time}-${row.clientIp}-${index}`}>
              <td className="time">{dateTimeLabel(row.time, timezone)}</td>
              <td>{row.clientIp || "—"}</td>
              <td className="uri" title={row.uri}>
                {row.uri || "—"}
              </td>
              <td>{row.ruleId || "—"}</td>
              <td>
                <span className={`action-badge ${actionClass(row.action)}`}>{row.action || "—"}</span>
              </td>
              <td className="uri" title={`${row.message} ${row.details}`}>
                {row.message || row.details || "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
