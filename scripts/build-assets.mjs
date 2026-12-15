import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listSchemas, validateAllSchemas } from "../src/index.mjs";
import {
  generateKpiHero,
  generateBeforeAfter,
  generateLogoLockup,
  generateTermDemo,
  generateSocialCard,
} from "../../launchcraft/src/index.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "assets");
const schemas = listSchemas().map(({ absPath, ...r }) => r);
const val = validateAllSchemas();
const bench = JSON.parse(fs.readFileSync(path.join(root, "benchmarks/results.json"), "utf8"));

generateLogoLockup(
  { name: "SCHEMA.md", badge: "24 SPECS", accent: "#38bdf8", accentSecondary: "#34d399" },
  { outDir, prefix: "logo" }
);

generateKpiHero(
  {
    name: "awesome-schema-md",
    repo: "madireis/awesome-schema-md",
    headlinePrimary: "Stop agents from designing",
    headlineSecondary: "toy databases that break in prod.",
    subtitle: "Drop one SCHEMA.md into your repo. Free, local, zero runtime dependencies, zero telemetry.",
    compatibility: "Works with Claude Code, Codex, Cursor, Gemini CLI, OpenCode, Antigravity & MCP",
    accent: "#38bdf8",
    metrics: [
      { label: "Production specs", value: `${val.schemaCount} schemas`, note: `Across ${val.categories} backend domains (${val.totalTables} SQL tables).` },
      { label: "Explicit indexes", value: `${val.totalIndexes} indexes`, note: "Composite, partial, GIN & HNSW indexes baked in." },
      { label: "Local lookup", value: `${bench.searchLatencyMs} ms`, note: "0 runtime deps. Pure Node CLI + stdio MCP server." },
    ],
  },
  { outDir, prefix: "hero", scale: 2 }
);

generateBeforeAfter(
  {
    title: "Vibe-Coded Database vs. SCHEMA.md Blueprint",
    subtitle: "Same prompt to Claude Code / Codex. Radically different production resilience.",
    before: {
      badge: "WITHOUT SCHEMA.md",
      headline: "Fragile toy tables",
      metric: "Silent prod bugs",
      points: [
        "FLOAT balances & direct users.balance updates (double-charge drift)",
        "Missing PostgreSQL FORCE RLS + session-scoped pooled tenant leaks",
        "SELECT-then-INSERT reservations that double-book under concurrency",
        "OFFSET pagination & missing partial indexes causing full table scans",
      ],
    },
    after: {
      badge: "WITH SCHEMA.md",
      headline: "Battle-tested invariants",
      metric: "1 file drop-in",
      points: [
        "BIGINT minor units, balanced double-entry ledger & idempotency keys",
        "FORCE ROW LEVEL SECURITY + transaction-scoped SET LOCAL guards",
        "EXCLUDE USING gist ranges, SKIP LOCKED queues & atomic stock holds",
        "Explicit composite/partial/HNSW indexes + zero-downtime migration rules",
      ],
    },
  },
  { outDir, prefix: "before-after", scale: 2 }
);

generateTermDemo(
  {
    title: "schema-md — production database blueprints for coding agents",
    width: 860,
    lines: [
      { type: "cmd", text: "npx schema-md search ledger", delay: 0.2 },
      { type: "accent", text: "  double-entry-ledger   Stripe-Style Double-Entry Ledger [fintech]", delay: 0.9 },
      { type: "accent", text: "  llm-cost-eval-ledger  LLM Request Telemetry & Eval Ledger [ai-search]", delay: 1.3 },
      { type: "cmd", text: "npx schema-md add double-entry-ledger", delay: 2.1 },
      { type: "ok", text: "✓ Wrote SCHEMA.md (Stripe-Style Double-Entry Ledger, 3.3 KB)", delay: 2.8 },
      { type: "cmd", text: "npx schema-md add multi-tenant-rls --out docs/RLS-SCHEMA.md", delay: 3.7 },
      { type: "ok", text: "✓ Wrote docs/RLS-SCHEMA.md (PostgreSQL FORCE RLS, 3.1 KB)", delay: 4.4 },
      { type: "cmd", text: "npx schema-md validate", delay: 5.2 },
      { type: "ok", text: `✓ Validated ${val.schemaCount} schemas (${val.totalTables} tables, ${val.totalIndexes} indexes) in ${bench.validateAllMedianMs}ms`, delay: 5.9 },
    ],
  },
  { outPath: path.join(outDir, "terminal-demo.svg") }
);

generateSocialCard(
  {
    name: "awesome-schema-md",
    repo: "madireis/awesome-schema-md",
    tagline: "Drop one SCHEMA.md into your repo. Stop AI from building toy databases.",
    install: "npx schema-md add double-entry-ledger",
    accent: "#38bdf8",
    stats: [`${val.schemaCount} Production Specs`, `${val.totalTables} SQL Tables`, `${val.totalIndexes} Indexes`, "CLI + MCP"],
  },
  { outPath: path.join(outDir, "social-preview.png"), scale: 1 }
);

