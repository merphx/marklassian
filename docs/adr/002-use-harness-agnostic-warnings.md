---
status: Accepted
date: 2026-12-16
scope: [lib/index.ts]
summary: The library words safety-net warnings and the caller routes them through onWarning, which defaults to console.warn; no process.emitWarning or debug-logger package.
---

# 002: Use harness-agnostic warnings

## Context

ADR 001 makes the safety net raise a warning whenever it fires. marklassian runs in several places: Node, Bun, browsers, and inside agent tools whose harness has its own way to show a warning. The library knows the bug is its own and how to report it. It can't know where a given caller wants the message to go.

## Options

### Option 1: Do nothing

Leave the net silent.

**Pros:** No new API.
**Cons:** The bug goes unreported, which ADR 001 rejects.
**Risks:** None beyond that.

### Option 2: Default `console.warn`, redirected by an `onWarning` option (Accepted)

`adfToMarkdown(adf, { onWarning })`.

**Pros:** Behaves the same in every runtime. Tests capture warnings without touching globals.
**Cons:** Adds a public option and a public type.
**Risks:** A caller that passes `onWarning` and drops the message hides the bug. That's the caller's choice.

### Option 3: `process.emitWarning`

**Pros:** No new API, and `--no-warnings` controls it.
**Cons:** It's global and the runtime owns the format. Browsers need a fallback.
**Risks:** Whether Bun honours `NODE_NO_WARNINGS` is unverified.

### Option 4: A debug-logger package (`DEBUG=marklassian`)

**Pros:** Familiar to Node developers.
**Cons:** Adds a dependency.
**Risks:** It's off by default, so bugs go unreported.

## Decision

The library owns the message, and the caller owns where it goes: `onWarning`, defaulting to `console.warn`. Only Option 2 works the same in every runtime, needs no dependency and is on by default.

Three rules follow:

- A warning carries no page content. It holds the block index, a node type that matches `/^[A-Za-z][A-Za-z0-9]{0,39}$/` (otherwise `(unknown)`), and the attribute keys. Page text can be sensitive, and warnings end up in logs and bug reports.
- The message asks for a report in Jira project RPCA (<https://meridianenergy.atlassian.net/browse/RPCA>). People outside Meridian can't open it, and that's accepted.
- A harness may add context before the message, such as which page it converted, but must not reword it.

## Consequences

- `AdfToMarkdownOptions` and `SafetyNetWarning` join the public API.
- A throwing handler can't make `adfToMarkdown` throw, because the library wraps it.
- A block that isn't an object with a string `type` gets an "is not valid ADF" warning, with no request for a bug report, because the input is at fault.
