"use client";

import { useMemo, useState } from "react";
import type { NpmplusAccessLogRow, NpmplusErrorLogRow } from "@/lib/types";
import { dateTimeLabel } from "@/lib/format";
import Icon from "./Icon";

interface NpmplusLogsTableProps {
  kind: "access" | "error";
  rows: Array<NpmplusAccessLogRow | NpmplusErrorLogRow>;
  timezone: string;
  onHostClick?: (host: string) => void;
  onBlockIp?: (ip: string) => void;
}

type SortKey = "time" | "status" | "requestTime" | "sentBytes" | "level";
type SortDirection = "asc" | "desc";

function statusClass(status?: number): string {
  if ((status ?? 0) >= 500) return "bad";
  if ((status ?? 0) >= 400) return "warn";
  return "ok";
}

function levelClass(level?: string): string {
  const value = (level ?? "").toLowerCase();
  if (value === "error" || value === "crit" || value === "alert" || value === "emerg") return "bad";
  if (value === "warn") return "warn";
  return "ok";
}

function sortValue(row: NpmplusAccessLogRow | NpmplusErrorLogRow, key: SortKey): string | number {
  if (key === "time") return new Date(row.time).getTime();
  if (key === "level") return "level" in row ? (row.level ?? "").toLowerCase() : "";
  if (key === "status") return "status" in row ? row.status ?? 0 : 0;
  if (key === "requestTime") return "requestTime" in row ? row.requestTime ?? 0 : 0;
  return "sentBytes" in row ? row.sentBytes ?? 0 : 0;
}

function sortRows(rows: Array<NpmplusAccessLogRow | NpmplusErrorLogRow>, key: SortKey, direction: SortDirection) {
  return [...rows].sort((a, b) => {
    const left = sortValue(a, key);
    const right = sortValue(b, key);
    if (typeof left === "number" && typeof right === "number") return direction === "asc" ? left - right : right - left;
    const compare = String(left).localeCompare(String(right));
    return direction === "asc" ? compare : -compare;
  });
}

export default function NpmplusLogsTable({ kind, rows, timezone, onHostClick, onBlockIp }: NpmplusLogsTableProps) {
  const [sort, setSort] = useState<{ key: SortKey; direction: SortDirection }>({ key: "time", direction: "desc" });
  const sortedRows = useMemo(() => sortRows(rows, sort.key, sort.direction), [rows, sort]);

  function toggleSort(key: SortKey) {
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === "asc" ? "desc" : "asc" }
        : { key, direction: key === "time" ? "desc" : "asc" },
    );
  }

  function SortHeader({ label, sortKey, align }: { label: string; sortKey: SortKey; align?: "num" }) {
    const active = sort.key === sortKey;
    return (
      <th className={align}>
        <button className={`sort-btn ${active ? "active" : ""}`} type="button" onClick={() => toggleSort(sortKey)}>
          <span>{label}</span>
          <span className="sort-indicator">{active ? (sort.direction === "asc" ? "↑" : "↓") : "↕"}</span>
        </button>
      </th>
    );
  }

  if (!rows.length) {
    return (
      <div className="empty-state">
        <div>
          <Icon name="terminal" size={24} />
          <div style={{ marginTop: 8 }}>No NPMplus log rows match these filters.</div>
        </div>
      </div>
    );
  }

  if (kind === "access") {
    const access = sortedRows as NpmplusAccessLogRow[];
    return (
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <SortHeader label="Time" sortKey="time" />
              <th>Host</th>
              <th>Client</th>
              <th>Method</th>
              <th>Request URI</th>
              <SortHeader label="Status" sortKey="status" />
              <SortHeader label="Request" sortKey="requestTime" align="num" />
              <SortHeader label="Bytes" sortKey="sentBytes" align="num" />
            </tr>
          </thead>
          <tbody>
            {access.map((row, index) => (
              <tr key={`${row.time}-${row.clientIp}-${index}`}>
                <td className="time">{dateTimeLabel(row.time, timezone)}</td>
                <td className="uri" title={row.host}>
                  {onHostClick && row.host ? (
                    <button className="link-btn" type="button" onClick={() => onHostClick(row.host)} title={`Filter by ${row.host}`}>
                      {row.host}
                    </button>
                  ) : (
                    row.host || "—"
                  )}
                </td>
                <td>
                  {onBlockIp && row.clientIp ? (
                    <button className="link-btn client-link" type="button" onClick={() => onBlockIp(row.clientIp)} title={`Block ${row.clientIp}`}>
                      {row.clientIp}
                    </button>
                  ) : (
                    row.clientIp || "—"
                  )}
                </td>
                <td>{row.method || "—"}</td>
                <td className="uri" title={row.uri}>{row.uri || "—"}</td>
                <td><span className={`status-code ${statusClass(row.status)}`}>{row.status ?? "—"}</span></td>
                <td className="num">{row.requestTime != null ? `${Math.round(row.requestTime * 1000)} ms` : "—"}</td>
                <td className="num">{row.sentBytes != null ? row.sentBytes.toLocaleString() : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const errors = sortedRows as NpmplusErrorLogRow[];
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <SortHeader label="Time" sortKey="time" />
            <SortHeader label="Level" sortKey="level" />
            <th>Client</th>
            <th>Server</th>
            <th>Message</th>
          </tr>
        </thead>
        <tbody>
          {errors.map((row, index) => (
            <tr key={`${row.time}-${index}`}>
              <td className="time">{dateTimeLabel(row.time, timezone)}</td>
              <td><span className={`status-code ${levelClass(row.level)}`}>{row.level || "—"}</span></td>
              <td>
                {onBlockIp && row.client ? (
                  <button className="link-btn client-link" type="button" onClick={() => onBlockIp(row.client)} title={`Block ${row.client}`}>
                    {row.client}
                  </button>
                ) : (
                  row.client || "—"
                )}
              </td>
              <td>{row.server || "—"}</td>
              <td className="uri" title={row.message}>{row.message || row.raw || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
