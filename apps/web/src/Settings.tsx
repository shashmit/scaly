import { useState, useEffect } from "react";
import { useClerk, useUser } from "@clerk/clerk-react";
import { usersApi } from "./lib/api";
import { CURRENCIES } from "./lib/constants";
import { useFeedback } from "./components/Feedback";
import { TemplatePicker } from "./components/TemplatePicker";
import { DEFAULT_TEMPLATE_ID, resolveTemplateId, type InvoiceTemplateId } from "./templates";

interface SettingsProps {
  onSaved: () => void;
  theme: "light" | "dark";
  onThemeChange: (theme: "light" | "dark") => void;
}

/**
 * Settings as a page: who you are (Clerk account) on top, then the
 * preferences the app itself stores.
 */
export function Settings({ onSaved, theme, onThemeChange }: SettingsProps) {
  const { user } = useUser();
  const clerk = useClerk();
  const [loading, setLoading] = useState(false);
  const [defaultCurrency, setDefaultCurrency] = useState("USD");
  const [themeSelection, setThemeSelection] = useState<"light" | "dark">(theme);
  const [defaultTemplate, setDefaultTemplate] = useState<InvoiceTemplateId>(DEFAULT_TEMPLATE_ID);
  const { showLoading, updateToast, showConfirm } = useFeedback();

  useEffect(() => {
    loadSettings();
  }, []);

  useEffect(() => {
    setThemeSelection(theme);
  }, [theme]);

  const loadSettings = async () => {
    try {
      const res = await usersApi.getMe();
      if (res.user?.defaultCurrency) setDefaultCurrency(res.user.defaultCurrency);
      if (res.user?.theme === "light" || res.user?.theme === "dark") setThemeSelection(res.user.theme);
      setDefaultTemplate(resolveTemplateId(res.user?.defaultInvoiceTemplate));
    } catch (err) {
      console.error("Failed to load settings", err);
    }
  };

  const handleSave = async () => {
    const toastId = showLoading({ title: "Saving settings", message: "Updating preferences..." });
    try {
      setLoading(true);
      await usersApi.updateSettings({ defaultCurrency, theme: themeSelection, defaultInvoiceTemplate: defaultTemplate });
      onThemeChange(themeSelection);
      onSaved();
      updateToast(toastId, { variant: "success", title: "Settings saved", message: "Your preferences are updated.", duration: 3000, persist: false });
    } catch (err) {
      console.error("Failed to update settings", err);
      updateToast(toastId, { variant: "error", title: "Save failed", message: "Unable to update settings.", duration: 4000, persist: false });
    } finally {
      setLoading(false);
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

  const fullName = user?.fullName || [user?.firstName, user?.lastName].filter(Boolean).join(" ") || "Your account";
  const email = user?.primaryEmailAddress?.emailAddress || "";
  const initials = fullName.split(" ").map((p) => p[0]).filter(Boolean).slice(0, 2).join("").toUpperCase() || "?";

  return (
    <div className="page page-padded page-content">
      <header className="header">
        <div>
          <p className="header-subtitle">Settings · account &amp; preferences</p>
          <h1 className="header-title">Settings</h1>
          <p className="header-lede">Who you are, and how Scaly should behave.</p>
        </div>
      </header>

      <div className="settings-stack">
        {/* Account */}
        <section className="card settings-card">
          <div className="settings-card-head">
            <div>
              <span className="eyebrow">Account</span>
              <h2 style={{ margin: "0.2rem 0 0" }}>Signed in as</h2>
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
        <section className="card settings-card">
          <div className="settings-card-head">
            <div>
              <span className="eyebrow">Preferences</span>
              <h2 style={{ margin: "0.2rem 0 0" }}>Defaults</h2>
            </div>
          </div>

          <div className="settings-grid">
            <div className="settings-field">
              <label className="field-label" htmlFor="settings-currency">Default currency</label>
              <select
                id="settings-currency"
                value={defaultCurrency}
                onChange={(e) => setDefaultCurrency(e.target.value)}
                className="field-input"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>{c.code} - {c.name}</option>
                ))}
              </select>
              <p className="settings-help">Used for new invoices and customers unless they set their own.</p>
            </div>

            <div className="settings-field">
              <span className="field-label">Theme</span>
              <div className="theme-toggle" role="radiogroup" aria-label="Theme">
                {(["light", "dark"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={themeSelection === t}
                    onClick={() => setThemeSelection(t)}
                    className={`theme-option ${themeSelection === t ? "theme-option--active" : ""}`}
                  >
                    <span className={`theme-swatch theme-swatch--${t}`} aria-hidden="true" />
                    {t === "light" ? "Light" : "Dark"}
                  </button>
                ))}
              </div>
              <p className="settings-help">Applies across the app as soon as you save.</p>
            </div>

            <div className="settings-field settings-field--wide">
              <TemplatePicker
                label="Default invoice template"
                value={defaultTemplate}
                onChange={setDefaultTemplate}
              />
              <p className="settings-help">Pre-selected on new invoices. Each invoice can still pick its own.</p>
            </div>
          </div>

          <div className="settings-actions">
            <button type="button" onClick={handleSave} className="primaryButton" disabled={loading}>
              {loading ? "Saving..." : "Save settings"}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
