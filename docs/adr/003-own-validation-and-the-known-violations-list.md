---
status: Accepted
date: 2026-12-16
scope: [lib/validate.ts, lib/known-violations.ts, lib/adf-schema.json]
summary: marklassian/validate owns ADF validation and the list of violations Confluence is known to write, against a vendored schema; not downstream consumers, not a matcher-only export, not parser validation.
revisit-when: Atlassian publishes a schema that accepts everything Confluence writes.
---

# 003: Own validation and the known-violations list

## Context

Confluence writes ADF that the published schema (`@atlaskit/adf-schema`) rejects, because the schema lags the editor. A downstream write that validates its ADF then refuses to round-trip a real page even when nobody touched the offending nodes. A survey of 79 real pages found 13 rejected under schema 57.4.1 and 6 under 57.7.85, after the per-node fix below.

Two things were wrong:

- The ported per-node check compared each node with one definition per type. The schema also has variants such as `expand_root_only_node`, which allows a `breakout` mark at document level, so every widened `expand` or `codeBlock` was reported even though the whole-document check accepts it. This was not schema lag.
- The 6 remaining pages share one deviation: an `annotation` (inline comment) mark on a `date`, `emoji` or `status` node, which the schema allows on text only.

A list of known deviations is only correct for one schema version. marklassian already pins that version and generates `lib/adf-content.ts` from it.

## Options

### Option 1: Do nothing

Each downstream consumer keeps its own validator, with its own schema pin.

**Pros:** No change to marklassian.
**Cons:** Real pages that Confluence wrote can't be written back.
**Risks:** Callers switch validation off to get past it, and then catch nothing.

### Option 2: marklassian owns validation as a separate entry point (Accepted)

`marklassian/validate` holds the validator, the schema and the list. `markdownToAdf` and `adfToMarkdown` don't import it.

**Pros:** The pin, the generated content and the list change together, in one repo.
**Cons:** Two more runtime dependencies (`ajv` and `ajv-draft-04`), and more code that drifts from upstream.
**Risks:** Every consumer installs `ajv` and `ajv-draft-04`, even one that never imports the validator.

### Option 3: marklassian exports the list and a matcher only

Downstream consumers keep their own validators.

**Pros:** No new runtime dependency in marklassian.
**Cons:** Each consumer pins the schema that validation runs against, while the list that compensates for it lives here.
**Risks:** The two pins drift, and an entry stops matching what the schema rejects.

### Option 4: `markdownToAdf` validates its own output

**Pros:** One call does both.
**Cons:** A consumer that also accepts raw ADF never passes it through the parser, so it would still need a separate validator. Every user would get validation whether they wanted it or not.
**Risks:** A known deviation in embedded `<adf>` content fails a conversion that worked before.

## Decision

marklassian owns validation and the list (Option 2), because each entry is only correct against one schema, and marklassian is where that schema is pinned. Options 3 and 4 each put the list and its schema in different places or apply validation to input that never needs it.

- **Vendored schema.** `@atlaskit/adf-schema` stays a devDependency, and `npm run -w lib generate:adf-schema` copies its `full.json` to `lib/adf-schema.json`. Depending on the package at runtime would add about 47 transitive packages (counted from the lockfile's `dependencies` entries), and the README promises that the library doesn't depend on AtlasKit.
- **Per-node variant fix.** A node passes its per-node check if it matches any definition for its type, `<type>_node` or `<type>_<variant>_node`. This is looser than the schema, which allows a root-only variant only at document level. The whole-document check stays as the fallback, so a misplaced root-only node is still rejected.
- **Unknown violations still fail.** An entry names node types and either one mark type or a set of attribute keys with their JSON types. A mark is still checked against its own schema definition, an attribute against its listed type, and everything else is reported as before. The list is not an escape hatch.
- **No silent obsolescence.** Each entry carries a minimal example, and a test fails once the schema accepts it, so a schema bump removes entries that are no longer needed.

## Consequences

- `marklassian/validate` is a new public entry point: `AdfDoc`, `AdfNode`, `AdfViolation`, `adfViolations`, `adfSchemaMessages` and `assertValidAdf`. The main entry doesn't load ajv.
- `ajv` and `ajv-draft-04` are now runtime `dependencies`, so every consumer installs them, even one that never imports `marklassian/validate`. Only importing that entry point loads them.
- Every schema bump re-checks the list. The procedure is in `README.md`.
- Only a real Confluence-written page that fails justifies a new entry, and the example in this public repo is hand-written, never page content.
- A downstream write can accept known violations and reject the rest. Each consumer records that side of the decision itself.
- The validator is slightly more permissive than the schema about where root-only variants sit.
