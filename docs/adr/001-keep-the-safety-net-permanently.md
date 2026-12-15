---
status: Accepted
date: 2026-12-16
scope: [lib/index.ts, lib/test/]
summary: Keep the safety net in adfToMarkdown permanently, with stage 1 owning every known fallback; don't remove it or run it silently.
---

# 001: Keep the safety net permanently

## Context

`adfToMarkdown` decides in stage 1 which blocks it can write as Markdown. Those rules model the grammar of [`marked`][] without asking it. A second stage, the safety net, parses the output once and rewrites any top-level block that doesn't render the same as its source as `<adf>`.

The rules can't be made complete for good, for three reasons:

- `marked` upgrades change its grammar.
- ADF gains node types and attributes.
- The model has holes. The 1.5.1 fence bug, where a backtick line with up to three leading spaces closed a code block early, was one.

Until now the net fixed such problems silently, so nobody learned the rules had a hole.

## Options

### Option 1: Do nothing

The net stays and stays silent, as in the pre-release 2.0.0 code.

**Pros:** No change.
**Cons:** A rule that's wrong is invisible, because the output is still lossless.
**Risks:** The net can mask a growing number of holes, and nothing reports them.

### Option 2: Keep the net and warn when it fires (Accepted)

Stage 1 handles every known fallback through the attribute allow-list. The net stays as a backstop, and each time it rewrites a block it raises a warning (see ADR 002).

**Pros:** Holes surface as reports while the output stays lossless.
**Cons:** Callers see a warning they can't act on themselves.
**Risks:** A noisy net trains readers to ignore it, which is why stage 1 must own every known case.

### Option 3: Remove the net once field experience is good

**Pros:** Saves one parse of the output.
**Cons:** A hole then produces wrong output, not `<adf>`.
**Risks:** "It's been fine" is no evidence, because the net has been fixing problems silently. A quiet period measures nothing until the net reports.

## Decision

Stage 1 owns every known fallback, and the net stays permanently as a backstop. When it fires, that's a bug in marklassian, and the warning says so. Option 1 and Option 3 fail for the same reason: with a silent net there's no signal on which to judge the rules.

## Consequences

- The whole conversion, including the net's parse, takes about 2 ms or less for a real Confluence page, and about 16 ms for 500 blocks of real page content. These figures come from a local benchmark of 79 internal pages, which aren't in this repo.
- The tests assert the net never fires on known input: every lossless fixture and every property-test case runs with an `onWarning` that fails the test.
- Each firing in the field is a bug report, and the fix is a new stage 1 rule, not a change to the net.

[`marked`]: https://github.com/markedjs/marked
