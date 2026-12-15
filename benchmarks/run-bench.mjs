import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listSchemas, validateAllSchemas, searchSchemas } from "../src/index.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const times = [];
for (let i = 0; i < 10; i++) {
  const t0 = performance.now();
  validateAllSchemas();
  times.push(performance.now() - t0);
}
times.sort((a, b) => a - b);

const tSearch0 = performance.now();
searchSchemas("ledger");
const searchMs = Number((performance.now() - tSearch0).toFixed(2));

const val = validateAllSchemas();
const schemas = listSchemas();
const avgKb = Number((schemas.reduce((acc, s) => acc + s.bytes, 0) / schemas.length / 1024).toFixed(2));

const results = {
  measuredAt: new Date().toISOString().slice(0, 10),
  node: process.version,
  runtimeDependencies: 0,
  schemaCount: val.schemaCount,
  categories: val.categories,
  totalTables: val.totalTables,
  totalIndexes: val.totalIndexes,
  avgBlueprintKb: avgKb,
  validateAllMedianMs: Number(times[5].toFixed(2)),
  searchLatencyMs: searchMs,
};

fs.writeFileSync(path.join(root, "benchmarks/results.json"), JSON.stringify(results, null, 2) + "\n", "utf8");
console.log(JSON.stringify(results, null, 2));
