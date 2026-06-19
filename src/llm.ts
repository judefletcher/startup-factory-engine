import OpenAI from "openai";
import { config, requireOpenAI } from "./config.ts";
import type {
  Classification,
  ClassificationLabel,
  FactorScores,
  Signal,
} from "./types.ts";
import type { MarketEvidence } from "./db.ts";

let client: OpenAI | null = null;
function openai(): OpenAI {
  if (!client) client = new OpenAI({ apiKey: requireOpenAI() });
  return client;
}

// Generic: force a strict JSON-schema-shaped response and parse it.
// Uses OpenAI Structured Outputs (response_format: json_schema, strict: true), which
// guarantees the message content is valid JSON matching the schema.
async function parseJSON<T>(
  schemaName: string,
  system: string,
  user: string,
  schema: Record<string, unknown>,
): Promise<T> {
  const res = await openai().chat.completions.create({
    model: config.llmModel,
    max_completion_tokens: 8000,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: schemaName, schema, strict: true },
    },
  });
  const msg = res.choices[0]?.message;
  if (msg?.refusal) {
    throw new Error(`Model refused: ${msg.refusal}`);
  }
  if (!msg?.content) {
    throw new Error("No content in OpenAI response");
  }
  return JSON.parse(msg.content) as T;
}

const LABELS: ClassificationLabel[] = [
  "complaint",
  "feature_request",
  "pricing_objection",
  "onboarding_friction",
  "praise",
  "noise",
];

const CLASSIFY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          index: { type: "integer" },
          label: { type: "string", enum: LABELS },
          confidence: { type: "number" },
          summary: { type: "string" },
          competitor: { type: ["string", "null"] },
          severity: { type: "string", enum: ["low", "medium", "high"] },
        },
        required: ["index", "label", "confidence", "summary", "competitor", "severity"],
      },
    },
  },
  required: ["items"],
};

interface ClassifyItem {
  index: number;
  label: ClassificationLabel;
  confidence: number;
  summary: string;
  competitor: string | null;
  severity: "low" | "medium" | "high";
}

// Classify a batch of signals in one call (cheaper than one-per-call).
export async function classifyBatch(signals: Signal[]): Promise<Classification[]> {
  const system =
    "You analyze user comments about B2B software to find market opportunities. " +
    "For each numbered item, classify it as one of: complaint, feature_request, " +
    "pricing_objection, onboarding_friction, praise, noise. Extract a one-line summary " +
    "of the pain in the author's terms, the competitor/tool named (or null), and a " +
    "severity. Be strict: marketing copy, off-topic chatter, and vague positivity are 'noise'.";

  const user =
    "Items:\n" +
    signals
      .map(
        (s, i) =>
          `[${i}] (market: ${s.market_tag}) ${s.text.replace(/\s+/g, " ").slice(0, 700)}`,
      )
      .join("\n");

  const out = await parseJSON<{ items: ClassifyItem[] }>(
    "classification",
    system,
    user,
    CLASSIFY_SCHEMA,
  );

  return out.items.map((it) => {
    const signal = signals[it.index];
    return {
      signal_id: signal ? signal.id : -1,
      label: it.label,
      confidence: it.confidence,
      extracted: {
        summary: it.summary,
        competitor: it.competitor,
        severity: it.severity,
      },
    } satisfies Classification;
  }).filter((c) => c.signal_id !== -1);
}

const OPPORTUNITY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    summary: { type: "string" },
    wedge: { type: "string" },
    killer_question_answer: { type: "string" },
    factor_scores: {
      type: "object",
      additionalProperties: false,
      properties: {
        distribution_accessibility: { type: "number" },
        existing_spend: { type: "number" },
        complaint_volume: { type: "number" },
        market_growth: { type: "number" },
        competition_weakness: { type: "number" },
        build_complexity_inverse: { type: "number" },
      },
      required: [
        "distribution_accessibility",
        "existing_spend",
        "complaint_volume",
        "market_growth",
        "competition_weakness",
        "build_complexity_inverse",
      ],
    },
  },
  required: ["summary", "wedge", "killer_question_answer", "factor_scores"],
};

export interface SynthResult {
  summary: string;
  wedge: string;
  killer_question_answer: string;
  factor_scores: FactorScores;
}

// Turn a market's classified evidence into a scored, measurable opportunity.
export async function synthesizeOpportunity(
  ev: MarketEvidence,
  marketLabel: string,
): Promise<SynthResult> {
  const system =
    "You are an opportunity analyst for a vertical-SaaS factory. Given evidence of " +
    "complaints about existing software in a market, produce ONE measurable opportunity. " +
    "Rules: (1) propose a WEDGE — a single job to do 10x better, not a feature-clone. " +
    "(2) Score each factor 0-10. distribution_accessibility is the most important: how " +
    "cheaply and repeatably can these customers be reached (communities, associations, " +
    "SEO surfaces)? Score statistically from the evidence, not optimistically. " +
    "(3) Answer the killer question: where exactly do these customers gather, and what is " +
    "the cheapest repeatable channel to put an offer in front of them? Be concrete.";

  const user = `Market: ${marketLabel} (${ev.market_tag})
Signals analyzed: ${ev.total}
Complaints: ${ev.complaints} | Pricing objections: ${ev.pricing_objections} | Onboarding friction: ${ev.onboarding_friction} | Feature requests: ${ev.feature_requests} | High-severity: ${ev.highSeverity}

Evidence samples:
${ev.samples.map((s) => `- [${s.label}] ${s.summary || s.text.slice(0, 160)}`).join("\n")}`;

  return parseJSON<SynthResult>("opportunity", system, user, OPPORTUNITY_SCHEMA);
}
