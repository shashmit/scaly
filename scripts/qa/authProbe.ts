export type ProbeVerdict = "blocked" | "reachable" | "error";

export async function classifyProbe(operation: () => Promise<unknown>, allowNull = false): Promise<ProbeVerdict> {
  try {
    const result = await operation();
    return allowNull && result === null ? "blocked" : "reachable";
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    // Convex may wrap this exact application auth failure in a server stack.
    return /(?:^|\n)(?:Uncaught Error: |Error: )?Unauthenticated: no valid identity token was provided(?:\n|$)/.test(message)
      ? "blocked" : "error";
  }
}
