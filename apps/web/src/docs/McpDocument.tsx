import { useRef, useState } from "react";
import { DocumentLayout, Section, Steps } from "./DocumentLayout";
import { SITE_URL, usePageMeta } from "../lib/pageMeta";
import { MCP_DOCUMENT_PATH } from "../lib/routeShell";

const endpoint = `${SITE_URL}/api/mcp`;

export const MCP_DOCUMENT_META = {
  title: "Scaly MCP — Setup and tool reference",
  description: "Connect Codex or another MCP client to Scaly. Learn how to use an access key, look up invoices and customers, and read dashboard totals.",
  path: MCP_DOCUMENT_PATH,
};

const sections = [
  { id: "connect", label: "Connect" },
  { id: "tools", label: "Tool reference" },
  { id: "test", label: "Test the connection" },
  { id: "access", label: "Manage access" },
  { id: "troubleshoot", label: "Troubleshooting" },
];

const codexConfig = `[mcp_servers.scaly]
url = "${endpoint}"
bearer_token_env_var = "SCALY_MCP_KEY"`;

const connectionCheck = [
  `SCALY_MCP_URL="${endpoint}"`,
  "",
  "scaly_mcp() {",
  '  curl -sS "$SCALY_MCP_URL" \\',
  '    -H "Authorization: Bearer $SCALY_MCP_KEY" \\',
  "    -H 'Content-Type: application/json' \\",
  "    -H 'Accept: application/json, text/event-stream' \\",
  '    -H "MCP-Protocol-Version: 2025-11-25" \\',
  '    -d "$1"',
  "}",
  "",
  "scaly_mcp '{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"initialize\",\"params\":{",
  '  "protocolVersion":"2025-11-25","capabilities":{},',
  '  "clientInfo":{"name":"scaly-check","version":"1.0.0"}',
  "}}'",
  "scaly_mcp '{\"jsonrpc\":\"2.0\",\"method\":\"notifications/initialized\"}'",
  "scaly_mcp '{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"tools/list\"}'",
].join("\n");

