import { Link } from "react-router-dom";
import { MCP_DOCUMENT_PATH } from "../lib/routeShell";

/**
 * The links at the foot of every public page. The blog lives here rather than
 * in the header, which stays for the two things a visitor came to do.
 */
export function FooterLinks() {
  return (
    <nav className="lp-foot-links" aria-label="Footer">
      <Link to="/blog">Blog</Link>
      <Link to="/document">Product guide</Link>
      <a href={MCP_DOCUMENT_PATH}>MCP guide</a>
      <Link to="/">Sign in</Link>
    </nav>
  );
}
