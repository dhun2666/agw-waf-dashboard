"use client";

import { useMemo, useState } from "react";
import type { BlockRequest, BlockResult, MatchType, WafRule } from "@/lib/types";
import Icon from "./Icon";

interface BlockPanelProps {
  rules: WafRule[];
  mode: "Detection" | "Prevention" | "Unknown";
  demo: boolean;
  onCreated: (result: BlockResult) => void;
  onDeleted: (name: string) => void;
  notify: (message: string, type?: "ok" | "error") => void;
}

const MATCH_TYPES: Array<{ key: MatchType; label: string; placeholder: string }> = [
  { key: "ip", label: "IP / CIDR", placeholder: "203.0.113.42" },
  { key: "uri", label: "Request URI", placeholder: "/wp-login.php" },
  { key: "header", label: "Header", placeholder: "bad-bot" },
];

function matchSummary(rule: WafRule): string {
  const condition = rule.matchConditions[0];
  if (!condition) return "No match condition";
  const value = condition.matchValues.join(", ");
  if (condition.matchVariable === "RemoteAddr") return `RemoteAddr · ${condition.operator} · ${value}`;
  if (condition.matchVariable === "RequestUri") return `RequestUri · ${condition.operator} · ${value}`;
  if (condition.matchVariable === "RequestHeaders") return `${condition.selector ?? "Header"} · ${condition.operator} · ${value}`;
  return `${condition.matchVariable} · ${condition.operator} · ${value}`;
}

export default function BlockPanel({ rules, mode, demo, onCreated, onDeleted, notify }: BlockPanelProps) {
  const [matchType, setMatchType] = useState<MatchType>("ip");
  const [value, setValue] = useState("");
  const [headerName, setHeaderName] = useState("User-Agent");
  const [note, setNote] = useState("");
  const [priority, setPriority] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState("");

  const activeType = MATCH_TYPES.find((item) => item.key === matchType) ?? MATCH_TYPES[0];

  const preview = useMemo(() => {
    const body: BlockRequest = {
      matchType,
      value: value || activeType.placeholder,
      headerName: matchType === "header" ? headerName : undefined,
      priority: priority ? Number(priority) : undefined,
      note,
    };
    return JSON.stringify(body, null, 2);
  }, [matchType, value, headerName, priority, note, activeType.placeholder]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/block", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          matchType,
          value,
          headerName: matchType === "header" ? headerName : undefined,
          priority: priority ? Number(priority) : undefined,
          note: note || undefined,
        }),
      });
      const body = (await response.json()) as BlockResult | { error?: string };
      if (!response.ok) throw new Error("error" in body ? body.error ?? "Block rule failed" : "Block rule failed");
      const result = body as BlockResult;
      onCreated(result);
      setValue("");
      setNote("");
      notify(
        result.warning
          ? `Rule ${result.rule.name} added. ${result.warning}`
          : `Rule ${result.rule.name} is now active (priority ${result.rule.priority}).`,
        "ok",
      );
    } catch (submitError) {
      const message = submitError instanceof Error ? submitError.message : "Block rule failed";
      setError(message);
      notify(message, "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function removeRule(name: string) {
    setDeleting(name);
    try {
      const response = await fetch(`/api/block?name=${encodeURIComponent(name)}`, { method: "DELETE" });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Delete failed");
      onDeleted(name);
      notify(`Removed ${name} from the WAF policy.`, "ok");
    } catch (deleteError) {
      notify(deleteError instanceof Error ? deleteError.message : "Delete failed", "error");
    } finally {
      setDeleting("");
    }
  }

  return (
    <section className="card">
      <div className="card-head">
        <div>
          <div className="card-title">
            <Icon name="ban" size={16} />
            Block requests
          </div>
          <p className="card-sub">Create a WAF custom rule directly from the dashboard.</p>
        </div>
        <span className={`mode-pill ${mode.toLowerCase()}`}>{mode}</span>
      </div>

      <div className="card-body">
        {mode === "Detection" && (
          <div className="warn-note">
            <Icon name="alert" size={14} />
            Policy is in Detection mode. New rules log matches but will not block until the policy is switched to Prevention.
          </div>
        )}

        <form className="form" onSubmit={submit}>
          <div className="segmented" role="tablist" aria-label="Match type">
            {MATCH_TYPES.map((item) => (
              <button
                key={item.key}
                type="button"
                className={matchType === item.key ? "active" : ""}
                onClick={() => setMatchType(item.key)}
                role="tab"
                aria-selected={matchType === item.key}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="field">
            <label htmlFor="block-value">{matchType === "ip" ? "IP address or CIDR" : matchType === "uri" ? "URI contains" : "Header value contains"}</label>
            <input
              id="block-value"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder={activeType.placeholder}
              spellCheck={false}
              required
            />
          </div>

          {matchType === "header" && (
            <div className="field">
              <label htmlFor="block-header">Header name</label>
              <input id="block-header" value={headerName} onChange={(event) => setHeaderName(event.target.value)} placeholder="User-Agent" spellCheck={false} required />
            </div>
          )}

          <div className="field-row">
            <div className="field">
              <label htmlFor="block-priority">Priority</label>
              <input
                id="block-priority"
                type="number"
                min={1}
                max={100}
                value={priority}
                onChange={(event) => setPriority(event.target.value)}
                placeholder="auto"
              />
            </div>
            <div className="field">
              <label htmlFor="block-note">Note</label>
              <input id="block-note" value={note} onChange={(event) => setNote(event.target.value)} placeholder="optional" />
            </div>
          </div>

          <div className="preview">
            <strong>POST /api/block</strong>
            <br />
            {preview}
          </div>

          {error && <div style={{ color: "var(--bad)", fontSize: 10 }}>{error}</div>}

          <div className="form-actions">
            <button className="btn btn-primary" type="submit" disabled={submitting || !value.trim()}>
              {submitting ? <span className="spinner" /> : <Icon name="plus" size={14} />}
              {submitting ? "Applying…" : "Apply block"}
            </button>
          </div>
          <div className="form-hint">
            {demo ? "Demo mode stores the rule in memory." : "This writes a custom rule to the WAF policy. Requires Microsoft.Network/applicationGatewayWebApplicationFirewallPolicies/write."}
          </div>
        </form>

        <div className="rule-list">
          {rules.length === 0 ? (
            <div className="empty-state" style={{ minHeight: 80 }}>
              No custom rules on this policy.
            </div>
          ) : (
            rules.map((rule) => (
              <div className="rule-item" key={rule.name}>
                <div className="rule-main">
                  <div className="rule-name" title={rule.name}>
                    {rule.name}
                  </div>
                  <div className="rule-match" title={matchSummary(rule)}>
                    {matchSummary(rule)}
                  </div>
                </div>
                <div className="rule-actions">
                  <span className="rule-priority">P{rule.priority}</span>
                  {rule.name.startsWith("AGWDashBlock-") && (
                    <button
                      className="icon-btn"
                      type="button"
                      title={`Delete ${rule.name}`}
                      aria-label={`Delete ${rule.name}`}
                      onClick={() => removeRule(rule.name)}
                      disabled={deleting === rule.name}
                    >
                      {deleting === rule.name ? <span className="spinner" /> : <Icon name="trash" size={13} />}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