export function McpDocument({ staticRender = false }: { staticRender?: boolean } = {}) {
  usePageMeta(MCP_DOCUMENT_META);
  return (
    <DocumentLayout sections={sections} staticRender={staticRender}>
      <p className="doc-breadcrumb"><a href="/document">Product guide</a> / Scaly MCP</p>
      <h1 className="doc-h1">Scaly MCP</h1>
      <p className="doc-lede">
        Connect Codex or another Model Context Protocol client to your Scaly account.
        Ask about invoices, customers, and balances through four read-only tools.
      </p>

      <Section id="connect" title="Connect a client">
        <Steps items={[
          { title: "Generate an access key", body: "Sign in to Scaly and open Settings → Scaly MCP → Generate key. Copy the key when it appears. Scaly displays it once." },
          { title: "Add Scaly to your client", body: "Choose a remote MCP server with the Streamable HTTP transport. Use the endpoint below and send the key as a bearer token on each request." },
          { title: "Try it", body: "Ask “Which of my invoices are overdue?” or “How much cash have I received this month?”" },
        ]} />
        <dl className="mcp-connection">
          <dt>Server URL</dt>
          <dd><code>{endpoint}</code></dd>
          <dt>Transport</dt>
          <dd>Streamable HTTP</dd>
          <dt>Authorization header</dt>
          <dd><code>Bearer YOUR_SCALY_MCP_KEY</code></dd>
        </dl>
        <h3 className="doc-h3">Codex configuration</h3>
        <p>Make <code>SCALY_MCP_KEY</code> available in the environment that launches Codex, then add this to <code>~/.codex/config.toml</code>.</p>
        <CodeBlock label="Codex TOML" value={codexConfig} />
        <p>When developing locally, use <code>http://localhost:3001/api/mcp</code> and generate the key in the workspace backed by the same Convex deployment.</p>
      </Section>

      <Section id="tools" title="Tool reference">
        <p>The examples below show the arguments to pass to each tool. A successful response contains JSON in <code>structuredContent</code>.</p>
        <h3 className="doc-h3"><code>list_invoices</code></h3>
        <p>Lists invoices for the connected account, with IDs, numbers, dates, currencies, totals, and statuses.</p>
        <ul className="mcp-list">
          <li><code>direction</code> defaults to <code>outgoing</code>. Use <code>received</code> for invoices sent to your account.</li>
          <li>Optional <code>status</code> accepts <code>draft</code>, <code>sent</code>, <code>overdue</code>, <code>paid</code>, or <code>void</code>.</li>
          <li>Optional <code>customerId</code> filters outgoing invoices. Look it up with <code>find_customers</code>.</li>
          <li><code>limit</code> accepts 1–50 and defaults to 20. Pass <code>nextCursor</code> back as <code>cursor</code> with the same filters. A null cursor marks the end.</li>
        </ul>
        <CodeBlock label="Overdue invoices" value={'{"direction":"outgoing","status":"overdue","limit":10}'} />

        <h3 className="doc-h3"><code>get_invoice</code></h3>
        <p>Use the <code>invoiceId</code> from <code>list_invoices</code> to see line items, totals, and amounts settled. Draft and void invoices return a null balance.</p>
        <CodeBlock label="Invoice detail" value={'{"invoiceId":"INVOICE_ID_FROM_LIST"}'} />

        <h3 className="doc-h3"><code>find_customers</code></h3>
        <p>Search customer names with <code>search</code> and an optional <code>limit</code> of 1–50, defaulting to 20. Matches include the customer ID, name, and saved billing currency when set.</p>
        <CodeBlock label="Customer lookup" value={'{"search":"Kaveri","limit":5}'} />

        <h3 className="doc-h3"><code>get_dashboard_summary</code></h3>
        <p>Call with empty arguments for outstanding, overdue, and not-yet-overdue balances, plus cash received this month and any reporting warnings. Totals use the account’s reporting currency.</p>
        <CodeBlock label="Dashboard summary" value="{}" />

        <h3 className="doc-h3">How to read amounts</h3>
        <p>
          Divide every field ending in <code>Cents</code> by 100 and use the currency in the response, including for JPY.
          For example, <code>totalCents: 4720000</code> with <code>currency: "INR"</code> represents ₹47,200.
          Withheld tax reduces the balance. Cash reporting counts the cash received and includes warnings when some entries are excluded.
        </p>
      </Section>

      <Section id="test" title="Test the connection">
        <p>
          With <code>SCALY_MCP_KEY</code> in your shell environment, run this check to initialize the connection and list the tools.
          A successful <code>tools/list</code> response contains all four tool names.
        </p>
        <CodeBlock label="Terminal connection check" value={connectionCheck} />
      </Section>

      <Section id="access" title="Manage access">
        <p>
          The key gives your client read-only access to the supported records across every business profile in the account.
          Keep it in your client’s secret storage or environment.
        </p>
        <p>
          Scaly supports one active key per account. In <strong>Settings → Scaly MCP</strong>, choose <strong>Replace key</strong> to
          issue a new key and invalidate the previous one. Choose <strong>Revoke key</strong> to disconnect clients immediately.
        </p>
      </Section>

      <Section id="troubleshoot" title="Troubleshooting">
        <h3 className="doc-h3">401 Unauthorized</h3>
        <p>Check the bearer header and confirm the key is still active. For a preview or local server, generate the key on the matching Scaly deployment.</p>
        <h3 className="doc-h3">403 Origin not allowed</h3>
        <p>Use a desktop or terminal MCP client, or the server-side connection option in your client. Scaly checks the origin of browser requests.</p>
        <h3 className="doc-h3">404 at the server URL</h3>
        <p>Check that the URL ends in <code>/api/mcp</code>. If you are self-hosting, deploy the matching API and Convex functions before connecting a client.</p>
        <h3 className="doc-h3">Invoice not found</h3>
        <p>Use the <code>invoiceId</code> returned by <code>list_invoices</code>. The connected account can open invoices it created and invoices delivered to it.</p>
        <h3 className="doc-h3">503 Service unavailable</h3>
        <p>Retry the connection. On self-hosted deployments, check that the API can reach the Convex HTTP Actions URL. Set <code>CONVEX_SITE_URL</code> for a local or custom Convex host.</p>
      </Section>
    </DocumentLayout>
  );
}

function CodeBlock({ label, value }: { label: string; value: string }) {
  const code = useRef<HTMLPreElement>(null);
  const [status, setStatus] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("Copied");
    } catch {
      const selection = window.getSelection();
      if (selection && code.current) {
        const range = document.createRange();
        range.selectNodeContents(code.current);
        selection.removeAllRanges();
        selection.addRange(range);
      }
      setStatus("Code selected for copying");
    }
  }

  return (
    <div className="mcp-code">
      <div className="mcp-code-bar">
        <span>{label}</span>
        <button type="button" onClick={() => void copy()} aria-label={`Copy ${label}`}>
          {status === "Copied" ? "Copied" : "Copy"}
        </button>
      </div>
      <pre ref={code} tabIndex={0} aria-label={label}><code>{value}</code></pre>
      <span className="sr-only" role="status">{status}</span>
    </div>
  );
}
