import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { dashboardRoutePaths } from "./dashboardNavigation";
import { MCP_DOCUMENT_PATH, WORKSPACE_SECTIONS, isIndexablePath, isPublicContentPath, isWorkspacePath, likelySignedIn } from "./routeShell";
import { publicPages } from "../prerender";

const vercel = JSON.parse(readFileSync(join(import.meta.dir, "../../../../vercel.json"), "utf8"));

describe("workspace routes and the hosting config agree", () => {
  test("every workspace route belongs to a listed section", () => {
    for (const path of dashboardRoutePaths) expect(isWorkspacePath(path)).toBe(true);
    expect(isWorkspacePath("/")).toBe(false);
    expect(isWorkspacePath("/document")).toBe(false);
    expect(isWorkspacePath("/anything-else")).toBe(false);
  });

  test("the host serves the app shell for exactly those sections", () => {
    const shell = vercel.rewrites.find((rule) => rule.destination === "/app.html");
    expect(shell).toBeDefined();
    const listed = /\(([^)]+)\)/.exec(shell.source)[1].split("|").sort();
    expect(listed).toEqual([...WORKSPACE_SECTIONS].sort());
  });

  test("nothing falls back to the landing page, so an unknown URL is a real 404", () => {
    expect(vercel.rewrites.some((rule) => rule.destination === "/index.html")).toBe(false);
    expect(vercel.rewrites.some((rule) => rule.source === "/(.*)")).toBe(false);
  });

  test("workspace URLs stay out of search results", () => {
    const rule = vercel.headers.find((entry) => entry.headers.some((h) => h.key === "X-Robots-Tag" && h.value.includes("nofollow")));
    for (const section of WORKSPACE_SECTIONS) expect(rule.source).toContain(section);
  });
});

describe("likelySignedIn", () => {
  test("no session cookie, or a zero one, means show the landing page now", () => {
    expect(likelySignedIn("")).toBe(false);
    expect(likelySignedIn("theme=dark; __client_uat=0")).toBe(false);
  });

  test("a session timestamp means wait for the auth library", () => {
    expect(likelySignedIn("__client_uat=1764633600")).toBe(true);
    expect(likelySignedIn("a=b; __client_uat_AbCd1234=1764633600; c=d")).toBe(true);
  });
});

describe("public content", () => {
  test("the blog is public, indexable and not part of the workspace", () => {
    for (const path of ["/blog", "/blog/net-30-payment-terms"]) {
      expect(isPublicContentPath(path)).toBe(true);
      expect(isIndexablePath(path)).toBe(true);
      expect(isWorkspacePath(path)).toBe(false);
    }
    expect(isPublicContentPath("/blogging")).toBe(false);
    expect(isIndexablePath("/dashboard")).toBe(false);
  });

  test("the host serves the prerendered blog files", () => {
    const destinations = Object.fromEntries(vercel.rewrites.map((rule) => [rule.source, rule.destination]));
    expect(destinations["/blog"]).toBe("/blog.html");
    expect(destinations["/blog/:slug"]).toBe("/blog/:slug.html");
  });

  test("the public MCP guide is prerendered at its indexed URL", () => {
    const page = publicPages().find(({ meta }) => meta.path === MCP_DOCUMENT_PATH);
    expect(page?.html).toContain("bearer_token_env_var");
    expect(page?.html).toContain("get_dashboard_summary");
    expect(isIndexablePath(MCP_DOCUMENT_PATH)).toBe(true);
    expect(isWorkspacePath(MCP_DOCUMENT_PATH)).toBe(false);
    expect(vercel.rewrites).toContainEqual({ source: MCP_DOCUMENT_PATH, destination: `/${page?.file}` });
  });
});
