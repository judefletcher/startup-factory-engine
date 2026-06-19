import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type { Market } from "./types.ts";

// Load .env if present (Node >=20.6 has process.loadEnvFile; ignore if missing).
try {
  process.loadEnvFile();
} catch {
  /* no .env file — rely on real env vars */
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");

function env(name: string, fallback = ""): string {
  return process.env[name]?.trim() || fallback;
}

export const config = {
  openaiApiKey: env("OPENAI_API_KEY"),
  llmModel: env("LLM_MODEL", "gpt-4o"),
  dbPath: join(root, env("DB_PATH", "./data/engine.db").replace(/^\.\//, "")),
  reddit: {
    clientId: env("REDDIT_CLIENT_ID"),
    clientSecret: env("REDDIT_CLIENT_SECRET"),
    userAgent: env("REDDIT_USER_AGENT", "startup-factory-engine/0.1"),
  },
  metaAdsToken: env("META_ADS_TOKEN"),
  serpApiKey: env("SERP_API_KEY"),
};

export function loadMarkets(): Market[] {
  const raw = readFileSync(join(root, "config", "markets.json"), "utf8");
  const parsed = JSON.parse(raw) as { markets: Market[] };
  return parsed.markets;
}

export function requireOpenAI(): string {
  if (!config.openaiApiKey) {
    throw new Error(
      "OPENAI_API_KEY is not set. Copy .env.example to .env and fill it in.",
    );
  }
  return config.openaiApiKey;
}
