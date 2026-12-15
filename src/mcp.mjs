import { listSchemas, searchSchemas, readSchema, addSchemaToProject, validateAllSchemas } from "./index.mjs";

const SERVER_INFO = { name: "awesome-schema-md", version: "1.0.0" };

export const MCP_TOOLS = [
  {
    name: "schema_md_list",
    description: "List all production SCHEMA.md blueprints grouped by backend domain.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "schema_md_search",
    description: "Search production SCHEMA.md blueprints by keyword (e.g. 'ledger', 'rls', 'queue', 'chat', 'booking', 'webhook').",
    inputSchema: {
      type: "object",
      required: ["query"],
      properties: { query: { type: "string" } },
    },
  },
  {
    name: "schema_md_get",
    description: "Read the complete production SCHEMA.md (DDL, indexes, concurrency invariants, AI trap table, migration rules) for a slug.",
    inputSchema: {
      type: "object",
      required: ["slug"],
      properties: { slug: { type: "string" } },
    },
  },
  {
    name: "schema_md_add",
    description: "Copy a production SCHEMA.md blueprint directly into a target project directory.",
    inputSchema: {
      type: "object",
      required: ["slug"],
      properties: {
        slug: { type: "string" },
        targetDir: { type: "string" },
        fileName: { type: "string" },
        dryRun: { type: "boolean" },
        overwrite: { type: "boolean" },
      },
    },
  },
  {
    name: "schema_md_validate",
    description: "Validate all SCHEMA.md blueprints for required SQL DDL, indexes, invariants, and anti-pattern tables.",
    inputSchema: { type: "object", properties: {} },
  },
];

export function handleMcpRequest(msg) {
  const { id, method, params = {} } = msg;
  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: SERVER_INFO },
    };
  }
  if (method === "notifications/initialized") return null;
  if (method === "ping") return { jsonrpc: "2.0", id, result: {} };
  if (method === "tools/list") return { jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } };
  if (method === "tools/call") {
    const args = params.arguments || {};
    try {
      let data;
      switch (params.name) {
        case "schema_md_list":
          data = listSchemas().map(({ absPath, ...rest }) => rest);
          break;
        case "schema_md_search":
          data = searchSchemas(args.query || "").map(({ absPath, ...rest }) => rest);
          break;
        case "schema_md_get": {
          const { absPath, ...rest } = readSchema(args.slug);
          data = rest;
          break;
        }
        case "schema_md_add":
          data = addSchemaToProject(args.slug, args);
          break;
        case "schema_md_validate":
          data = validateAllSchemas();
          break;
        default:
          return { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${params.name}` } };
      }
      return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] } };
    } catch (err) {
      return { jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: JSON.stringify({ error: err.message }) }] } };
    }
  }
  return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
}

export function startMcpServer() {
  let buf = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      try {
        const res = handleMcpRequest(JSON.parse(line));
        if (res) process.stdout.write(JSON.stringify(res) + "\n");
      } catch (err) {
        process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: err.message } }) + "\n");
      }
    }
  });
}
