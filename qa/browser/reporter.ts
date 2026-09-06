import type { Reporter, TestCase, TestResult, FullResult, TestError } from "@playwright/test/reporter";
import { mkdirSync, writeFileSync } from "node:fs";

/** Never serialize Playwright errors/call logs: these may include login inputs. */
export default class MetadataReporter implements Reporter {
  private results: Array<{ test: string; status: string; durationMs: number }> = [];
  onTestEnd(test: TestCase, result: TestResult) {
    const row = { test: test.title, status: result.status, durationMs: result.duration };
    this.results.push(row);
    console.log(`${row.status.toUpperCase()} ${row.test}`);
    for (const error of result.errors) {
      if (error.message?.startsWith("Error: BLOCKED:")) console.log(error.message.split("\n")[0]);
    }
  }
  onError(_error: TestError) { console.error("ERROR: browser QA setup or runner failed; no sensitive error payload logged."); }
  onEnd(result: FullResult) {
    mkdirSync(".qa-artifacts", { recursive: true });
    writeFileSync(".qa-artifacts/browser-report.json", JSON.stringify({ status: result.status, results: this.results }, null, 2));
  }
}
