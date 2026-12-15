#!/usr/bin/env node
import { listSchemas, searchSchemas, readSchema, addSchemaToProject, validateAllSchemas } from "../src/index.mjs";
import { startMcpServer } from "../src/mcp.mjs";

const VERSION = "1.0.0";

function parseArgs(argv) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok.startsWith("--")) {
      const k = tok.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        flags[k] = next;
        i++;
      } else {
        flags[k] = true;
      }
    } else if (tok === "-h") flags.help = true;
    else if (tok === "-v") flags.version = true;
    else pos.push(tok);
  }
  return { cmd: pos[0] || "help", pos: pos.slice(1), flags };
}

const { cmd, pos, flags } = parseArgs(process.argv.slice(2));
const asJson = Boolean(flags.json);

try {
  if (flags.version) {
    console.log(VERSION);
    process.exit(0);
  }
  if (flags.help || cmd === "help") {
    console.log(`schema-md v${VERSION} — Production database SCHEMA.md blueprints for coding agents

Usage:
  schema-md list [--json]
  schema-md search <query> [--json]
  schema-md show <slug> [--json]
  schema-md add <slug> [--out SCHEMA.md] [--dir .] [--dry-run] [--overwrite] [--json]
  schema-md validate [--json]
  schema-md mcp`);
    process.exit(0);
  }

  switch (cmd) {
    case "list": {
      const items = listSchemas().map(({ absPath, ...r }) => r);
      if (asJson) console.log(JSON.stringify(items, null, 2));
      else {
        console.log(`Available SCHEMA.md blueprints (${items.length}):\n`);
        for (const it of items) {
          console.log(`  ${it.slug.padEnd(28)} [${it.category.padEnd(18)}] ${it.title}`);
        }
      }
      break;
    }
    case "search": {
      const items = searchSchemas(pos.join(" ")).map(({ absPath, ...r }) => r);
      if (asJson) console.log(JSON.stringify(items, null, 2));
      else {
        console.log(`Matches (${items.length}):\n`);
        for (const it of items) console.log(`  ${it.slug.padEnd(28)} ${it.title} — ${it.summary}`);
      }
      break;
    }
    case "show": {
      const { absPath, ...s } = readSchema(pos[0]);
      if (asJson) console.log(JSON.stringify(s, null, 2));
      else console.log(s.content);
      break;
    }
    case "add": {
      const res = addSchemaToProject(pos[0], {
        targetDir: flags.dir || ".",
        fileName: flags.out || "SCHEMA.md",
        dryRun: Boolean(flags["dry-run"]),
        overwrite: Boolean(flags.overwrite),
      });
      if (asJson) console.log(JSON.stringify(res, null, 2));
      else console.log(`${res.dryRun ? "[dry-run] Would write" : "✓ Wrote"} ${res.destPath} (${res.title}, ${(res.bytes / 1024).toFixed(1)} KB)`);
      break;
    }
    case "validate": {
      const report = validateAllSchemas();
      if (asJson) console.log(JSON.stringify(report, null, 2));
      else {
        console.log(`Validated ${report.schemaCount} schemas across ${report.categories} domains (${report.totalTables} tables, ${report.totalIndexes} indexes).`);
        if (!report.ok) {
          for (const e of report.errors) console.error(`  [FAIL] ${e.slug}: ${e.issue}`);
        } else {
          console.log("✓ All schemas passed integrity checks.");
        }
      }
      process.exit(report.ok ? 0 : 1);
      break;
    }
    case "mcp":
      startMcpServer();
      break;
    default:
      console.error(`Unknown command: ${cmd}`);
      process.exit(1);
  }
} catch (err) {
  console.error(`schema-md error: ${err.message}`);
  process.exit(1);
}
