"use client";

import type { NpmplusAccessLogRow, NpmplusErrorLogRow } from "@/lib/types";
import { dateTimeLabel } from "@/lib/format";
import Icon from "./Icon";

interface NpmplusLogsTableProps {
  kind: "access" | "error";
  rows: Array<NpmplusAccessLogRow | NpmplusErrorLogRow>;
  timezone: string;
}

function statusClass(status: number): string {
  if (status >= 500) return "bad";
  if (status >= 400) return "warn";
  return "ok";
}

function levelClass(level: string): string {
  const value = level.toLowerCase();
  if (value === "error" || value === "crit" || value === "alert" || value === "emerg") return "bad";
  if (value === "warn") return "warn";
  return "ok";
}

export default function NpmplusLogsTable({ kind, rows, timezone }: NpmplusLogsTableProps) {
  if (!rows.length) {
    return (
      <div className="empty-state">
        <div>
          <Icon name="terminal" size={24} />
          <div style={{ marginTop: 8 }}>No NPMplus log rows in this window.</div>
        </div>
      </div>
    );
  }

  if (kind === "access") {
    const access = rows as NpmplusAccessLogRow[];
    return (
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Time</th>
              <th>Host</th>
              <th>Client</th>
              <th>Method</th>
              <th>Request URI</th>
              <th>Status</th>
              <th className="num">Request</th>
              <th className="num">Bytes</th>
            </tr>
          </thead>
          <tbody>
            {access.map((row, index) => (
              <tr key={`${row.time}-${row.clientIp}-${index}`}>
                <td className="time">{dateTimeLabel(row.time, timezone)}</td>
                <td className="uri" title={row.host}>{row.host || "—"}</td>
                <td>{row.clientIp || "—"}</td>
                <td>{row.method || "—"}</td>
                <td className="uri" title={row.uri}>{row.uri || "—"}</td>
                <td><span className={`status-code ${statusClass(row.status)}`}>{row.status}</span></td>
                <td className="num">{Math.round(row.requestTime * 1000)} ms</td>
                <td className="num">{row.sentBytes.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const errors = rows as NpmplusErrorLogRow[];
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Time</th>
            <th>Level</th>
            <th>Client</th>
            <th>Server</th>
            <th>Message</th>
          </tr>
        </thead>
        <tbody>
          {errors.map((row, index) => (
            <tr key={`${row.time}-${index}`}>
              <td className="time">{dateTimeLabel(row.time, timezone)}</td>
              <td><span className={`status-code ${levelClass(row.level)}`}>{row.level}</span></td>
              <td>{row.client || "—"}</td>
              <td>{row.server || "—"}</td>
              <td className="uri" title={row.message}>{row.message || row.raw || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
