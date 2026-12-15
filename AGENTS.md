# AGENTS.md — awesome-schema-md

## Core Rules
- Keep `"dependencies": {}` (zero runtime dependencies).
- Every `schemas/<category>/<slug>.md` file MUST include YAML frontmatter + all 5 required sections (`## Production DDL`, `## Required Indexes`, `## Concurrency & Integrity Invariants`, `## What Coding Agents Get Wrong`, `## Zero-Downtime Migration Rules`).
- Verify changes with `npm test && npm run validate`.
