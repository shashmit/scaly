import { useState, useEffect } from "react";
import { useClerk, useUser } from "@clerk/clerk-react";
import { usersApi } from "./lib/api";
import { CURRENCIES } from "./lib/constants";
import { useFeedback } from "./components/Feedback";
import { TemplatePicker } from "./components/TemplatePicker";
import { DEFAULT_TEMPLATE_ID, resolveTemplateId, type InvoiceTemplateId } from "./templates";
import { displayNameFor, initialsFor, settingsChanged, type SettingsDraft } from "./lib/settings";

interface SettingsProps {
  onSaved: () => void;
  theme: "light" | "dark";
  onThemeChange: (theme: "light" | "dark") => void;
}

const THEMES: { id: "light" | "dark"; label: string; hint: string }[] = [
  { id: "light", label: "Light", hint: "Warm paper, poster ink." },
  { id: "dark", label: "Dark", hint: "Night sky, cream type." },
];

/**
 * Settings as a page: who you are (Clerk account) on top, then the
 * preferences the app itself stores. Each preference is a row: what it is
 * and why on the left, the control on the right; rows stack on phones.
 * Save only lights up once something actually changed.
 */
export function Settings({ onSaved, theme, onThemeChange }: SettingsProps) {
  const { user } = useUser();
  const clerk = useClerk();
  const { showLoading, updateToast, showConfirm } = useFeedback();

  const initial: SettingsDraft = { defaultCurrency: "USD", theme, defaultInvoiceTemplate: DEFAULT_TEMPLATE_ID };
  const [saved, setSaved] = useState<SettingsDraft>(initial);
  const [draft, setDraft] = useState<SettingsDraft>(initial);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);

  const dirty = settingsChanged(saved, draft);
  const update = (patch: Partial<SettingsDraft>) => setDraft((d) => ({ ...d, ...patch }));

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await usersApi.getMe();
        if (cancelled) return;
        const fromServer: SettingsDraft = {
          defaultCurrency: res.user?.defaultCurrency || "USD",
          theme: res.user?.theme === "dark" ? "dark" : res.user?.theme === "light" ? "light" : theme,
          defaultInvoiceTemplate: resolveTemplateId(res.user?.defaultInvoiceTemplate),
        };
        setSaved(fromServer);
        setDraft(fromServer);
      } catch (err) {
        console.error("Failed to load settings", err);
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // If the theme changes elsewhere, treat that as the new saved value.
  useEffect(() => {
    setSaved((s) => ({ ...s, theme }));
    setDraft((d) => (d.theme === saved.theme ? { ...d, theme } : d));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);

  const handleSave = async () => {
    if (!dirty || saving) return;
    const toastId = showLoading({ title: "Saving settings", message: "Updating preferences..." });
    try {
      setSaving(true);
      await usersApi.updateSettings({
        defaultCurrency: draft.defaultCurrency,
        theme: draft.theme,
        defaultInvoiceTemplate: draft.defaultInvoiceTemplate as InvoiceTemplateId,
      });
      setSaved(draft);
      onThemeChange(draft.theme);
      onSaved();
      updateToast(toastId, { variant: "success", title: "Settings saved", message: "Your preferences are updated.", duration: 3000, persist: false });
    } catch (err) {
      console.error("Failed to update settings", err);
      updateToast(toastId, { variant: "error", title: "Save failed", message: "Unable to update settings.", duration: 4000, persist: false });
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    const ok = await showConfirm({
      title: "Sign out?",
      message: "You'll be taken back to the landing page.",
      confirmLabel: "Sign out",
      cancelLabel: "Stay",
      variant: "warning",
    });
    if (!ok) return;
    await clerk.signOut({ redirectUrl: "/" });
  };

  const fullName = displayNameFor(user);
  const email = user?.primaryEmailAddress?.emailAddress || "";
  const initials = initialsFor(fullName);

  return (
    <div className="page page-padded page-content settings-page">
      <header className="header">
        <div>
          <p className="header-subtitle">Settings · account &amp; preferences</p>
          <h1 className="header-title">Settings</h1>
          <p className="header-lede">Who you are, and how Scaly should behave.</p>
        </div>
      </header>

      <div className="settings-stack">
        {/* Account */}
        <section className="card settings-card" aria-labelledby="settings-account-title">
          <div className="settings-card-head">
            <div>
              <span className="eyebrow">Account</span>
              <h2 id="settings-account-title" className="settings-card-title">Signed in as</h2>
            </div>
          </div>

          <div className="account-row">
            {user?.imageUrl ? (
              <img className="account-avatar" src={user.imageUrl} alt="" />
            ) : (
              <div className="account-avatar account-avatar--initials" aria-hidden="true">{initials}</div>
            )}
            <div className="account-meta">
              <div className="account-name">{fullName}</div>
              {email && <div className="account-email mono">{email}</div>}
            </div>
            <div className="account-actions">
              <button type="button" className="secondaryButton" onClick={() => clerk.openUserProfile()}>
                Manage account
              </button>
              <button type="button" className="ghostButton account-signout" onClick={handleSignOut}>
                Sign out
              </button>
            </div>
          </div>
        </section>

        {/* Preferences */}
        <section className="card settings-card" aria-labelledby="settings-prefs-title">
          <div className="settings-card-head">
            <div>
              <span className="eyebrow">Preferences</span>
              <h2 id="settings-prefs-title" className="settings-card-title">Defaults</h2>
            </div>
            {dirty && <span className="settings-status">Unsaved changes</span>}
          </div>

          <div className="settings-rows" aria-busy={!loaded}>
            <div className="settings-row">
              <div className="settings-row-copy">
                <label className="settings-row-label" htmlFor="settings-currency">Default currency</label>
                <p className="settings-help">Used for new invoices and customers unless they set their own.</p>
              </div>
              <div className="settings-row-control">
                <select
                  id="settings-currency"
                  value={draft.defaultCurrency}
                  onChange={(e) => update({ defaultCurrency: e.target.value })}
                  className="field-input"
                  disabled={!loaded}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>{c.code} - {c.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="settings-row">
              <div className="settings-row-copy">
                <span className="settings-row-label" id="settings-theme-label">Theme</span>
                <p className="settings-help">Applies across the app as soon as you save.</p>
              </div>
              <div className="settings-row-control">
                <div className="theme-tiles" role="radiogroup" aria-labelledby="settings-theme-label">
                  {THEMES.map((t) => {
                    const active = draft.theme === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={!loaded}
                        onClick={() => update({ theme: t.id })}
                        className={`theme-tile${active ? " theme-tile--active" : ""}`}
                      >
                        <span className={`theme-tile-preview theme-tile-preview--${t.id}`} aria-hidden="true">
                          <span className="theme-tile-rail" />
                          <span className="theme-tile-page">
                            <span className="theme-tile-line theme-tile-line--title" />
                            <span className="theme-tile-line" />
                            <span className="theme-tile-line theme-tile-line--short" />
                            <span className="theme-tile-dot" />
                          </span>
                        </span>
                        <span className="theme-tile-text">
                          <span className="theme-tile-name">{t.label}</span>
                          <span className="theme-tile-hint">{t.hint}</span>
                        </span>
                        <span className="theme-tile-check" aria-hidden="true">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="settings-row settings-row--stacked">
              <div className="settings-row-copy">
                <span className="settings-row-label">Default invoice template</span>
                <p className="settings-help">Pre-selected on new invoices. Each invoice can still pick its own.</p>
              </div>
              <div className="settings-row-control">
                <TemplatePicker
                  label="Default invoice template"
                  value={draft.defaultInvoiceTemplate}
                  onChange={(id) => update({ defaultInvoiceTemplate: id })}
                  disabled={!loaded}
                />
              </div>
            </div>
          </div>

          <div className="settings-actions">
            <span className="settings-actions-hint">
              {dirty ? "Changes are not saved yet." : loaded ? "Everything is saved." : "Loading your preferences…"}
            </span>
            <div className="settings-actions-buttons">
              {dirty && (
                <button type="button" className="ghostButton" onClick={() => setDraft(saved)} disabled={saving}>
                  Reset
                </button>
              )}
              <button type="button" onClick={handleSave} className="primaryButton" disabled={saving || !dirty}>
                {saving ? "Saving..." : "Save settings"}
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
