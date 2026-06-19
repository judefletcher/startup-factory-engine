import { readFileSync } from "node:fs";
import { loadMarkets } from "./config.ts";
import { resetData, saveVerdict, topOpportunities } from "./db.ts";
import {
  classify,
  importSignals,
  ingest,
  runFull,
  score,
  seed,
} from "./pipeline.ts";
import { renderDigest, writeDigest } from "./digest.ts";
import type { Verdict } from "./types.ts";

const log = (line: string) => console.log(line);

function cmdDigest(): void {
  const opps = topOpportunities(10);
  if (opps.length === 0) {
    console.log("No opportunities yet. Run: npm run score");
    return;
  }
  const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
  const md = renderDigest(opps, stamp);
  const path = writeDigest(md, stamp);
  console.log("\n" + md + "\n");
  console.log(`Digest written to ${path}`);
}

function cmdVerdict(args: string[]): void {
  const [idRaw, decisionRaw, ...noteParts] = args;
  const id = Number(idRaw);
  const decision = decisionRaw as Verdict;
  if (!id || !["pursue", "watch", "pass"].includes(decision)) {
    console.log('Usage: npm run verdict <opportunityId> <pursue|watch|pass> "optional note"');
    return;
  }
  saveVerdict(id, decision, noteParts.join(" "));
  console.log(`Recorded verdict '${decision}' for opportunity #${id}.`);
}

async function main(): Promise<void> {
  const [cmd, ...rest] = process.argv.slice(2);
  const markets = loadMarkets();

  switch (cmd) {
    case "seed":
      console.log(`Seeded ${seed()} sample signals.`);
      break;
    case "reset":
      resetData();
      console.log("All data cleared (signals, classifications, opportunities, verdicts).");
      break;
    case "import": {
      const [marketTag, path, competitor] = rest;
      if (!marketTag || !path) {
        console.log("Usage: npm run import <marketTag> <file.txt> [competitor]");
        break;
      }
      const text = readFileSync(path, "utf8");
      importSignals(marketTag, text, competitor ?? null, log);
      break;
    }
    case "ingest":
      await ingest(markets, log);
      break;
    case "classify":
      await classify(log);
      break;
    case "score":
      await score(markets, log);
      break;
    case "digest":
      cmdDigest();
      break;
    case "verdict":
      cmdVerdict(rest);
      break;
    case "run":
      await runFull(markets, log);
      cmdDigest();
      break;
    default:
      console.log(
        "Startup Factory engine v1\n\n" +
          "Commands:\n" +
          "  npm run seed      load sample signals (no API keys needed beyond OpenAI)\n" +
          "  npm run ingest    pull from Reddit / Meta Ad Library / SERP (if configured)\n" +
          "  npm run classify  LLM complaint/feature/pricing extraction\n" +
          "  npm run score     synthesize + score opportunities per market\n" +
          "  npm run digest    print + write the top-10 ranked digest\n" +
          "  npm run run       ingest(or seed) -> classify -> score -> digest\n" +
          '  npm run verdict <id> <pursue|watch|pass> "note"\n' +
          "  npm run ui        launch the local dashboard\n",
      );
  }
}

main().catch((err) => {
  console.error("Error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
