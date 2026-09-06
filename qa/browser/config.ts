export function requireQAConfig(env: NodeJS.ProcessEnv = process.env) {
  const keys = ["QA_BASE_URL", "QA_CONVEX_URL", "QA_CLERK_PUBLISHABLE_KEY", "QA_CLERK_SECRET_KEY",
    "QA_OWNER_EMAIL", "QA_OWNER_PASSWORD", "QA_OTHER_EMAIL", "QA_OTHER_PASSWORD"] as const;
  const missing = keys.filter(key => !env[key]);
  if (env.QA_ISOLATED !== "1" || missing.length) {
    throw new Error(`BLOCKED: isolated QA configuration required. Missing: ${[...(env.QA_ISOLATED !== "1" ? ["QA_ISOLATED=1"] : []), ...missing].join(", ")}`);
  }
  if (!env.QA_CLERK_PUBLISHABLE_KEY!.startsWith("pk_test_") || !env.QA_CLERK_SECRET_KEY!.startsWith("sk_test_")) {
    throw new Error("BLOCKED: QA must use Clerk development keys.");
  }
  if (env.QA_OWNER_EMAIL === env.QA_OTHER_EMAIL ||
    ![env.QA_OWNER_EMAIL, env.QA_OTHER_EMAIL].every(email => email!.includes("+clerk_test@"))) {
    throw new Error("BLOCKED: use two distinct disposable +clerk_test email accounts.");
  }
  for (const key of ["QA_BASE_URL", "QA_CONVEX_URL"] as const) {
    const url = new URL(env[key]!);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error("BLOCKED: invalid QA URL.");
    if (url.hostname === "scaly.site" || url.hostname.endsWith(".scaly.site")) throw new Error("BLOCKED: production site is not a QA target.");
  }
  return Object.fromEntries(keys.map(key => [key, env[key]!])) as Record<typeof keys[number], string>;
}
