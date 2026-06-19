import express, { type Response } from "express";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { loadMarkets } from "./config.ts";
import {
  getStats,
  getVerdictsMap,
  saveVerdict,
  topOpportunities,
} from "./db.ts";
import {
  classify,
  importSignals,
  ingest,
  runFull,
  score,
  seed,
  type Logger,
} from "./pipeline.ts";
import { renderDigest, writeDigest } from "./digest.ts";
import type { Verdict } from "./types.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = join(__dirname, "..", "public");
const PORT = Number(process.env.PORT ?? 3000);

const app = express();
app.use(express.json());
app.use(express.static(publicDir));

// ---- live run state + SSE ----
let running = false;
let currentStep = "idle";
const logBuffer: { line: string; ts: string }[] = [];
const clients = new Set<Response>();

function broadcast(event: string, data: unknown): void {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const c of clients) c.write(payload);
}

const pushLog: Logger = (line) => {
  const entry = { line, ts: new Date().toISOString() };
  logBuffer.push(entry);
  if (logBuffer.length > 500) logBuffer.shift();
  broadcast("log", entry);
};

async function runJob(
  name: string,
  fn: (log: Logger) => Promise<void> | void,
): Promise<boolean> {
  if (running) return false;
  running = true;
  currentStep = name;
  broadcast("status", { running, step: name });
  pushLog(`▶ ${name} started`);
  try {
    await fn(pushLog);
    pushLog(`✓ ${name} complete`);
  } catch (err) {
    pushLog(`✗ ${name} error: ${err instanceof Error ? err.message : err}`);
  } finally {
    running = false;
    currentStep = "idle";
    broadcast("status", { running, step: "idle" });
    broadcast("refresh", {});
  }
  return true;
}

// ---- API ----

app.get("/api/state", (_req, res) => {
  const verdicts = getVerdictsMap();
  const opportunities = topOpportunities(50).map((o) => ({
    ...o,
    verdict: verdicts[o.id] ?? null,
  }));
  res.json({
    running,
    step: currentStep,
    markets: loadMarkets(),
    stats: getStats(),
    opportunities,
  });
});

function trigger(
  res: Response,
  name: string,
  fn: (log: Logger) => Promise<void> | void,
): void {
  // Callers already guard on `running`. Fire-and-forget; progress streams over SSE.
  void runJob(name, fn);
  res.status(202).json({ started: true });
}

app.post("/api/run", (_req, res) => {
  if (running) return res.status(409).json({ error: "A job is already running" });
  trigger(res, "Full pipeline", (log) => runFull(loadMarkets(), log));
});
app.post("/api/seed", (_req, res) => {
  if (running) return res.status(409).json({ error: "busy" });
  trigger(res, "Seed samples", (log) => {
    const n = seed();
    log(`Seeded ${n} sample signals.`);
  });
});
app.post("/api/ingest", (_req, res) => {
  if (running) return res.status(409).json({ error: "busy" });
  trigger(res, "Ingest", (log) => ingest(loadMarkets(), log).then(() => {}));
});
app.post("/api/classify", (_req, res) => {
  if (running) return res.status(409).json({ error: "busy" });
  trigger(res, "Classify", (log) => classify(log).then(() => {}));
});
app.post("/api/score", (_req, res) => {
  if (running) return res.status(409).json({ error: "busy" });
  trigger(res, "Score", (log) => score(loadMarkets(), log).then(() => {}));
});

app.post("/api/import", (req, res) => {
  const { market, text, competitor } = req.body as {
    market?: string;
    text?: string;
    competitor?: string;
  };
  if (!market || !text || text.trim().length < 20) {
    return res.status(400).json({ error: "market + text (min 20 chars) required" });
  }
  const result = importSignals(market, text, competitor || null, pushLog);
  broadcast("refresh", {});
  res.json({ ok: true, ...result });
});

app.post("/api/verdict", (req, res) => {
  const { id, decision, note } = req.body as {
    id?: number;
    decision?: Verdict;
    note?: string;
  };
  if (!id || !decision || !["pursue", "watch", "pass"].includes(decision)) {
    return res.status(400).json({ error: "id + decision (pursue|watch|pass) required" });
  }
  saveVerdict(id, decision, note ?? "");
  res.json({ ok: true });
});

app.post("/api/digest", (_req, res) => {
  const opps = topOpportunities(10);
  if (opps.length === 0) return res.status(400).json({ error: "no opportunities yet" });
  const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
  const path = writeDigest(renderDigest(opps, stamp), stamp);
  res.json({ ok: true, path });
});

// SSE stream for live monitoring.
app.get("/api/events", (req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.write(`event: status\ndata: ${JSON.stringify({ running, step: currentStep })}\n\n`);
  for (const entry of logBuffer.slice(-100)) {
    res.write(`event: log\ndata: ${JSON.stringify(entry)}\n\n`);
  }
  clients.add(res);
  const keepAlive = setInterval(() => res.write(": ping\n\n"), 25_000);
  req.on("close", () => {
    clearInterval(keepAlive);
    clients.delete(res);
  });
});

app.listen(PORT, () => {
  console.log(`\n  Startup Factory dashboard → http://localhost:${PORT}\n`);
});
