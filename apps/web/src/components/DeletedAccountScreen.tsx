import { useEffect, useRef, useState } from "react";
import { useClerk } from "@clerk/clerk-react";
import { setBusinessCacheOwner } from "../lib/business";
import { usersApi } from "../lib/api";
import { DELETE_ACCOUNT_CONFIRMATION } from "../../../../convex/lib/account";

export function DeletedAccountScreen({ identityDeleted }: { identityDeleted: boolean }) {
  const clerk = useClerk();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const started = useRef(false);
  const signOut = async () => {
    setBusy(true); setError("");
    setBusinessCacheOwner(null);
    try { await clerk.signOut({ redirectUrl: "/" }); }
    catch { setError("Your account is deleted, but sign-out could not finish. Please try again."); }
    finally { setBusy(false); }
  };
  const finishDeletion = async () => {
    setBusy(true); setError("");
    try { await usersApi.deleteAccount(DELETE_ACCOUNT_CONFIRMATION); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Deletion could not finish. Please retry."); }
    finally { setBusy(false); }
  };
  useEffect(() => {
    setBusinessCacheOwner(null);
    if (identityDeleted && !started.current) { started.current = true; void signOut(); }
  }, [identityDeleted]);
  return <main className="page page-padded page-content-narrow">
    <h1>{identityDeleted ? "Account deleted" : "Finish account deletion"}</h1>
    <p>Your Scaly account access has been removed. Your stored invoices and payment records have been retained.</p>
    {!identityDeleted && <p>Finish deleting your Clerk sign-in account to sign up again with the same email. A new signup will not restore your old records.</p>}
    {error ? <p role="alert">{error}</p> : identityDeleted && <p role="status">Signing you out…</p>}
    <button type="button" className="secondaryButton" disabled={busy} onClick={() => void (identityDeleted ? signOut() : finishDeletion())}>{busy ? "Working…" : identityDeleted ? "Sign out" : "Finish deleting account"}</button>
  </main>;
}
