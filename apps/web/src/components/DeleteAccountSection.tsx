import { useRef, useState } from "react";
import { usersApi } from "../lib/api";
import { deleteConfirmedAccount } from "../lib/accountDeletion";
import { DELETE_ACCOUNT_CONFIRMATION } from "../../../../convex/lib/account";

export function DeleteAccountSection() {
  const [expanded, setExpanded] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting.current || deleted || confirmation !== DELETE_ACCOUNT_CONFIRMATION) return;
    submitting.current = true; setBusy(true); setError("");
    try {
      await deleteConfirmedAccount(confirmation, usersApi.deleteAccount);
      setDeleted(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to delete your account. Please try again.");
    } finally { submitting.current = false; setBusy(false); }
  };
  return <section className="card settings-card" aria-labelledby="settings-delete-title" aria-describedby="settings-delete-description">
    <div className="settings-card-head"><div>
      <span className="eyebrow">Account</span>
      <h2 id="settings-delete-title" className="settings-card-title">Delete account</h2>
    </div></div>
    <p id="settings-delete-description" className="settings-help">Permanently remove your sign-in account and access to Scaly. You’ll be asked to confirm before deletion.</p>
    {deleted ? <p role="status">Your account has been deleted. Signing you out…</p> : expanded ? <form onSubmit={submit} style={{ marginTop: "1rem" }}>
      <label className="settings-row-label" htmlFor="delete-account-confirmation">Type <strong>{DELETE_ACCOUNT_CONFIRMATION}</strong> to confirm</label>
      <input id="delete-account-confirmation" className="field-input" value={confirmation} onChange={e => setConfirmation(e.target.value)} disabled={busy} autoComplete="off" spellCheck={false} autoFocus aria-describedby="delete-account-warning" />
      <p id="delete-account-warning" className="settings-help">This removes your sign-in identity and Scaly account access. It does not erase your stored financial records.</p>
      {error && <p role="alert" style={{ color: "var(--text-error)" }}>{error}</p>}
      <div className="settings-actions-buttons" style={{ marginTop: "1rem" }}>
        <button type="button" className="secondaryButton" disabled={busy} onClick={() => { setExpanded(false); setConfirmation(""); setError(""); }}>Cancel</button>
        <button type="submit" className="primaryButton" style={{ background: "var(--text-error, #b42318)", color: "white" }} disabled={busy || confirmation !== DELETE_ACCOUNT_CONFIRMATION}>{busy ? "Deleting account…" : "Delete my account"}</button>
      </div>
    </form> : <div className="settings-account-buttons">
      <button type="button" className="secondaryButton" style={{ color: "var(--text-error)" }} onClick={() => setExpanded(true)}>Delete account</button>
    </div>}
  </section>;
}