const siteHtml = `<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>awesome-schema-md — Production Database Schemas for AI Coding Agents</title>
  <style>
    :root { --bg:#090d16; --surface:#111827; --border:rgba(148,163,184,0.16); --text:#f8fafc; --muted:#94a3b8; --accent:#38bdf8; --green:#34d399; }
    * { box-sizing:border-box; margin:0; padding:0; }
    body { background:var(--bg); color:var(--text); font-family:Inter,system-ui,sans-serif; line-height:1.55; }
    .wrap { max-width:1100px; margin:0 auto; padding:0 24px 64px; }
    header { display:flex; justify-content:space-between; align-items:center; padding:22px 0; border-bottom:1px solid var(--border); }
    header img { height:40px; }
    .btn { background:var(--accent); color:#082f49; font-weight:700; padding:10px 18px; border-radius:10px; text-decoration:none; font-size:14px; }
    .hero { text-align:center; padding:52px 0 28px; }
    h1 { font-size:clamp(34px,5vw,56px); font-weight:800; letter-spacing:-0.04em; line-height:1.1; }
    .hero p { color:var(--muted); max-width:660px; margin:16px auto 26px; font-size:18px; }
    .search { width:100%; max-width:560px; padding:14px 18px; border-radius:12px; border:1px solid var(--border); background:var(--surface); color:var(--text); font-size:15px; font-family:monospace; }
    .cats { display:flex; flex-wrap:wrap; gap:8px; justify-content:center; margin:18px 0 32px; }
    .cat { background:var(--surface); border:1px solid var(--border); color:var(--muted); padding:6px 13px; border-radius:999px; cursor:pointer; font-size:13px; font-family:monospace; }
    .cat.active { background:rgba(56,189,248,0.16); border-color:var(--accent); color:var(--accent); }
    .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(310px,1fr)); gap:16px; }
    .card { background:var(--surface); border:1px solid var(--border); border-radius:14px; padding:20px; display:flex; flex-direction:column; justify-content:space-between; gap:12px; }
    .badge { font-family:monospace; font-size:11px; color:var(--accent); text-transform:uppercase; }
    .card h3 { font-size:17px; }
    .card p { font-size:13.5px; color:var(--muted); }
    .cmd { font-family:monospace; font-size:12px; background:#0b101b; border:1px solid var(--border); padding:9px 11px; border-radius:8px; color:var(--green); display:flex; justify-content:space-between; align-items:center; gap:8px; }
    .cmd a { color:var(--accent); text-decoration:none; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <img src="../assets/logo-dark.svg" alt="SCHEMA.md" />
      <a class="btn" href="https://github.com/madireis/awesome-schema-md">Star on GitHub</a>
    </header>
    <section class="hero">
      <h1>Production database blueprints<br />written for coding agents.</h1>
      <p>Drop one <code>SCHEMA.md</code> into your repo and stop AI agents from generating toy databases with race conditions, float money, and missing RLS.</p>
      <input id="q" class="search" placeholder="Search 24 schemas (ledger, rls, queue, booking, chat, pgvector)..." oninput="render()" />
      <div class="cats" id="cats"></div>
    </section>
    <div class="grid" id="grid"></div>
  </div>
  <script>
    const SCHEMAS = ${JSON.stringify(schemas)};
    let activeCat = "all";
    const categories = ["all", ...new Set(SCHEMAS.map(s => s.category))];
    function renderCats() {
      document.getElementById("cats").innerHTML = categories.map(c => '<button class="cat ' + (c === activeCat ? 'active' : '') + '" onclick="activeCat=\\'' + c + '\\';renderCats();render()">' + c + '</button>').join("");
    }
    function render() {
      const q = document.getElementById("q").value.trim().toLowerCase();
      const filtered = SCHEMAS.filter(s => (activeCat === "all" || s.category === activeCat) && (!q || (s.slug+" "+s.title+" "+s.summary+" "+s.tags.join(" ")).toLowerCase().includes(q)));
      document.getElementById("grid").innerHTML = filtered.map(s =>
        '<div class="card"><div><div class="badge">' + s.category + '</div><h3>' + s.title + '</h3><p>' + s.summary + '</p></div>' +
        '<div class="cmd"><span>npx schema-md add ' + s.slug + '</span><a href="https://github.com/madireis/awesome-schema-md/blob/main/' + s.relPath + '">View</a></div></div>'
      ).join("");
    }
    renderCats(); render();
  </script>
</body>
</html>`;

fs.mkdirSync(path.join(root, "site"), { recursive: true });
fs.writeFileSync(path.join(root, "site/index.html"), siteHtml, "utf8");
console.log("Generated all visuals + searchable site/index.html for awesome-schema-md.");
