import { useEffect, useState } from "react";
import { connectionsApi, businessesApi } from "./lib/api";

interface ConnectModalProps {
  onClose: () => void;
  onConnected: (result: { customerId: string; businessName: string; alreadyConnected: boolean }) => void;
}

/** Enter another business's code; pick which of yours is connecting. */
export function ConnectModal({ onClose, onConnected }: ConnectModalProps) {
  const [code, setCode] = useState("");
  const [businesses, setBusinesses] = useState<Array<{ _id: string; name: string }>>([]);
  const [businessId, setBusinessId] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    businessesApi.list().then((res) => {
      setBusinesses(res.businesses || []);
      if (res.defaultBusinessId) setBusinessId(res.defaultBusinessId);
      else if (res.businesses?.[0]) setBusinessId(res.businesses[0]._id);
    }).catch(() => {});
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await connectionsApi.connect(code, businesses.length > 1 ? businessId : undefined);
      onConnected(result);
    } catch (err: any) {
      setError(err?.message || "Couldn't connect. Check the code and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="card modal-card" style={{ width: "min(460px, 100%)" }}>
        <span className="eyebrow">Connect</span>
        <h2 style={{ margin: "0.2rem 0 0.5rem" }}>Connect with a code</h2>
        <p className="settings-help" style={{ marginBottom: "1.25rem" }}>
          Paste the connect code from another business that uses Scaly. You'll be able to send each other invoices right away.
        </p>
        <form onSubmit={submit}>
          <div style={{ marginBottom: "1rem" }}>
            <label className="field-label" htmlFor="connect-code">Their code</label>
            <input
              id="connect-code"
              className="field-input mono"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="SCL-XXXX-XXXX"
              autoFocus
              autoComplete="off"
              spellCheck={false}
            />
            {error && <span className="field-error">{error}</span>}
          </div>
          {businesses.length > 1 && (
            <div style={{ marginBottom: "1rem" }}>
              <label className="field-label" htmlFor="connect-business">Connect as</label>
              <select id="connect-business" className="field-input" value={businessId} onChange={(e) => setBusinessId(e.target.value)}>
                {businesses.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
              </select>
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem", marginTop: "1.25rem" }}>
            <button type="button" className="ghostButton" onClick={onClose}>Cancel</button>
            <button type="submit" className="primaryButton" disabled={loading || code.trim().length < 8}>
              {loading ? "Connecting..." : "Connect"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
