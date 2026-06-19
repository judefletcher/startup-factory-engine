import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { config } from "./config.ts";
import type {
  Classification,
  FactorScores,
  NewSignal,
  Opportunity,
  Signal,
  Verdict,
} from "./types.ts";

mkdirSync(dirname(config.dbPath), { recursive: true });

export const db = new DatabaseSync(config.dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS signals (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    source        TEXT NOT NULL,
    market_tag    TEXT NOT NULL,
    competitor_tag TEXT,
    text          TEXT NOT NULL,
    url           TEXT,
    metadata      TEXT NOT NULL DEFAULT '{}',
    dedupe_key    TEXT UNIQUE,
    captured_at   TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS classifications (
    signal_id   INTEGER PRIMARY KEY REFERENCES signals(id),
    label       TEXT NOT NULL,
    confidence  REAL NOT NULL,
    extracted   TEXT NOT NULL DEFAULT '{}'
  );

  CREATE TABLE IF NOT EXISTS opportunities (
    id                    INTEGER PRIMARY KEY AUTOINCREMENT,
    market_tag            TEXT NOT NULL,
    summary               TEXT NOT NULL,
    wedge                 TEXT NOT NULL,
    factor_scores         TEXT NOT NULL,
    total_score           REAL NOT NULL,
    killer_question_answer TEXT NOT NULL,
    evidence              TEXT NOT NULL DEFAULT '[]',
    created_at            TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS verdicts (
    opportunity_id INTEGER PRIMARY KEY REFERENCES opportunities(id),
    decision       TEXT NOT NULL,
    note           TEXT,
    decided_at     TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_signals_market ON signals(market_tag);
`);

// ---- signals ----

const insertSignalStmt = db.prepare(`
  INSERT OR IGNORE INTO signals (source, market_tag, competitor_tag, text, url, metadata, dedupe_key)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`);

export function insertSignals(rows: NewSignal[]): number {
  let inserted = 0;
  for (const r of rows) {
    const dedupeKey = `${r.source}:${r.url ?? r.text.slice(0, 120)}`;
    const res = insertSignalStmt.run(
      r.source,
      r.market_tag,
      r.competitor_tag,
      r.text,
      r.url,
      JSON.stringify(r.metadata ?? {}),
      dedupeKey,
    );
    inserted += Number(res.changes);
  }
  return inserted;
}

function rowToSignal(row: Record<string, unknown>): Signal {
  return {
    id: Number(row.id),
    source: row.source as Signal["source"],
    market_tag: String(row.market_tag),
    competitor_tag: (row.competitor_tag as string | null) ?? null,
    text: String(row.text),
    url: (row.url as string | null) ?? null,
    metadata: JSON.parse(String(row.metadata ?? "{}")),
    captured_at: String(row.captured_at),
  };
}

export function getUnclassifiedSignals(limit = 200): Signal[] {
  const rows = db
    .prepare(
      `SELECT s.* FROM signals s
       LEFT JOIN classifications c ON c.signal_id = s.id
       WHERE c.signal_id IS NULL
       ORDER BY s.id LIMIT ?`,
    )
    .all(limit) as Record<string, unknown>[];
  return rows.map(rowToSignal);
}

// ---- classifications ----

const insertClassStmt = db.prepare(`
  INSERT OR REPLACE INTO classifications (signal_id, label, confidence, extracted)
  VALUES (?, ?, ?, ?)
`);

export function saveClassification(c: Classification): void {
  insertClassStmt.run(
    c.signal_id,
    c.label,
    c.confidence,
    JSON.stringify(c.extracted),
  );
}

export interface MarketEvidence {
  market_tag: string;
  total: number;
  complaints: number;
  pricing_objections: number;
  onboarding_friction: number;
  feature_requests: number;
  highSeverity: number;
  samples: { text: string; url: string | null; label: string; summary: string }[];
}

export function gatherMarketEvidence(marketTag: string): MarketEvidence {
  const rows = db
    .prepare(
      `SELECT s.text, s.url, c.label, c.extracted
       FROM signals s JOIN classifications c ON c.signal_id = s.id
       WHERE s.market_tag = ?`,
    )
    .all(marketTag) as Record<string, unknown>[];

  const ev: MarketEvidence = {
    market_tag: marketTag,
    total: rows.length,
    complaints: 0,
    pricing_objections: 0,
    onboarding_friction: 0,
    feature_requests: 0,
    highSeverity: 0,
    samples: [],
  };

  for (const r of rows) {
    const label = String(r.label);
    const extracted = JSON.parse(String(r.extracted ?? "{}")) as {
      summary?: string;
      severity?: string;
    };
    if (label === "complaint") ev.complaints++;
    if (label === "pricing_objection") ev.pricing_objections++;
    if (label === "onboarding_friction") ev.onboarding_friction++;
    if (label === "feature_request") ev.feature_requests++;
    if (extracted.severity === "high") ev.highSeverity++;
    if (label !== "noise" && label !== "praise" && ev.samples.length < 25) {
      ev.samples.push({
        text: String(r.text),
        url: (r.url as string | null) ?? null,
        label,
        summary: extracted.summary ?? "",
      });
    }
  }
  return ev;
}

export function marketsWithClassifiedSignals(): string[] {
  const rows = db
    .prepare(
      `SELECT DISTINCT s.market_tag FROM signals s
       JOIN classifications c ON c.signal_id = s.id`,
    )
    .all() as Record<string, unknown>[];
  return rows.map((r) => String(r.market_tag));
}

// ---- opportunities ----

const insertOppStmt = db.prepare(`
  INSERT INTO opportunities
    (market_tag, summary, wedge, factor_scores, total_score, killer_question_answer, evidence)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`);

export function saveOpportunity(
  o: Omit<Opportunity, "id" | "created_at">,
): number {
  const res = insertOppStmt.run(
    o.market_tag,
    o.summary,
    o.wedge,
    JSON.stringify(o.factor_scores),
    o.total_score,
    o.killer_question_answer,
    JSON.stringify(o.evidence),
  );
  return Number(res.lastInsertRowid);
}

export function topOpportunities(limit = 10): Opportunity[] {
  const rows = db
    .prepare(
      `SELECT * FROM opportunities ORDER BY total_score DESC, created_at DESC LIMIT ?`,
    )
    .all(limit) as Record<string, unknown>[];
  return rows.map((row) => ({
    id: Number(row.id),
    market_tag: String(row.market_tag),
    summary: String(row.summary),
    wedge: String(row.wedge),
    factor_scores: JSON.parse(String(row.factor_scores)) as FactorScores,
    total_score: Number(row.total_score),
    killer_question_answer: String(row.killer_question_answer),
    evidence: JSON.parse(String(row.evidence ?? "[]")) as string[],
    created_at: String(row.created_at),
  }));
}

export function saveVerdict(
  opportunityId: number,
  decision: Verdict,
  note: string,
): void {
  db.prepare(
    `INSERT OR REPLACE INTO verdicts (opportunity_id, decision, note) VALUES (?, ?, ?)`,
  ).run(opportunityId, decision, note);
}

// ---- dashboard helpers ----

export interface Stats {
  totalSignals: number;
  classified: number;
  unclassified: number;
  opportunityCount: number;
  labelCounts: Record<string, number>;
  bySource: Record<string, number>;
}

function countQuery(sql: string): number {
  const row = db.prepare(sql).get() as { n: number } | undefined;
  return row ? Number(row.n) : 0;
}

export function getStats(): Stats {
  const totalSignals = countQuery("SELECT COUNT(*) AS n FROM signals");
  const classified = countQuery("SELECT COUNT(*) AS n FROM classifications");
  const opportunityCount = countQuery("SELECT COUNT(*) AS n FROM opportunities");

  const labelCounts: Record<string, number> = {};
  for (const r of db
    .prepare("SELECT label, COUNT(*) AS n FROM classifications GROUP BY label")
    .all() as Record<string, unknown>[]) {
    labelCounts[String(r.label)] = Number(r.n);
  }

  const bySource: Record<string, number> = {};
  for (const r of db
    .prepare("SELECT source, COUNT(*) AS n FROM signals GROUP BY source")
    .all() as Record<string, unknown>[]) {
    bySource[String(r.source)] = Number(r.n);
  }

  return {
    totalSignals,
    classified,
    unclassified: totalSignals - classified,
    opportunityCount,
    labelCounts,
    bySource,
  };
}

export interface VerdictRow {
  decision: string;
  note: string | null;
  decided_at: string;
}

export function getVerdictsMap(): Record<number, VerdictRow> {
  const rows = db.prepare("SELECT * FROM verdicts").all() as Record<
    string,
    unknown
  >[];
  const map: Record<number, VerdictRow> = {};
  for (const r of rows) {
    map[Number(r.opportunity_id)] = {
      decision: String(r.decision),
      note: (r.note as string | null) ?? null,
      decided_at: String(r.decided_at),
    };
  }
  return map;
}

export function signalCount(): number {
  return countQuery("SELECT COUNT(*) AS n FROM signals");
}

// Wipe all data (signals, classifications, opportunities, verdicts) — keeps schema.
export function resetData(): void {
  db.exec(
    "DELETE FROM verdicts; DELETE FROM opportunities; DELETE FROM classifications; DELETE FROM signals;",
  );
}
