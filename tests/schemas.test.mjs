import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { listSchemas, searchSchemas, readSchema, addSchemaToProject, validateAllSchemas } from "../src/index.mjs";
import { handleMcpRequest, MCP_TOOLS } from "../src/mcp.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const binPath = path.join(root, "bin", "schema-md.mjs");

test("package.json has zero runtime dependencies", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.deepEqual(pkg.dependencies || {}, {});
});

test("all 24 SCHEMA.md blueprints pass structural & SQL DDL validation", () => {
  const report = validateAllSchemas();
  assert.equal(report.ok, true, JSON.stringify(report.errors));
  assert.equal(report.schemaCount, 24);
  assert.equal(report.categories, 8);
  assert.ok(report.totalTables >= 40);
  assert.ok(report.totalIndexes >= 40);
});

test("search and read work across domains", () => {
  const rls = searchSchemas("rls");
  assert.ok(rls.some((s) => s.slug === "multi-tenant-rls"));
  const ledger = readSchema("double-entry-ledger");
  assert.ok(ledger.content.includes("CREATE TABLE ledger_entries"));
});

test("addSchemaToProject writes SCHEMA.md and supports --dry-run", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "schema-md-"));
  try {
    const dry = addSchemaToProject("skip-locked-job-queue", { targetDir: tmp, dryRun: true });
    assert.equal(dry.dryRun, true);
    assert.equal(fs.existsSync(path.join(tmp, "SCHEMA.md")), false);

    const real = addSchemaToProject("skip-locked-job-queue", { targetDir: tmp });
    assert.equal(real.ok, true);
    assert.ok(fs.readFileSync(path.join(tmp, "SCHEMA.md"), "utf8").includes("SKIP LOCKED"));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("MCP server exposes all 5 schema_md tools and executes cleanly", () => {
  const list = handleMcpRequest({ jsonrpc: "2.0", id: 1, method: "tools/list" });
  assert.equal(list.result.tools.length, MCP_TOOLS.length);
  const call = handleMcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "schema_md_validate", arguments: {} } });
  const data = JSON.parse(call.result.content[0].text);
  assert.equal(data.ok, true);
});

test("CLI validate and list --json execute cleanly", () => {
  const items = JSON.parse(execFileSync(process.execPath, [binPath, "list", "--json"], { encoding: "utf8" }));
  assert.equal(items.length, 24);
  const val = JSON.parse(execFileSync(process.execPath, [binPath, "validate", "--json"], { encoding: "utf8" }));
  assert.equal(val.ok, true);
});
