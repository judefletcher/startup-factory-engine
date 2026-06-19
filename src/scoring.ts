import { FACTOR_WEIGHTS, type Factor, type FactorScores } from "./types.ts";

// Weighted total, 0..10. Distribution accessibility carries the most weight
// (see ../../docs/SCORING-MODEL.md).
export function weightedScore(scores: FactorScores): number {
  let total = 0;
  for (const factor of Object.keys(FACTOR_WEIGHTS) as Factor[]) {
    const raw = clamp(scores[factor], 0, 10);
    total += raw * FACTOR_WEIGHTS[factor];
  }
  return Math.round(total * 100) / 100;
}

// Hard filter: a market we cannot cheaply reach is not a real opportunity for us,
// regardless of size (SCORING-MODEL.md "hard filters").
export function passesHardFilters(scores: FactorScores): {
  ok: boolean;
  reason?: string;
} {
  if (scores.distribution_accessibility < 3) {
    return {
      ok: false,
      reason: "distribution_accessibility < 3 — no cheap repeatable channel",
    };
  }
  if (scores.existing_spend < 2) {
    return { ok: false, reason: "existing_spend < 2 — buyers won't pay" };
  }
  return { ok: true };
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}
