import { describe, expect, test } from "bun:test";
import viteConfig from "../../vite.config";
import { resolveApiBaseUrl } from "./api";

describe("development API routing", () => {
  test("forwards same-origin API requests to the local API server", () => {
    const config = typeof viteConfig === "function"
      ? viteConfig({ command: "serve", mode: "development" })
      : viteConfig;

    expect(config.server?.proxy?.["/api"]).toEqual({
      target: "http://localhost:3001",
      changeOrigin: true,
    });
  });

  test("uses the same origin in development even when an API URL is configured", () => {
    expect(resolveApiBaseUrl("http://localhost:3001", true)).toBe("");
  });
});
