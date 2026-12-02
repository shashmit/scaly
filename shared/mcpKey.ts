// Shared between the public MCP endpoint and the Convex credential boundary.
export const MCP_KEY_PREFIX = "scaly_mcp_";
const bearerKey = /^Bearer (scaly_mcp_[A-Za-z0-9_-]{43})$/i;

export function parseMcpKey(authorization: string | null | undefined) {
  const key = authorization?.match(bearerKey)?.[1];
  return key?.startsWith(MCP_KEY_PREFIX) ? key : undefined;
}
