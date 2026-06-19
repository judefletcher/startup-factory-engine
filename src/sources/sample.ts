import type { NewSignal } from "../types.ts";

// Realistic sample signals so the full pipeline (classify -> score -> digest) runs
// end-to-end with only OPENAI_API_KEY — before you wire up real sources.
// `npm run seed` loads these. Delete/replace once real ingestion is flowing.

const raw: Array<Omit<NewSignal, "source">> = [
  // roofing
  {
    market_tag: "roofing",
    competitor_tag: "AccuLynx",
    text: "AccuLynx is powerful but it's $300+/user/month and setup took our crew weeks. Half the guys still won't touch it on site because the mobile app is so slow.",
    url: null,
    metadata: { sample: true },
  },
  {
    market_tag: "roofing",
    competitor_tag: "JobNimbus",
    text: "Love JobNimbus for CRM but the estimating side is weak. We still build estimates in Excel and re-key everything. Why is there no decent measurement-to-quote tool that just works on a phone?",
    url: null,
    metadata: { sample: true },
  },
  {
    market_tag: "roofing",
    competitor_tag: null,
    text: "Every roofing software wants to do EVERYTHING. I just want fast, accurate estimates I can text to a homeowner the same day. The all-in-one suites are bloated and overpriced for a 4-person shop.",
    url: null,
    metadata: { sample: true },
  },
  // recruiting
  {
    market_tag: "recruiting",
    competitor_tag: "Bullhorn",
    text: "Bullhorn is the industry standard but onboarding is brutal and support tickets take days. For a boutique agency it's massive overkill and the per-seat pricing kills us.",
    url: null,
    metadata: { sample: true },
  },
  {
    market_tag: "recruiting",
    competitor_tag: null,
    text: "Recruiters at our agency waste hours formatting candidate CVs to our template before sending to clients. None of the ATSs do this well. I'd pay real money for a tool that just reformats and brands CVs in one click.",
    url: null,
    metadata: { sample: true },
  },
  {
    market_tag: "recruiting",
    competitor_tag: "Vincere",
    text: "Vincere looks slick in demos but in practice the reporting is confusing and we couldn't get the integrations with LinkedIn working without paying for a higher tier.",
    url: null,
    metadata: { sample: true },
  },
  // mortgage
  {
    market_tag: "mortgage",
    competitor_tag: "Floify",
    text: "Floify is fine for doc collection but borrowers constantly get confused uploading documents and we end up on the phone walking them through it. Onboarding borrowers is the worst part of my week.",
    url: null,
    metadata: { sample: true },
  },
  {
    market_tag: "mortgage",
    competitor_tag: "Jungo",
    text: "Jungo is basically Salesforce with a mortgage skin — expensive, needs a consultant to configure, and most brokers I know use 10% of it.",
    url: null,
    metadata: { sample: true },
  },
  // dental
  {
    market_tag: "dental",
    competitor_tag: "Dentrix",
    text: "Dentrix is a dinosaur. The UI hasn't changed in 15 years, support is a nightmare, and they nickel-and-dime you for every module. But switching costs are so high nobody leaves.",
    url: null,
    metadata: { sample: true },
  },
  {
    market_tag: "dental",
    competitor_tag: null,
    text: "Our front desk spends all day on the phone confirming appointments. Patient no-shows are killing us. The 'reminder' features built into our PMS are clunky and patients ignore the texts.",
    url: null,
    metadata: { sample: true },
  },
];

export function sampleSignals(): NewSignal[] {
  return raw.map((r) => ({ ...r, source: "sample" as const }));
}
