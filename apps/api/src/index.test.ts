import { afterAll, beforeAll, expect, test } from "bun:test";

const port = 31_000 + Math.floor(Math.random() * 1_000);
let server: ReturnType<typeof Bun.spawn>;

beforeAll(() => {
  server = Bun.spawn(["bun", "run", "src/index.ts"], {
    cwd: import.meta.dir.replace(/\/src$/, ""),
    env: {
      ...process.env,
      PORT: String(port),
      CONVEX_URL: "",
      CLERK_SECRET_KEY: "sk_test_placeholder",
    },
    stdout: "ignore",
    stderr: "ignore",
  });
});

afterAll(() => {
  server.kill();
});

test("serves the health check through the deployed /api namespace", async () => {
  let response: Response | undefined;

  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      response = await fetch(`http://127.0.0.1:${port}/api/health`);
      break;
    } catch {
      await Bun.sleep(20);
    }
  }

  expect(response?.status ?? 0).toBe(200);
  expect(await response?.json()).toMatchObject({ status: "ok" });
});
