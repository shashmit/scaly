/**
 * Shown for a URL that is not part of the site. The same markup is written to
 * dist/404.html at build time, which the host serves with a real 404 status;
 * plain links (not router links) keep that static copy working without script.
 */
export const NOT_FOUND_META = {
  title: "Page not found — Scaly",
  description: "This page does not exist on Scaly.",
  path: "/404",
};

export function NotFound() {
  return (
    <main className="error-screen error-screen--page">
      <h1 className="error-screen-title">This page doesn’t exist</h1>
      <p className="error-screen-body">
        The link may be out of date, or the address was mistyped.
      </p>
      <div className="error-screen-actions">
        <a className="primaryButton" href="/">Go to Scaly</a>
        <a className="secondaryButton" href="/document">Read the guide</a>
      </div>
    </main>
  );
}
