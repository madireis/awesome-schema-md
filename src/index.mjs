import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const SCHEMAS_DIR = path.join(REPO_ROOT, "schemas");

function parseFrontmatter(content) {
  const m = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let val = line.slice(idx + 1).trim();
    if (val.startsWith("[") && val.endsWith("]")) {
      meta[key] = val
        .slice(1, -1)
        .split(",")
        .map((s) => s.trim().replace(/^["']|["']$/g, ""))
        .filter(Boolean);
    } else {
      meta[key] = val.replace(/^["']|["']$/g, "");
    }
  }
  return meta;
}

export function listSchemas() {
  if (!fs.existsSync(SCHEMAS_DIR)) return [];
  const items = [];
  for (const catEntry of fs.readdirSync(SCHEMAS_DIR, { withFileTypes: true })) {
    if (!catEntry.isDirectory()) continue;
    const catDir = path.join(SCHEMAS_DIR, catEntry.name);
    for (const fileEntry of fs.readdirSync(catDir, { withFileTypes: true })) {
      if (!fileEntry.isFile() || !fileEntry.name.endsWith(".md")) continue;
      const fullPath = path.join(catDir, fileEntry.name);
      const raw = fs.readFileSync(fullPath, "utf8");
      const meta = parseFrontmatter(raw);
      const slug = meta.slug || fileEntry.name.replace(/\.md$/, "");
      items.push({
        slug,
        title: meta.title || slug,
        category: meta.category || catEntry.name,
        engines: meta.engines || ["PostgreSQL 16+"],
        difficulty: meta.difficulty || "production",
        summary: meta.summary || "",
        tags: meta.tags || [],
        relPath: path.posix.join("schemas", catEntry.name, fileEntry.name),
        absPath: fullPath,
        bytes: Buffer.byteLength(raw, "utf8"),
      });
    }
  }
  return items.sort((a, b) => a.category.localeCompare(b.category) || a.slug.localeCompare(b.slug));
}

export function searchSchemas(query = "") {
  const q = query.trim().toLowerCase();
  const all = listSchemas();
  if (!q) return all;
  return all.filter((s) => {
    const hay = `${s.slug} ${s.title} ${s.category} ${s.summary} ${(s.tags || []).join(" ")}`.toLowerCase();
    return q.split(/\s+/).every((tok) => hay.includes(tok));
  });
}

export function readSchema(slug) {
  const found = listSchemas().find((s) => s.slug === slug);
  if (!found) {
    throw new Error(`Schema not found: "${slug}". Run \`schema-md list\` to see available blueprints.`);
  }
  return {
    ...found,
    content: fs.readFileSync(found.absPath, "utf8"),
  };
}

export function addSchemaToProject(slug, { targetDir = ".", fileName = "SCHEMA.md", dryRun = false, overwrite = false } = {}) {
  const schema = readSchema(slug);
  const destDir = path.resolve(targetDir);
  const destPath = path.join(destDir, fileName);
  const exists = fs.existsSync(destPath);
  if (exists && !overwrite) {
    throw new Error(`${destPath} already exists. Pass --overwrite or use --out <filename>.`);
  }
  if (!dryRun) {
    fs.mkdirSync(destDir, { recursive: true });
    fs.writeFileSync(destPath, schema.content, "utf8");
  }
  return {
    ok: true,
    dryRun,
    slug: schema.slug,
    title: schema.title,
    destPath,
    bytes: schema.bytes,
  };
}

const REQUIRED_SECTIONS = [
  "## Production DDL",
  "## Required Indexes",
  "## Concurrency & Integrity Invariants",
  "## What Coding Agents Get Wrong",
  "## Zero-Downtime Migration Rules",
];

export function validateAllSchemas() {
  const schemas = listSchemas();
  const errors = [];
  let totalTables = 0;
  let totalIndexes = 0;

  for (const s of schemas) {
    const raw = fs.readFileSync(s.absPath, "utf8");
    const missing = REQUIRED_SECTIONS.filter((h) => !raw.includes(h));
    const hasSql = /```sql[\s\S]+?CREATE TABLE/i.test(raw);
    const tables = (raw.match(/CREATE TABLE\b/gi) || []).length;
    const indexes = (raw.match(/CREATE\s+(?:UNIQUE\s+)?INDEX\b/gi) || []).length;
    totalTables += tables;
    totalIndexes += indexes;

    if (missing.length > 0) {
      errors.push({ slug: s.slug, issue: `Missing sections: ${missing.join(", ")}` });
    }
    if (!hasSql || tables === 0) {
      errors.push({ slug: s.slug, issue: "Missing executable SQL CREATE TABLE block" });
    }
    if (indexes === 0) {
      errors.push({ slug: s.slug, issue: "Must define at least 1 explicit CREATE INDEX" });
    }
  }

  return {
    ok: errors.length === 0 && schemas.length > 0,
    schemaCount: schemas.length,
    categories: [...new Set(schemas.map((s) => s.category))].length,
    totalTables,
    totalIndexes,
    errors,
  };
}
