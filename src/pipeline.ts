// Reusable pipeline steps. Both the CLI (cli.ts) and the web server (server.ts)
// call these. Each step takes an optional `log` callback so progress can be
// streamed to the UI or printed to the console.

import {
  gatherMarketEvidence,
  getUnclassifiedSignals,
  insertSignals,
  marketsWithClassifiedSignals,
  saveClassification,
  saveOpportunity,
  signalCount,
} from "./db.ts";
import { classifyBatch, synthesizeOpportunity } from "./llm.ts";
import { passesHardFilters, weightedScore } from "./scoring.ts";
import { ingestReddit } from "./sources/reddit.ts";
import { ingestMetaAds } from "./sources/metaAds.ts";
import { ingestSerp } from "./sources/serp.ts";
import { sampleSignals } from "./sources/sample.ts";
import type { Market } from "./types.ts";

export type Logger = (line: string) => void;
const noop: Logger = () => {};

const BATCH = 15;

export function seed(): number {
  return insertSignals(sampleSignals());
}

// Manual import: paste real complaints (from G2/Capterra/Reddit/forums, read in a
// browser) as text. Each blank-line-separated chunk becomes one signal. The most
// reliable way to get high-quality data for gated B2B niches.
export function importSignals(
  marketTag: string,
  text: string,
  competitor: string | null = null,
  log: Logger = noop,
): { chunks: number; inserted: number } {
  const chunks = text
    .split(/\n\s*\n/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 20);
  const rows = chunks.map((c) => ({
    source: "manual" as const,
    market_tag: marketTag,
    competitor_tag: competitor,
    text: c,
    url: null,
    metadata: { manual: true },
  }));
  const inserted = insertSignals(rows);
  log(
    `Imported ${inserted} new signals into "${marketTag}" (${chunks.length} pasted, ${
      chunks.length - inserted
    } duplicates skipped).`,
  );
  return { chunks: chunks.length, inserted };
}

export async function ingest(
  markets: Market[],
  log: Logger = noop,
): Promise<{ fetched: number; inserted: number }> {
  log("Ingesting from compliant sources…");
  const fetched = [
    ...(await ingestReddit(markets).catch((e) => {
      log(`  reddit error: ${(e as Error).message}`);
      return [];
    })),
    ...(await ingestMetaAds(markets).catch(() => [])),
    ...(await ingestSerp(markets).catch(() => [])),
  ];
  const inserted = insertSignals(fetched);
  log(`Ingested ${fetched.length} signals, ${inserted} new (after dedupe).`);
  return { fetched: fetched.length, inserted };
}

export async function classify(log: Logger = noop): Promise<number> {
  let total = 0;
  for (;;) {
    const batch = getUnclassifiedSignals(BATCH);
    if (batch.length === 0) break;
    log(`  classifying ${batch.length}…`);
    const results = await classifyBatch(batch);
    for (const c of results) saveClassification(c);
    total += results.length;
  }
  log(`Classified ${total} signals.`);
  return total;
}

export interface ScoreResult {
  market_tag: string;
  opportunity_id: number;
  score: number;
  filtered: boolean;
  filterReason?: string;
}

export async function score(
  markets: Market[],
  log: Logger = noop,
): Promise<ScoreResult[]> {
  const labelOf = new Map(markets.map((m) => [m.tag, m.label]));
  const tags = marketsWithClassifiedSignals();
  const out: ScoreResult[] = [];
  if (tags.length === 0) {
    log("No classified signals yet — run classify first.");
    return out;
  }
  for (const tag of tags) {
    const ev = gatherMarketEvidence(tag);
    if (ev.complaints + ev.pricing_objections + ev.onboarding_friction === 0) {
      log(`  ${tag}: no actionable complaints — skipped`);
      continue;
    }
    log(`  synthesizing ${tag}…`);
    const synth = await synthesizeOpportunity(ev, labelOf.get(tag) ?? tag);
    const total = weightedScore(synth.factor_scores);
    const filter = passesHardFilters(synth.factor_scores);
    const evidence = ev.samples
      .filter((s) => s.url)
      .slice(0, 5)
      .map((s) => `${s.summary || s.text.slice(0, 100)} — ${s.url}`);
    if (evidence.length === 0) {
      for (const s of ev.samples.slice(0, 5)) {
        evidence.push(`"${(s.summary || s.text).slice(0, 120)}"`);
      }
    }
    const id = saveOpportunity({
      market_tag: tag,
      summary: synth.summary,
      wedge: synth.wedge,
      factor_scores: synth.factor_scores,
      total_score: total,
      killer_question_answer: synth.killer_question_answer,
      evidence,
    });
    log(
      `  ${tag}: score ${total.toFixed(2)} (#${id})${
        filter.ok ? "" : ` [FILTERED: ${filter.reason}]`
      }`,
    );
    out.push({
      market_tag: tag,
      opportunity_id: id,
      score: total,
      filtered: !filter.ok,
      filterReason: filter.reason,
    });
  }
  return out;
}

// Full pipeline: ingest → (seed if no signals) → classify → score.
export async function runFull(
  markets: Market[],
  log: Logger = noop,
): Promise<void> {
  await ingest(markets, log);
  if (signalCount() === 0) {
    log("No signals from sources — seeding samples.");
    const n = seed();
    log(`Seeded ${n} sample signals.`);
  }
  await classify(log);
  await score(markets, log);
  log("Pipeline complete.");
}
