import { useEffect, useState } from "react";
import { mcpKeyApi } from "../lib/api";
import { MCP_DOCUMENT_PATH } from "../lib/routeShell";
import { useFeedback } from "./Feedback";
import { Notice } from "./Notice";

export function McpKeySection() {
  const [active, setActive] = useState<boolean | null>(null);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const { showConfirm } = useFeedback();

  useEffect(() => {
    let mounted = true;
    mcpKeyApi.status().then(({ active }) => {
      if (mounted) setActive(active);
    }).catch(() => {
      if (mounted) setError("Couldn't load your MCP key status.");
    });
    return () => { mounted = false; };
  }, []);

  async function updateKey(revoke: boolean) {
    if (active === null || busy) return;
    setBusy(true);
    try {
      if (active) {
        const confirmed = await showConfirm({
          title: revoke ? "Revoke MCP key?" : "Replace MCP key?",
          message: "Clients using your current key will lose access.",
          confirmLabel: revoke ? "Revoke key" : "Replace key",
          variant: "warning",
        });
        if (!confirmed) return;
      }
      setError("");
      setCopied(false);
      if (revoke) {
        await mcpKeyApi.revoke();
        setActive(false);
        setKey("");
      } else {
        const result = await mcpKeyApi.rotate();
        setKey(result.key);
        setActive(true);
      }
    } catch {
      setKey("");
      setError("Couldn't update your MCP key. Check its status before trying again.");
      setActive(null);
    } finally {
      setBusy(false);
    }
  }

  async function reload() {
    setBusy(true);
    try {
      const status = await mcpKeyApi.status();
      setActive(status.active);
      setError("");
    } catch {
      setError("Couldn't load your MCP key status.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="settings-card" aria-labelledby="settings-mcp-title">
      <div className="settings-card-head">
        <h2 id="settings-mcp-title" className="settings-card-title">Scaly MCP</h2>
        <p className="settings-help">
          Give a compatible AI client read-only access to your invoices, customer names, and dashboard totals.{" "}
          <a href={MCP_DOCUMENT_PATH}>Read the setup guide</a>.
        </p>
      </div>
      <div className="settings-card-body">
      {error && <Notice tone="error">{error}</Notice>}
      {key && (
        <div className="settings-row-copy">
          <label className="settings-row-label" htmlFor="scaly-mcp-key">Your new key</label>
          <input id="scaly-mcp-key" className="field-input" value={key} readOnly autoComplete="off" spellCheck={false} onFocus={event => event.currentTarget.select()} />
          <p className="settings-help">Copy it now. This is the only time Scaly shows it.</p>
        </div>
      )}
      <div className="settings-account-buttons" aria-busy={busy}>
        {key && (
          <button type="button" className="primaryButton" disabled={busy} onClick={async () => {
            try {
              await navigator.clipboard.writeText(key);
              setCopied(true);
            } catch {
              document.getElementById("scaly-mcp-key")?.focus();
            }
          }}>{copied ? "Copied" : "Copy key"}</button>
        )}
        {active !== null ? (
          <>
            <button type="button" className="secondaryButton" disabled={busy} onClick={() => void updateKey(false)}>
              {active ? "Replace key" : "Generate key"}
            </button>
            {active && <button type="button" className="ghostButton" disabled={busy} onClick={() => void updateKey(true)}>Revoke key</button>}
          </>
        ) : error ? (
          <button type="button" className="secondaryButton" disabled={busy} onClick={() => void reload()}>Retry</button>
        ) : <p className="settings-help" role="status">Checking key status…</p>}
      </div>
      </div>
    </section>
  );
}
