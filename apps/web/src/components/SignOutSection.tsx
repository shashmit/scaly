export function SignOutSection({ onSignOut }: { onSignOut: () => void }) {
  return <section className="settings-card" aria-labelledby="settings-signout-title" aria-describedby="settings-signout-description">
    <div className="settings-card-head">
      <h2 id="settings-signout-title" className="settings-card-title">Sign out</h2>
      <p id="settings-signout-description" className="settings-help">Sign out of your current session. Your account and saved records stay available when you sign in again.</p>
    </div>
    <div className="settings-card-body settings-account-buttons">
      <button type="button" className="secondaryButton" onClick={onSignOut}>Sign out</button>
    </div>
  </section>;
}
