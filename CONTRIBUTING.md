# Contributing a SCHEMA.md Blueprint

1. Add a new markdown file under `schemas/<domain>/<slug>.md` following the exact 5-section format.
2. Include realistic constraints (`CHECK`, `UNIQUE`, `EXCLUDE`, RLS, or partial indexes) and concrete AI-agent trap tables.
3. Run `npm test` and `npm run validate` to ensure CI passes.
