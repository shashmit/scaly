/**
 * Fuzzy name matching for resolving what the model said ("Northwind Traders")
 * to a row the user actually has ("Northwind Traders Pvt Ltd").
 *
 * Deliberately dependency-free and explainable: every match reports a score and
 * a reason, because a wrong match here bills the wrong client. Callers choose a
 * threshold based on how reversible their action is — see MATCH_THRESHOLD.
 */

/** Legal-form noise that should never decide a match. */
const SUFFIXES = new Set([
  "ltd", "limited", "pvt", "private", "inc", "incorporated", "llc", "llp",
  "plc", "co", "company", "corp", "corporation", "gmbh", "bv", "sa", "sas",
  "ag", "oy", "ab", "as", "pte", "pty", "srl", "spa", "kk", "the",
]);

export function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[.,'"`’&/\\()\[\]-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function significantTokens(value: string): string[] {
  return normalizeName(value)
    .split(" ")
    .filter((t) => t.length > 0 && !SUFFIXES.has(t));
}

/** Levenshtein distance, iterative two-row form. */
function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  let curr = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[b.length];
}

export interface MatchResult<T> {
  item: T;
  score: number;
  /** Why it matched — surfaced to the user so a fuzzy pick is never silent. */
  reason: "exact" | "normalized" | "contains" | "tokens" | "typo" | "email";
}

/**
 * Scores one candidate name against a query. 1 = identical.
 *
 * Order matters: an exact match must always beat a token match, or
 * "Acme" would be free to match "Acme Holdings" over the literal "Acme".
 */
export function scoreName(query: string, candidate: string): { score: number; reason: MatchResult<unknown>["reason"] } | null {
  if (!query.trim() || !candidate.trim()) return null;
  if (query === candidate) return { score: 1, reason: "exact" };

  const q = normalizeName(query);
  const c = normalizeName(candidate);
  if (!q || !c) return null;
  if (q === c) return { score: 0.99, reason: "normalized" };

  const qt = significantTokens(query);
  const ct = significantTokens(candidate);
  if (qt.length === 0 || ct.length === 0) return null;

  const qSet = new Set(qt);
  const cSet = new Set(ct);

  // Every signal is scored and the best one wins. Returning on the first hit was
  // wrong: a partial token overlap scored 0.70 and returned, so a genuine typo
  // ("Northwnd Traders") never reached the edit-distance check that would have
  // scored it 0.94.
  const candidates: Array<{ score: number; reason: MatchResult<unknown>["reason"] }> = [];

  // Every significant word of one appears in the other: "Northwind Traders" vs
  // "Northwind Traders Pvt Ltd" (suffixes already dropped).
  if (qt.every((t) => cSet.has(t)) || ct.every((t) => qSet.has(t))) {
    // Slight penalty for extra words, so a tighter candidate still wins.
    const extra = Math.abs(qt.length - ct.length);
    candidates.push({ score: Math.max(0.85, 0.95 - extra * 0.03), reason: "contains" });
  }

  // Dice coefficient over significant tokens.
  const shared = qt.filter((t) => cSet.has(t)).length;
  if (shared > 0) {
    const dice = (2 * shared) / (qt.length + ct.length);
    if (dice >= 0.5) candidates.push({ score: 0.55 + dice * 0.3, reason: "tokens" });
  }

  // Typo tolerance, on the suffix-stripped forms: "Northwnd Traders" vs
  // "Northwind Traders Pvt Ltd" is one dropped letter plus a legal suffix, and
  // including " pvt ltd" in the distance sank a real typo below any threshold.
  const qCanon = qt.join(" ");
  const cCanon = ct.join(" ");
  const longest = Math.max(qCanon.length, cCanon.length);
  if (longest >= 5) {
    const similarity = 1 - editDistance(qCanon, cCanon) / longest;
    if (similarity >= 0.82) {
      candidates.push({ score: similarity * 0.95, reason: "typo" });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0];
  return null;
}

/**
 * Best candidate above `threshold`, or null.
 *
 * Returns null on a tie as well: two candidates scoring the same means the
 * query is genuinely ambiguous, and guessing would be worse than asking.
 */
export function bestMatch<T>(
  query: string,
  candidates: T[],
  keys: (item: T) => { name?: string; email?: string },
  // Typed as number, not inferred from the const: the literal type would reject
  // MATCH_THRESHOLD.commit at every call site.
  threshold: number = MATCH_THRESHOLD.review
): MatchResult<T> | null {
  const scored: MatchResult<T>[] = [];

  for (const item of candidates) {
    const { name, email } = keys(item);
    let best: MatchResult<T> | null = null;

    if (name) {
      const r = scoreName(query, name);
      if (r) best = { item, score: r.score, reason: r.reason };
    }
    // An email in the query is an unambiguous identifier, so it outranks a
    // fuzzy name hit.
    if (email && query.trim().toLowerCase() === email.trim().toLowerCase()) {
      best = { item, score: 1, reason: "email" };
    }
    if (best) scored.push(best);
  }

  if (scored.length === 0) return null;
  scored.sort((a, b) => b.score - a.score);

  const [top, runnerUp] = scored;
  if (top.score < threshold) return null;
  // Ambiguous: two rows fit equally well.
  if (runnerUp && Math.abs(top.score - runnerUp.score) < 0.02 && top.score < 0.99) {
    return null;
  }
  return top;
}

/**
 * Two thresholds, because the two callers differ in reversibility:
 *  - `review`  prefills a form the user then looks at, so a loose match is cheap
 *              to correct.
 *  - `commit`  creates the invoice immediately, where a wrong match means
 *              billing the wrong party. Only near-certain matches qualify.
 */
export const MATCH_THRESHOLD = {
  review: 0.72,
  commit: 0.85,
} as const;
