export function SignOutSection({ onSignOut }: { onSignOut: () => void }) {
  return <section className="card settings-card" aria-labelledby="settings-signout-title" aria-describedby="settings-signout-description">
    <div className="settings-card-head"><div>
      <span className="eyebrow">Session</span>
      <h2 id="settings-signout-title" className="settings-card-title">Sign out</h2>
    </div></div>
    <p id="settings-signout-description" className="settings-help">Sign out of your current session. Your account and saved records stay available when you sign in again.</p>
    <div className="settings-account-buttons">
      <button type="button" className="secondaryButton" onClick={onSignOut}>Sign out</button>
    </div>
  </section>;
}
