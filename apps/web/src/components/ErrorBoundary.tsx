import { Component, type ErrorInfo, type ReactNode } from "react";
import { reportError } from "../lib/errorReporting";

/**
 * Catches a crash while rendering and shows a way forward instead of a blank
 * page. `resetKey` clears the error when it changes, so navigating to another
 * screen recovers without a full reload.
 */
export class ErrorBoundary extends Component<
  { children: ReactNode; resetKey?: string; fullPage?: boolean },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportError(Object.assign(error, { stack: `${error.stack ?? ""}\n${info.componentStack ?? ""}` }), "render");
  }

  componentDidUpdate(previous: { resetKey?: string }) {
    if (this.state.error && previous.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className={this.props.fullPage ? "error-screen error-screen--page" : "error-screen"} role="alert">
        <h1 className="error-screen-title">Something went wrong on this screen</h1>
        <p className="error-screen-body">
          Your data is safe. Reload to try again; if it keeps happening, the error has been logged for us to look at.
        </p>
        <div className="error-screen-actions">
          <button type="button" className="primaryButton" onClick={() => window.location.reload()}>Reload</button>
          <a className="secondaryButton" href="/dashboard">Go to dashboard</a>
        </div>
      </div>
    );
  }
}
