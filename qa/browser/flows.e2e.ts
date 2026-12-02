import { test, expect, type Page } from "@playwright/test";
import { setupClerkTestingToken } from "@clerk/testing/playwright";
import { ConvexHttpClient } from "convex/browser";
import { api as convexApi } from "../../convex/_generated/api";
import { requireQAConfig } from "./config";
import { checkAnalysis, checkDraft } from "../../apps/api/src/lib/ai/evals/assertions";
import { join } from "node:path";

async function login(page: Page, role: "OWNER" | "OTHER") {
  const config = requireQAConfig();
  await setupClerkTestingToken({ page });
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in to Scaly", exact: true }).first().click();
  await page.getByLabel("Email address", { exact: true }).fill(config[`QA_${role}_EMAIL`]);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Password", { exact: true }).fill(config[`QA_${role}_PASSWORD`]);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  // Use Clerk's supported session API in memory, never saved browser storage.
  const token = await page.evaluate(async () => (window as any).Clerk.session.getToken({ template: "convex" }));
  if (!token) throw new Error("QA login did not yield a Convex session");
  const backend = new ConvexHttpClient(config.QA_CONVEX_URL, { logger: false });
  backend.setAuth(token);
  const response = await page.request.get("/api/users/me", { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok()) throw new Error("QA authenticated API connectivity failed");
  const current = await response.json();
  const identity = await backend.query(convexApi.users.me, {});
  // Refuse writes if the web API and expected QA backend are different deployments.
  if (!identity || current.user?._id !== identity._id) throw new Error("QA backend identity mismatch");
  return { userId: identity._id, user: current.user };
}

test("signed-in customer edits, attachment confirmation, UUID download and account isolation", async ({ page, browser }) => {
  const config = requireQAConfig();
  const owner = await login(page, "OWNER");
  const otherContext = await browser.newContext({ baseURL: config.QA_BASE_URL });
  const otherPage = await otherContext.newPage();
  let customerId: string | undefined;
  let invoiceId: string | undefined;
  let businessId: string | undefined;
  let settingsChanged = false;
  const name = `Scaly QA Customer ${crypto.randomUUID()}`;
  const businessName = `Scaly QA Studio ${crypto.randomUUID()}`;
  const request = async (target: Page, path: string, method = "GET", data?: unknown) => {
    // Clerk tokens are short-lived; refresh after potentially slow model calls.
    const token = await target.evaluate(async () => (window as any).Clerk.session.getToken({ template: "convex" }));
    if (!token) throw new Error("QA session is unavailable");
    return target.request.fetch(path, { method, data, headers: { Authorization: `Bearer ${token}` }, timeout: 20000 });
  };
  async function ownerJSON(path: string, method = "GET", data?: unknown) {
    const response = await request(page, path, method, data);
    if (!response.ok()) throw new Error(`QA API operation failed (${response.status()})`);
    return response.json();
  }
  try {
    const other = await login(otherPage, "OTHER");
    expect(owner.userId !== other.userId).toBe(true);
    businessId = (await ownerJSON("/api/businesses", "POST", { name: businessName })).businessId;
    await ownerJSON("/api/users/me/settings", "PATCH", { onboardingCustomerSkipped: true });
    settingsChanged = true;
    await page.goto("/customers");
    await page.getByRole("button", { name: "Add customer", exact: true }).click();
    const form = page.locator(".modal-card form");
    await form.locator('[name="name"]').fill(name);
    await form.locator('[name="email"]').fill("customer@example.test");
    await form.locator('[name="currency"]').selectOption("INR");
    const created = page.waitForResponse(r => r.url().endsWith("/api/customers") && r.request().method() === "POST");
    await form.getByRole("button", { name: "Save customer" }).click();
    const createResponse = await created;
    expect(createResponse.status()).toBe(201);
    customerId = (await createResponse.json()).customerId;
    await expect(form).not.toBeVisible();
    await page.reload();
    const row = page.getByRole("row").filter({ hasText: name });
    await expect(row).toContainText("customer@example.test");
    await row.getByRole("button", { name: `More actions for ${name}` }).click();
    await page.getByRole("menuitem", { name: "Edit customer" }).click();
    await form.locator('[name="email"]').fill("edited@example.test");
    const updated = page.waitForResponse(r => r.url().endsWith(`/api/customers/${customerId}`) && r.request().method() === "PATCH");
    await form.getByRole("button", { name: "Save customer" }).click();
    expect((await updated).ok()).toBe(true);
    await expect(form).not.toBeVisible();
    await page.reload();
    await expect(row).toContainText("edited@example.test");
    await expect(row).toContainText("INR");

    await page.goto("/dashboard");
    await page.locator('input[type="file"][aria-label="Invoice document"]').first().setInputFiles(join(process.cwd(), ".qa-artifacts/fixtures/rupee.pdf"));
    const analysisResponse = page.waitForResponse(r => r.url().endsWith("/api/ai/chat") && r.request().method() === "POST", { timeout: 90000 });
    await page.locator('textarea[aria-label="Message Scaly"]:visible').last().fill("Analyze this synthetic invoice.");
    await page.getByRole("button", { name: "Send", exact: true }).filter({ visible: true }).last().click();
    const analyzed = await analysisResponse;
    expect(analyzed.ok()).toBe(true);
    const analysis = await analyzed.json();
    expect(checkAnalysis({ text: analysis.message, proposal: analysis.proposal }, "INR")).toBe(true);
    const draftResponse = page.waitForResponse(r => r.url().endsWith("/api/ai/chat") && r.request().method() === "POST", { timeout: 90000 });
    await page.locator('textarea[aria-label="Message Scaly"]:visible').last().fill(`I am the issuer. Draft this invoice with the extracted amount and currency, from ${businessName}, to my existing customer ${name}.`);
    await page.getByRole("button", { name: "Send", exact: true }).filter({ visible: true }).last().click();
    const drafted = await draftResponse;
    expect(drafted.ok()).toBe(true);
    const draft = await drafted.json();
    expect(checkDraft({ text: draft.message, proposal: draft.proposal }, "INR")).toBe(true);
    const confirmResponse = page.waitForResponse(r => r.url().endsWith("/api/ai/invoice/confirm") && r.request().method() === "POST");
    await page.getByRole("button", { name: "Create invoice", exact: true }).click();
    const confirmed = await confirmResponse;
    expect(confirmed.status()).toBe(201);
    invoiceId = (await confirmed.json()).invoice.id;
    await page.goto(`/invoices/${invoiceId}`);
    await page.reload();
    const downloadEvent = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download PDF", exact: true }).click();
    const download = await downloadEvent;
    expect(download.suggestedFilename()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.pdf$/);
    expect(await download.failure()).toBeNull();
    const stream = await download.createReadStream();
    if (!stream) throw new Error("QA download stream is unavailable");
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    expect(Buffer.concat(chunks).subarray(0, 5).toString()).toBe("%PDF-");
    const stored = await ownerJSON(`/api/invoices/${invoiceId}`);
    expect(stored.invoice.currency).toBe("INR");
    expect(stored.invoice.totalCents).toBe(125000);

    for (const path of [`/api/customers/${customerId}`, `/api/invoices/${invoiceId}`, `/api/documents/invoices/${invoiceId}/pdf`]) {
      const denied = await request(otherPage, path);
      expect([400, 403, 404].includes(denied.status())).toBe(true);
    }
    const editDenied = await request(otherPage, `/api/customers/${customerId}`, "PATCH", { name: "Scaly QA unauthorized edit" });
    expect([400, 403, 404].includes(editDenied.status())).toBe(true);
    expect((await ownerJSON(`/api/customers/${customerId}`)).customer.name).toBe(name);
    const pageDenied = otherPage.waitForResponse(r => r.url().endsWith(`/api/invoices/${invoiceId}`) && r.request().method() === "GET");
    await otherPage.goto(`/invoices/${invoiceId}`);
    expect([400, 403, 404].includes((await pageDenied).status())).toBe(true);
    await expect(otherPage.getByText("Invoice not found.", { exact: true })).toBeVisible();
    await expect(otherPage.getByRole("button", { name: "Download PDF", exact: true })).not.toBeVisible();
  } finally {
    // Only resources created by this run. No account deletion or broad resets.
    const errors: string[] = [];
    for (const [path, method, data] of [
      ...(invoiceId ? [[`/api/invoices/${invoiceId}`, "DELETE", undefined]] : []),
      ...(customerId ? [[`/api/customers/${customerId}`, "DELETE", undefined]] : []),
      ...(businessId ? [[`/api/businesses/${businessId}/archive`, "POST", undefined]] : []),
      ...(settingsChanged ? [["/api/users/me/settings", "PATCH", { onboardingCustomerSkipped: owner.user.onboardingCustomerSkipped ?? false }]] : []),
    ] as Array<[string, string, unknown]>) {
      try { await ownerJSON(path, method, data); } catch { errors.push("fixture cleanup failed"); }
    }
    await otherContext.close();
    if (errors.length) throw new Error("QA fixture cleanup incomplete; inspect disposable environment.");
  }
});
