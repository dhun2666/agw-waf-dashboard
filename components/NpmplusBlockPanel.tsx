"use client";

import { useEffect, useState } from "react";
import type { NpmplusBlockResult, NpmplusBlockRule } from "@/lib/types";
import Icon from "./Icon";

interface NpmplusBlockPanelProps {
  rules: NpmplusBlockRule[];
  blockFile: string;
  reloadConfigured: boolean;
  initialAddress?: string;
  onCreated: (result: NpmplusBlockResult) => void;
  onDeleted: (address: string) => void;
  notify: (message: string, type?: "ok" | "error") => void;
}

export default function NpmplusBlockPanel({ rules, blockFile, reloadConfigured, initialAddress, onCreated, onDeleted, notify }: NpmplusBlockPanelProps) {
  const [address, setAddress] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (initialAddress) setAddress(initialAddress);
  }, [initialAddress]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/npmplus/block", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address }),
      });
      const body = (await response.json()) as NpmplusBlockResult | { error?: string };
      if (!response.ok) throw new Error("error" in body ? body.error ?? "Block failed" : "Block failed");
      const result = body as NpmplusBlockResult;
      onCreated(result);
      setAddress("");
      notify(result.warning ?? `Deny ${result.rule.address} written to ${blockFile}.`, result.warning ? "ok" : "ok");
    } catch (submitError) {
      const message = submitError instanceof Error ? submitError.message : "Block failed";
      setError(message);
      notify(message, "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function remove(addressToRemove: string) {
    setDeleting(addressToRemove);
    try {
      const response = await fetch(`/api/npmplus/block?address=${encodeURIComponent(addressToRemove)}`, { method: "DELETE" });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Unblock failed");
      onDeleted(addressToRemove);
      notify(`Removed deny ${addressToRemove}.`, "ok");
    } catch (deleteError) {
      notify(deleteError instanceof Error ? deleteError.message : "Unblock failed", "error");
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
            Block an IP
          </div>
          <p className="card-sub">Writes a global Nginx deny rule to the NPMplus custom config.</p>
        </div>
      </div>
      <div className="card-body">
        {!reloadConfigured && (
          <div className="warn-note">
            <Icon name="alert" size={14} />
            <span>
              <code>NPMPLUS_RELOAD_COMMAND</code> is not set. Rules are written, but you must reload NPMplus manually.
            </span>
          </div>
        )}

        <form className="form" onSubmit={submit}>
          <div className="field">
            <label htmlFor="npmplus-block-address">IP address or CIDR</label>
            <input
              id="npmplus-block-address"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              placeholder="203.0.113.42"
              spellCheck={false}
              required
            />
          </div>
          <div className="preview">
            <strong>deny</strong> {address || "203.0.113.42"};
            <br />
            <span style={{ color: "var(--muted)" }}>{blockFile}</span>
          </div>
          {error && <div style={{ color: "var(--bad)", fontSize: 10 }}>{error}</div>}
          <div className="form-actions">
            <button className="btn btn-primary" type="submit" disabled={submitting || !address.trim()}>
              {submitting ? <span className="spinner" /> : <Icon name="plus" size={14} />}
              {submitting ? "Writing…" : "Add deny rule"}
            </button>
          </div>
          <div className="form-hint">
            This is a global deny in <code>server_proxy.conf</code>; it applies to every NPMplus proxy host.
          </div>
        </form>

        <div className="rule-list">
          {rules.length === 0 ? (
            <div className="empty-state" style={{ minHeight: 70 }}>No IP deny rules in the block file.</div>
          ) : (
            rules.map((rule) => (
              <div className="rule-item" key={rule.address}>
                <div className="rule-main">
                  <div className="rule-name">{rule.address}</div>
                  <div className="rule-match">{rule.line}</div>
                </div>
                <div className="rule-actions">
                  <button
                    className="icon-btn"
                    type="button"
                    title={`Remove deny ${rule.address}`}
                    aria-label={`Remove deny ${rule.address}`}
                    onClick={() => remove(rule.address)}
                    disabled={deleting === rule.address}
                  >
                    {deleting === rule.address ? <span className="spinner" /> : <Icon name="trash" size={13} />}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
