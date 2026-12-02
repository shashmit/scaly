import { createHash, randomBytes } from "node:crypto";
import express, { Router } from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod4";
import { api } from "../../../../convex/_generated/api";
import type { McpRequest } from "../../../../convex/mcp";
import { MCP_KEY_PREFIX, parseMcpKey } from "../../../../shared/mcpKey";
import { ApiError } from "../middleware/errorHandler";
import type { UserRequest } from "../middleware/validateUserContext";

class McpDataError extends Error {
  constructor(public status: number) {
    super("Scaly MCP data request failed");
  }
}

async function readMcpData(key: string, request: McpRequest): Promise<Record<string, unknown>> {
  const site = process.env.CONVEX_SITE_URL || process.env.CONVEX_URL?.replace(/\.convex\.cloud\/?$/, ".convex.site");
  if (!site) throw new McpDataError(503);

  const response = await fetch(new URL("/mcp-data", site), {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(request),
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new McpDataError(response.status);
  return await response.json() as Record<string, unknown>;
}

const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const limit = z.number().int().min(1).max(50).optional();

function createMcpServer(read: (request: McpRequest) => Promise<Record<string, unknown>>) {
  const server = new McpServer({ name: "scaly", version: "0.1.0" }, {
    instructions: "Read-only access to the connected Scaly account. Amounts ending in Cents are hundredths of the returned currency, including JPY. Include reporting warnings when summarizing dashboard totals.",
  });

  async function run(request: McpRequest) {
    try {
      const data = await read(request);
      return { structuredContent: data, content: [{ type: "text" as const, text: JSON.stringify(data) }] };
    } catch (error) {
      const status = error instanceof McpDataError ? error.status : 500;
      const message = status === 401 ? "The Scaly key has been revoked or is invalid."
        : status === 404 ? "Invoice not found."
        : status === 400 ? "Invalid tool input. Use a Scaly ID or a cursor returned by the same invoice filters."
        : "Scaly could not load the data. Try again.";
      return { isError: true, content: [{ type: "text" as const, text: message }] };
    }
  }

  server.registerTool("list_invoices", {
    description: "List outgoing invoices or invoices received from connected businesses. Reuse nextCursor with the same filters to fetch the next page.",
    annotations: readOnly,
    inputSchema: {
      direction: z.enum(["outgoing", "received"]).optional().describe("Defaults to outgoing."),
      status: z.enum(["draft", "sent", "overdue", "paid", "void"]).optional(),
      customerId: z.string().min(1).max(128).optional().describe("Filter outgoing invoices by a Scaly customer ID."),
      cursor: z.string().min(1).max(4096).optional(),
      limit,
    },
  }, ({ direction = "outgoing", limit = 20, ...filters }) => run({ tool: "list_invoices", direction, limit, ...filters }));

  server.registerTool("get_invoice", {
    description: "Get an accessible invoice by ID with line items, totals, and its cash, withholding and remaining balance.",
    annotations: readOnly,
    inputSchema: { invoiceId: z.string().min(1).max(128) },
  }, ({ invoiceId }) => run({ tool: "get_invoice", invoiceId }));

  server.registerTool("find_customers", {
    description: "Search customer names and return matching Scaly customer IDs and billing currencies.",
    annotations: readOnly,
    inputSchema: { search: z.string().trim().min(1).max(120), limit },
  }, ({ search, limit = 20 }) => run({ tool: "find_customers", search, limit }));

  server.registerTool("get_dashboard_summary", {
    description: "Get outstanding and overdue receivables, cash received this month, and reporting warnings in the account's reporting currency.",
    annotations: readOnly,
  }, () => run({ tool: "get_dashboard_summary" }));

  return server;
}

const parseMcpBody = express.json({ limit: "32kb", strict: false });
export const mcpRouter = Router();

mcpRouter.all("/", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    const origin = req.get("Origin");
    if (origin !== undefined && origin !== (process.env.FRONTEND_URL || "http://localhost:5173")) {
      res.status(403).json({ error: "Origin not allowed" });
      return;
    }
    next();
  }, (req, res, next) => {
    parseMcpBody(req, res, error => {
      if (!error) return next();
      const tooLarge = error.type === "entity.too.large";
      res.status(tooLarge ? 413 : 400).json({
        jsonrpc: "2.0", id: null,
        error: { code: -32700, message: tooLarge ? "Request body exceeds 32 KB" : "Invalid JSON request body" },
      });
    });
  }, async (req, res, next) => {
    const key = parseMcpKey(req.get("Authorization"));
    try {
      if (!key) throw new McpDataError(401);
      await readMcpData(key, { tool: "authenticate" });
    } catch (error) {
      if (error instanceof McpDataError && error.status === 401) {
        res.setHeader("WWW-Authenticate", 'Bearer realm="Scaly MCP"');
        res.status(401).json({ error: "A valid Scaly MCP key is required" });
        return;
      }
      next(new ApiError(503, "Scaly MCP is temporarily unavailable"));
      return;
    }

    const server = createMcpServer(request => readMcpData(key, request));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.once("close", () => void server.close());
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      if (!res.headersSent) next(error);
      else res.end();
    }
  });

export const mcpKeyRouter = Router();
mcpKeyRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

mcpKeyRouter.get("/", async (req: UserRequest, res, next) => {
  try {
    res.json(await req.convex!.query(api.mcp.keyStatus, {}));
  } catch (error) {
    next(error);
  }
});

mcpKeyRouter.put("/", async (req: UserRequest, res, next) => {
  try {
    const key = MCP_KEY_PREFIX + randomBytes(32).toString("base64url");
    const digest = createHash("sha256").update(key).digest("hex");
    await req.convex!.mutation(api.mcp.rotateKey, { digest });
    res.json({ key });
  } catch (error) {
    next(error);
  }
});

mcpKeyRouter.delete("/", async (req: UserRequest, res, next) => {
  try {
    await req.convex!.mutation(api.mcp.revokeKey, {});
    res.json({ active: false });
  } catch (error) {
    next(error);
  }
});
