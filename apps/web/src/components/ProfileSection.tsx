import { useEffect, useRef, useState } from "react";
import { usersApi, type UserProfile } from "../lib/api";
import { validateProfileChange } from "../../../../convex/lib/clerkProfile";

export function ProfileSection() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pending = useRef(false);
  const accept = (user: UserProfile) => {
    setProfile(user); setFirstName(user.firstName ?? user.name); setLastName(user.lastName ?? "");
  };
  useEffect(() => {
    let cancelled = false;
    usersApi.syncProfile().then(({ user }) => { if (!cancelled) accept(user); })
      .catch(cause => { if (!cancelled) setError(cause instanceof Error ? cause.message : "Unable to load your profile. Refresh the page to try again."); })
      .finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, []);
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const changes = { firstName, lastName };
      validateProfileChange(changes);
      accept((await usersApi.updateProfile(changes)).user);
      setNotice("Profile saved.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save your profile. Please try again."); }
    finally { pending.current = false; setBusy(false); }
  };
  const dirty = !!profile && (firstName !== (profile.firstName ?? profile.name) || lastName !== (profile.lastName ?? ""));
  return <section className="settings-card" aria-labelledby="settings-account-title">
    <div className="settings-card-head"><h2 id="settings-account-title" className="settings-card-title">Your profile</h2>
      <p className="settings-help">Your name on this account. Invoices use your business details instead.</p></div>
    <form className="settings-card-body" onSubmit={save} aria-busy={busy}>
      <fieldset className="settings-fields" disabled={busy || !profile}>
        <div><label className="settings-row-label" htmlFor="profile-first-name">First name</label><input id="profile-first-name" className="field-input" autoComplete="given-name" maxLength={100} value={firstName} onChange={e => setFirstName(e.target.value)} /></div>
        <div><label className="settings-row-label" htmlFor="profile-last-name">Last name</label><input id="profile-last-name" className="field-input" autoComplete="family-name" maxLength={100} value={lastName} onChange={e => setLastName(e.target.value)} /></div>
        <div className="settings-fields-wide"><label className="settings-row-label" htmlFor="profile-email">Email</label><input id="profile-email" className="field-input" type="email" value={profile?.email ?? ""} readOnly aria-describedby="profile-email-help" /><p id="profile-email-help" className="settings-help">Your verified sign-in email. Email changes are not available here.</p></div>
        <button className="primaryButton" type="submit" disabled={!dirty}>{busy ? "Saving…" : "Save profile"}</button>
      </fieldset>
      {notice && <p role="status">{notice}</p>}
      {busy && <p role="status">Syncing your profile…</p>}
      {error && <p role="alert" style={{ color: "var(--text-error)" }}>{error}</p>}
    </form>
  </section>;
}
