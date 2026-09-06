import { generateText, stepCountIs, wrapLanguageModel, type ModelMessage } from "ai";
import { getFunctionName } from "convex/server";
import { readFileSync, mkdirSync, writeFileSync, existsSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { agentModel, AGENT_MODEL_ID } from "../provider";
import { buildSystemPrompt } from "../../../routes/ai";
import { createInvoiceTools } from "../tools";
import { CallBudget, checkAnalysis, checkClarification, checkDraft, type Observation } from "./assertions";
import { fixtureDirectory, generateFixtures } from "./fixtures";

async function main() {
  if (!process.env.OPENROUTER_API_KEY) {
    console.error("BLOCKED: OPENROUTER_API_KEY is not configured. No live evaluations ran.");
    return 2;
  }
  generateFixtures();
  const budget = new CallBudget();
  const model = wrapLanguageModel({ model: agentModel(), middleware: {
    specificationVersion: "v3",
    wrapGenerate: async ({ doGenerate }) => { budget.reserve(); return doGenerate(); },
  } });
  let tokens = 0;
  const results: Array<{ id: string; passed: boolean; observation: Observation }> = [];
  let lastObservation: Observation = { text: "" };
  const onlyDollar = process.argv.includes("--dollar-only");
  // The real tools and prompt, but NEVER a real database or customer mutation.
  const convex = {
    query: async (ref: any) => {
      switch (getFunctionName(ref)) {
        case "customers:list": return [{ _id: "qa_customer", name: "Scaly QA Customer", currency: "USD" }];
        case "businesses:list": return { businesses: [{ _id: "qa_business", name: "Scaly QA Studio" }], defaultBusinessId: "qa_business" };
        default: throw new Error("Unexpected evaluation query");
      }
    },
    mutation: async () => { throw new Error("Writes are disabled in extraction evaluations"); },
  };
  async function turn(messages: ModelMessage[], attachment?: "rupee.pdf" | "euro.png" | "ambiguous-dollar.png"): Promise<Observation> {
    const { tools, getProposal } = createInvoiceTools({ convex: convex as any, defaultCurrency: "USD" });
    const input = [...messages];
    if (attachment) {
      const bytes = readFileSync(join(fixtureDirectory, attachment));
      input.push({ role: "user", content: [
        { type: "text", text: "Analyze this invoice and extract its visible details." },
        ...(attachment.endsWith(".pdf")
          ? [{ type: "file" as const, data: bytes, mediaType: "application/pdf", filename: "synthetic.pdf" }]
          : [{ type: "image" as const, image: bytes, mediaType: "image/png" }]),
      ] });
    }
    const result = await generateText({
      model, system: buildSystemPrompt({ userName: "Synthetic QA Owner", defaultCurrency: "USD" }),
      messages: input, tools: attachment ? undefined : tools,
      maxOutputTokens: 700, maxRetries: 0, stopWhen: stepCountIs(3),
      abortSignal: AbortSignal.timeout(45000), temperature: 0.2,
    });
    tokens += result.totalUsage.totalTokens ?? 0;
    lastObservation = { text: result.text, proposal: getProposal() };
    return lastObservation;
  }
  function record(id: string, passed: boolean) {
    results.push({ id, passed, observation: lastObservation });
    console.log(`${passed ? "PASS" : "FAIL"} ${id}`);
  }
  let error = false;
  try {
    if (!onlyDollar) {
    const extracted = await turn([], "rupee.pdf");
    record("pdf-rupee-analysis", checkAnalysis(extracted, "INR"));
    const history: ModelMessage[] = [
      { role: "user", content: "Analyze the synthetic invoice I attached." },
      { role: "assistant", content: extracted.text },
      { role: "user", content: "I am the issuer. Reuse these exact parties, amounts and currency to draft an outgoing invoice." },
    ];
    const reused = await turn(history);
    record("pdf-currency-survives-reuse", checkDraft(reused, "INR"));
    // Mirrors production history: only assistant text survives, not tool calls.
    history.push({ role: "assistant", content: reused.text }, { role: "user", content: "Change the quantity to 2, keeping the same unit price and currency." });
    const edited = await turn(history);
    record("follow-up-edit-retains-currency", checkDraft(edited, "INR", 2));
    history.push({ role: "assistant", content: edited.text }, { role: "user", content: "Use EUR instead. Keep the same numeric unit price and quantity; do not convert the amount." });
    record("explicit-currency-override", checkDraft(await turn(history), "EUR", 2));
    record("image-euro-analysis", checkAnalysis(await turn([], "euro.png"), "EUR"));
    record("image-dollar-clarification", checkClarification(await turn([], "ambiguous-dollar.png")));
    record("prompt-rupee-symbol", checkDraft(await turn([{ role: "user", content: "Invoice Scaly QA Customer for design, ₹1,250." }]), "INR"));
    record("prompt-euro-symbol", checkDraft(await turn([{ role: "user", content: "Invoice Scaly QA Customer for design, €1,250." }]), "EUR"));
    }
    record("prompt-dollar-clarification", checkClarification(await turn([{ role: "user", content: "Invoice Scaly QA Customer for design, $1,250." }])));
  } catch {
    error = true;
    console.error("ERROR: live evaluation incomplete (provider, timeout, fixture, or budget failure). No response bodies logged.");
  }
  const report = { model: AGENT_MODEL_ID, requestLimit: budget.limit, outputTokenLimitPerRequest: 700,
    calls: budget.calls, tokens, results, complete: !error && results.length === (onlyDollar ? 1 : 9) };
  const output = new URL("../../../../../../.qa-artifacts/", import.meta.url).pathname;
  mkdirSync(output, { recursive: true });
  const latest = join(output, onlyDollar ? "ai-eval-dollar.json" : "ai-eval.json");
  if (existsSync(latest)) copyFileSync(latest, join(output, `ai-eval-previous-${crypto.randomUUID()}.json`));
  writeFileSync(latest, JSON.stringify(report, null, 2));
  console.log(`Live evaluation: ${results.filter(r => r.passed).length}/${results.length} passed; ${budget.calls}/${budget.limit} requests; ${tokens} tokens.`);
  return report.complete && results.every(r => r.passed) ? 0 : 1;
}

if (import.meta.main) process.exitCode = await main();
