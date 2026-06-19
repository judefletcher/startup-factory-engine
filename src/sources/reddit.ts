import { config } from "../config.ts";
import type { Market, NewSignal } from "../types.ts";

// Reddit ingestion. Two modes:
//  - OFFICIAL: if REDDIT_CLIENT_ID/SECRET are set, use application-only OAuth (higher limits).
//  - KEYLESS:  otherwise, read Reddit's public .json endpoints (no app required).
// Keyless is fine for low-volume research; register the official API before scaling
// (see ../../STRATEGY.md principle 8). Both modes need a descriptive User-Agent.

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface RedditChild {
  data: {
    title?: string;
    selftext?: string;
    body?: string;
    permalink?: string;
    subreddit?: string;
  };
}

function childrenToSignals(
  children: RedditChild[],
  marketTag: string,
  sub: string,
): NewSignal[] {
  const out: NewSignal[] = [];
  for (const child of children) {
    const d = child.data;
    const text = [d.title, d.selftext, d.body].filter(Boolean).join("\n");
    if (text.trim().length < 20) continue;
    out.push({
      source: "reddit",
      market_tag: marketTag,
      competitor_tag: null,
      text,
      url: d.permalink ? `https://reddit.com${d.permalink}` : null,
      metadata: { subreddit: d.subreddit ?? sub },
    });
  }
  return out;
}

// ---- OFFICIAL (OAuth) ----

let cachedToken: { value: string; expiresAt: number } | null = null;

async function getToken(): Promise<string | null> {
  if (!config.reddit.clientId || !config.reddit.clientSecret) return null;
  if (cachedToken && cachedToken.expiresAt > Date.now()) return cachedToken.value;
  const basic = Buffer.from(
    `${config.reddit.clientId}:${config.reddit.clientSecret}`,
  ).toString("base64");
  const res = await fetch("https://www.reddit.com/api/v1/access_token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": config.reddit.userAgent,
    },
    body: "grant_type=client_credentials",
  });
  if (!res.ok) {
    console.warn(`  reddit: token request failed (${res.status})`);
    return null;
  }
  const json = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!json.access_token) return null;
  cachedToken = {
    value: json.access_token,
    expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 - 60_000,
  };
  return cachedToken.value;
}

async function ingestOfficial(markets: Market[], token: string): Promise<NewSignal[]> {
  const out: NewSignal[] = [];
  for (const market of markets) {
    const query = market.competitors.slice(0, 3).join(" OR ");
    for (const sub of market.subreddits) {
      try {
        const url =
          `https://oauth.reddit.com/r/${encodeURIComponent(sub)}/search?` +
          `q=${encodeURIComponent(query)}&restrict_sr=1&sort=new&limit=25&raw_json=1`;
        const res = await fetch(url, {
          headers: {
            Authorization: `Bearer ${token}`,
            "User-Agent": config.reddit.userAgent,
          },
        });
        if (!res.ok) continue;
        const json = (await res.json()) as { data?: { children?: RedditChild[] } };
        out.push(...childrenToSignals(json.data?.children ?? [], market.tag, sub));
        await sleep(800);
      } catch {
        /* skip this sub */
      }
    }
  }
  return out;
}

// ---- KEYLESS (public .json) ----

async function ingestPublic(markets: Market[]): Promise<NewSignal[]> {
  const out: NewSignal[] = [];
  for (const market of markets) {
    const query = market.competitors.slice(0, 3).join(" OR ");
    for (const sub of market.subreddits) {
      const url =
        `https://www.reddit.com/r/${encodeURIComponent(sub)}/search.json?` +
        `q=${encodeURIComponent(query)}&restrict_sr=1&sort=new&limit=25&raw_json=1`;
      try {
        const res = await fetch(url, {
          headers: { "User-Agent": config.reddit.userAgent, Accept: "application/json" },
        });
        if (res.status === 429) {
          console.warn("  reddit: rate-limited (429) — backing off 10s");
          await sleep(10_000);
          continue;
        }
        if (!res.ok) {
          console.warn(`  reddit: r/${sub} returned ${res.status}`);
          await sleep(2000);
          continue;
        }
        const json = (await res.json()) as { data?: { children?: RedditChild[] } };
        const sigs = childrenToSignals(json.data?.children ?? [], market.tag, sub);
        out.push(...sigs);
        console.log(`  reddit: r/${sub} (${market.tag}) → ${sigs.length} signals`);
      } catch (err) {
        console.warn(`  reddit: r/${sub} failed — ${(err as Error).message}`);
      }
      await sleep(2000); // be polite to the unauthenticated endpoint
    }
  }
  return out;
}

export async function ingestReddit(markets: Market[]): Promise<NewSignal[]> {
  const token = await getToken();
  if (token) {
    console.log("  reddit: using official API (OAuth)");
    return ingestOfficial(markets, token);
  }
  console.log("  reddit: no credentials — using public JSON (keyless mode)");
  return ingestPublic(markets);
}
