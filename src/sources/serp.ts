import { config } from "../config.ts";
import type { Market, NewSignal } from "../types.ts";

// SERP / keyword-demand adapter. Stubbed by default — wire up your SERP provider
// (SerpAPI, DataForSEO, etc.) here. Rising search volume = a growth tailwind signal.
// Kept as a clearly-marked placeholder so the pipeline doesn't depend on it for v1.

export async function ingestSerp(_markets: Market[]): Promise<NewSignal[]> {
  if (!config.serpApiKey) {
    console.log("  serp: no key — skipped (adapter is a stub; see src/sources/serp.ts)");
    return [];
  }
  console.log(
    "  serp: SERP_API_KEY set, but the provider adapter is not implemented yet. " +
      "Implement the fetch for your chosen provider in src/sources/serp.ts.",
  );
  return [];
}
