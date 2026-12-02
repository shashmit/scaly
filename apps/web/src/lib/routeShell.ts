/**
 * Which URLs belong to the signed-in workspace. One list, shared by the router
 * (to start loading the workspace early) and by the hosting config test, which
 * checks vercel.json serves the app shell for exactly these and a real 404 for
 * anything else.
 */
export const WORKSPACE_SECTIONS = [
  "dashboard", "setting", "settings", "customers", "analytics", "recurring", "history", "inbox", "invoices",
] as const;

export const MCP_DOCUMENT_PATH = "/document/mcp";

export function isWorkspacePath(pathname: string): boolean {
  const first = pathname.split("/")[1] ?? "";
  return (WORKSPACE_SECTIONS as readonly string[]).includes(first);
}

/**
 * Clerk keeps `__client_uat` on the app's own domain: "0" when signed out, a
 * timestamp when a session exists. It is only a hint for what to show while
 * the auth library loads; the real answer always replaces it.
 */
export function likelySignedIn(cookie: string): boolean {
  const match = /(?:^|;\s*)__client_uat(?:_[^=]*)?=(\d+)/.exec(cookie);
  return match !== null && match[1] !== "0";
}

/** The blog index and its posts: public, prerendered reading pages. */
export function isPublicContentPath(pathname: string): boolean {
  return pathname === "/blog" || pathname.startsWith("/blog/");
}

/** Pages a search engine should index. Everything else is the signed-in app. */
export function isIndexablePath(pathname: string): boolean {
  return pathname === "/" || pathname === "/document" || pathname === MCP_DOCUMENT_PATH || isPublicContentPath(pathname);
}
