import { config } from "../config.ts";
import type { Market, NewSignal } from "../types.ts";

// Meta Ad Library API. Long-running ads for a competitor = money flowing in the market.
// These signals mostly inform "existing_spend"; they are not complaints.
// Degrades to [] if META_ADS_TOKEN is unset. See ../../docs/ENGINE-ARCHITECTURE.md.

interface AdRecord {
  ad_creative_bodies?: string[];
  ad_snapshot_url?: string;
  page_name?: string;
}

export async function ingestMetaAds(markets: Market[]): Promise<NewSignal[]> {
  if (!config.metaAdsToken) {
    console.log("  meta_ads: no token — skipped");
    return [];
  }

  const out: NewSignal[] = [];
  for (const market of markets) {
    for (const competitor of market.competitors.slice(0, 3)) {
      try {
        const params = new URLSearchParams({
          access_token: config.metaAdsToken,
          search_terms: competitor,
          ad_reached_countries: '["US","GB"]',
          ad_active_status: "ACTIVE",
          fields: "ad_creative_bodies,ad_snapshot_url,page_name",
          limit: "15",
        });
        const res = await fetch(
          `https://graph.facebook.com/v21.0/ads_archive?${params.toString()}`,
        );
        if (!res.ok) {
          console.warn(`  meta_ads: ${competitor} failed (${res.status})`);
          continue;
        }
        const json = (await res.json()) as { data?: AdRecord[] };
        for (const ad of json.data ?? []) {
          const text = (ad.ad_creative_bodies ?? []).join("\n").trim();
          if (!text) continue;
          out.push({
            source: "meta_ads",
            market_tag: market.tag,
            competitor_tag: competitor,
            text,
            url: ad.ad_snapshot_url ?? null,
            metadata: { page_name: ad.page_name, kind: "active_ad" },
          });
        }
      } catch (err) {
        console.warn(`  meta_ads: ${competitor} failed — ${(err as Error).message}`);
      }
    }
  }
  return out;
}
