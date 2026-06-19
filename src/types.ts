// Shared types. Mirrors the data model in ../../docs/ENGINE-ARCHITECTURE.md.

export type SourceName = "reddit" | "meta_ads" | "serp" | "sample" | "manual";

export interface Market {
  tag: string;
  label: string;
  competitors: string[];
  subreddits: string[];
  keywords: string[];
}

export interface Signal {
  id: number;
  source: SourceName;
  market_tag: string;
  competitor_tag: string | null;
  text: string;
  url: string | null;
  metadata: Record<string, unknown>;
  captured_at: string; // ISO
}

export type NewSignal = Omit<Signal, "id" | "captured_at">;

// What the LLM extracts from each signal.
export type ClassificationLabel =
  | "complaint"
  | "feature_request"
  | "pricing_objection"
  | "onboarding_friction"
  | "praise"
  | "noise";

export interface Classification {
  signal_id: number;
  label: ClassificationLabel;
  confidence: number; // 0..1
  // structured extraction — the pain/feature/price in the author's terms
  extracted: {
    summary: string;
    competitor: string | null;
    severity: "low" | "medium" | "high";
  };
}

export const FACTORS = [
  "distribution_accessibility", // weighted highest — see ../../docs/SCORING-MODEL.md
  "existing_spend",
  "complaint_volume",
  "market_growth",
  "competition_weakness",
  "build_complexity_inverse",
] as const;

export type Factor = (typeof FACTORS)[number];

export const FACTOR_WEIGHTS: Record<Factor, number> = {
  distribution_accessibility: 0.25,
  existing_spend: 0.2,
  complaint_volume: 0.15,
  market_growth: 0.15,
  competition_weakness: 0.15,
  build_complexity_inverse: 0.1,
};

export type FactorScores = Record<Factor, number>; // each 0..10

export interface Opportunity {
  id: number;
  market_tag: string;
  summary: string;
  wedge: string; // the one job to do 10x better
  factor_scores: FactorScores;
  total_score: number; // 0..10
  killer_question_answer: string; // "where do these customers gather + cheapest channel"
  evidence: string[]; // signal urls / quotes
  created_at: string;
}

export type Verdict = "pursue" | "watch" | "pass";
