const $ = (id) => document.getElementById(id);
const FACTOR_LABELS = {
  distribution_accessibility: "Distribution ⭐",
  existing_spend: "Existing spend",
  complaint_volume: "Complaint volume",
  market_growth: "Market growth",
  competition_weakness: "Competition weakness",
  build_complexity_inverse: "Build simplicity",
};

let isRunning = false;
let markets = [];

// ---------- data ----------
async function loadState() {
  const res = await fetch("/api/state");
  const state = await res.json();
  markets = state.markets || [];
  setStatus(state.running, state.step);
  renderStats(state.stats);
  renderMarkets(state.markets, state.stats);
  renderOpps(state.opportunities);
}

function renderStats(s) {
  const labels = Object.entries(s.labelCounts || {})
    .map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`)
    .join(" · ");
  $("stats").innerHTML = `
    <div class="stat"><div class="num">${s.totalSignals}</div><div class="label">Signals</div>
      <div class="sub">${Object.entries(s.bySource || {}).map(([k, v]) => `${k} ${v}`).join(" · ") || "—"}</div></div>
    <div class="stat"><div class="num">${s.classified}</div><div class="label">Classified</div>
      <div class="sub">${s.unclassified} pending</div></div>
    <div class="stat"><div class="num">${s.opportunityCount}</div><div class="label">Opportunities</div>
      <div class="sub">ranked below</div></div>
    <div class="stat"><div class="num">${(s.labelCounts?.complaint || 0) + (s.labelCounts?.pricing_objection || 0) + (s.labelCounts?.onboarding_friction || 0)}</div>
      <div class="label">Actionable pains</div><div class="sub">${labels || "—"}</div></div>`;
}

function renderMarkets(markets, stats) {
  $("markets").innerHTML = markets
    .map(
      (m) =>
        `<span class="chip">${m.label} <small>· ${stats.bySource ? "" : ""}${m.competitors.length} competitors</small></span>`,
    )
    .join("");
}

function scoreClass(v) {
  return v >= 7 ? "score-high" : v >= 5 ? "score-mid" : "score-low";
}

function renderOpps(opps) {
  if (!opps || opps.length === 0) {
    $("opportunities").innerHTML =
      `<div class="empty">No opportunities yet. Click <b>Run full pipeline</b> to ingest (or seed) → classify → score.</div>`;
    return;
  }
  $("opportunities").innerHTML = opps
    .map((o, i) => {
      const factors = Object.entries(o.factor_scores)
        .map(
          ([k, v]) => `
        <div class="factor ${k === "distribution_accessibility" ? "star" : ""}">
          <div class="factor-row"><span>${FACTOR_LABELS[k] || k}</span><span>${Number(v).toFixed(1)}</span></div>
          <div class="bar"><i style="width:${Number(v) * 10}%"></i></div>
        </div>`,
        )
        .join("");
      const evidence = (o.evidence || [])
        .slice(0, 4)
        .map((e) => `<li>${escapeHtml(e)}</li>`)
        .join("");
      const v = o.verdict?.decision;
      const vbtns = ["pursue", "watch", "pass"]
        .map(
          (d) =>
            `<button class="vbtn ${d} ${v === d ? "active" : ""}" data-id="${o.id}" data-decision="${d}">${d}</button>`,
        )
        .join("");
      return `
      <article class="opp">
        <div class="opp-head">
          <span class="rank">${i + 1}</span>
          <span class="market">${o.market_tag}</span>
          ${o.filtered ? '<span class="filtered-tag">filtered</span>' : ""}
          <span class="score-badge ${scoreClass(o.total_score)}">${o.total_score.toFixed(2)}</span>
        </div>
        <div class="wedge">${escapeHtml(o.wedge)}</div>
        <p class="summary">${escapeHtml(o.summary)}</p>
        <div class="kq"><b>Where they gather / cheapest channel:</b> ${escapeHtml(o.killer_question_answer)}</div>
        <div class="factors">${factors}</div>
        ${evidence ? `<ul class="evidence">${evidence}</ul>` : ""}
        <div class="verdicts">${vbtns}${o.verdict?.note ? `<span class="verdict-note">“${escapeHtml(o.verdict.note)}”</span>` : ""}</div>
      </article>`;
    })
    .join("");

  document.querySelectorAll(".vbtn").forEach((b) =>
    b.addEventListener("click", async () => {
      const note = prompt(`Note for '${b.dataset.decision}' (optional):`, "") ?? "";
      await fetch("/api/verdict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: Number(b.dataset.id),
          decision: b.dataset.decision,
          note,
        }),
      });
      loadState();
    }),
  );
}

// ---------- status + controls ----------
function setStatus(running, step) {
  isRunning = running;
  $("status-dot").className = `dot ${running ? "running" : "idle"}`;
  $("status-text").textContent = running ? step : "idle";
  document
    .querySelectorAll(".controls .btn")
    .forEach((b) => (b.disabled = running));
}

async function post(path, label) {
  const res = await fetch(path, { method: "POST" });
  if (res.status === 409) return toast("A job is already running", true);
  toast(`${label} started`);
}

function toast(msg, isErr) {
  const t = $("toast");
  t.textContent = msg;
  t.style.color = isErr ? "var(--red)" : "var(--green)";
  setTimeout(() => (t.textContent = ""), 3500);
}

$("btn-run").onclick = () => post("/api/run", "Pipeline");
$("btn-ingest").onclick = () => post("/api/ingest", "Ingest");
$("btn-classify").onclick = () => post("/api/classify", "Classify");
$("btn-score").onclick = () => post("/api/score", "Score");
$("btn-seed").onclick = () => post("/api/seed", "Seed");
$("btn-digest").onclick = async () => {
  const res = await fetch("/api/digest", { method: "POST" });
  const j = await res.json();
  toast(res.ok ? "Digest written" : j.error || "no opportunities", !res.ok);
};
$("btn-clear").onclick = () => ($("monitor").innerHTML = "");

// ---------- import modal ----------
function openModal() {
  const sel = $("import-market");
  sel.innerHTML = markets
    .map((m) => `<option value="${m.tag}">${m.label}</option>`)
    .join("");
  $("import-text").value = "";
  $("import-competitor").value = "";
  $("import-count").textContent = "";
  $("modal").classList.remove("hidden");
  $("import-text").focus();
}
function closeModal() {
  $("modal").classList.add("hidden");
}
$("btn-import").onclick = openModal;
$("modal-close").onclick = closeModal;
$("modal").addEventListener("click", (e) => {
  if (e.target === $("modal")) closeModal();
});
$("import-text").addEventListener("input", () => {
  const blocks = $("import-text")
    .value.split(/\n\s*\n/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 20).length;
  $("import-count").textContent = blocks
    ? `${blocks} complaint${blocks === 1 ? "" : "s"} detected`
    : "";
});
$("import-submit").onclick = async () => {
  const market = $("import-market").value;
  const text = $("import-text").value;
  const competitor = $("import-competitor").value.trim();
  if (text.trim().length < 20) return toast("Paste some complaints first", true);
  const res = await fetch("/api/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ market, text, competitor }),
  });
  const j = await res.json();
  if (!res.ok) return toast(j.error || "import failed", true);
  closeModal();
  toast(`Imported ${j.inserted} signals — now click Classify, then Score`);
  loadState();
};

// ---------- live monitor (SSE) ----------
function addLog(entry) {
  const m = $("monitor");
  const div = document.createElement("div");
  let cls = "logline";
  if (/error|✗/.test(entry.line)) cls += " err";
  else if (/complete|✓|done/.test(entry.line)) cls += " ok";
  div.className = cls;
  const ts = new Date(entry.ts).toLocaleTimeString();
  div.innerHTML = `<span class="ts">${ts}</span>${escapeHtml(entry.line)}`;
  m.appendChild(div);
  m.scrollTop = m.scrollHeight;
}

function connectSSE() {
  const es = new EventSource("/api/events");
  es.addEventListener("log", (e) => addLog(JSON.parse(e.data)));
  es.addEventListener("status", (e) => {
    const { running, step } = JSON.parse(e.data);
    setStatus(running, step);
  });
  es.addEventListener("refresh", () => loadState());
  es.onerror = () => {}; // browser auto-reconnects
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );
}

loadState();
connectSSE();
