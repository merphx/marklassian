# Changelog

## 2.0.0

`adfToMarkdown` is now lossless by default: Markdown that goes back through `markdownToAdf` gives the same document. There's no opt-out. Upgrading changes the output for many documents, so this is a major release.

### Breaking changes

- `adfToMarkdown` writes anything that wouldn't round-trip as an `<adf>` tag. That covers:
    - every task list, and unsupported marks (underline, colour, sub- and superscript, inline comments)
    - media
    - tables with attributes other than `localId`, rich or empty cells, no header row, or uneven rows
    - lists with rich items or extra attributes
    - code blocks with `language: ""` or several text nodes
    - empty paragraphs, and aligned or indented blocks
    - a heading with no `level` (invalid ADF)
- `adfToMarkdown` also parses its own output and falls back to `<adf>` for any block that still doesn't round-trip, so it takes longer. It never throws. A node that can't be serialised as JSON at all (a BigInt or circular value, for example) is dropped from the output
- Standard panels and GFM alerts now map to each other: info ↔ `NOTE`, note ↔ `IMPORTANT`, success ↔ `TIP`, warning ↔ `WARNING`, error ↔ `CAUTION`. Custom panels stay `<adf>`. Alerts only convert at document level, not inside lists, quotes or tables
- `markdownToAdf`: an `orderedList` starting at 1 has no `attrs`, and a fence with no info string has no `language`. A ` ```text ` fence keeps `language: "text"`
- `markdownToAdf`: adjacent text nodes with the same marks are merged, so escaped characters no longer split text. Non-breaking spaces are preserved
- `markdownToAdf`: `**[x](u)**` keeps the link (marks `[strong, link]`), ``**`x`**`` gives `[code]` (it was `[strong]`), and a hard break inside emphasis or a link becomes `hardBreak`
- `adfToMarkdown` writes `***x***` as `**_x_**`, and escapes more characters (`<`, `|`, `&` entities, autolink forms and line-start block openers)
- `<adf>` JSON escapes `<` and `|` as `\u003c` and `\u007c`

### Bug Fixes

- A list that starts at `0.` keeps `order: 0` instead of losing it

### New Features

- Exported `rendersSame(a, b)`, which says whether two ADF documents are equal under the library's rules (`localId` ignored, and explicit default `order: 1` or `language: "text"` equal to leaving them out). `normaliseForComparison` is exported too

## 1.5.1

### Bug Fixes

- A block-level `<adf>` tag written on one line (a panel, table, heading, card or macro) is now emitted at block level, outside the paragraph it was written in. It used to sit inside that paragraph, which ADF forbids, and Confluence emptied the node and moved its content below it on save. Text around the tag becomes a paragraph before it and one after it, with the edge whitespace trimmed. Upgrading changes the output for documents that used these tags
- One-line block tags are lifted in the document, a blockquote, a list item and a table cell, for the node types that parent allows. A node its parent doesn't allow (a rule in a blockquote, a panel in a list item) stays where it was, because moving it would be just as invalid. Task items take inline content only, so nothing is lifted there
- An image in a tight list item is now kept as a media node. It used to be dropped
- An empty table header cell now gets a paragraph, as body cells already did. The ADF schema requires at least one node in a cell

### Changes

- The node types each parent allows are generated from `@atlaskit/adf-schema` (a development dependency only). Run `npm run -w lib generate:adf-content` after changing its version. A test fails while the generated table and the schema disagree

## 1.5.0

### Changes

- Releases are now published as GitHub releases instead of to npm. This fork (`merphx/marklassian`) is maintained independently of upstream
- Requires `marked` `>=18.0.0 <18.1.2` (was `^15.0.6 || ^16.0.0`). 18.1.2 and later break the `special-chars` round-trip
- Removed the website workspace
- Raised `ava` to 8 and `typescript` to 5.9
- Added lefthook pre-commit (Biome) and pre-push (build, test) hooks
- Added a CI workflow with lint, build and test, and a release workflow that publishes a GitHub release when the `lib/package.json` version has none

## 1.4.0

### New Features

- Added `adfToMarkdown()`, which converts an ADF document (or array of ADF nodes) to Markdown
    - Unknown nodes are written as `<adf>` tags, block or inline to match the node
    - Table cells with complex content (multiple paragraphs, block nodes) also fall back to `<adf>` tags, since GFM table cells are single-line
    - Text nodes escape Markdown special characters (including `*` and `_`), so output round-trips back to the same ADF

## 1.3.1

### New Features

- Nested emphasis (for example `**bold _and italic_**`) now produces text nodes carrying all accumulated marks

### Bug Fixes

- Inline `<adf>` nodes inside bold, italic and strikethrough spans are no longer dropped

## 1.3.0

### New Features

- Added inline `<adf>` tag passthrough, e.g. `text <adf>{"type":"rule"}</adf> text`. Tags match case-insensitively

### Bug Fixes

- Use a local `Marked` instance instead of the global singleton, so consumers who use `marked` elsewhere are unaffected

## 1.2.1

### Bug Fixes

- Handle escape tokens in inlineToAdf ([#8](https://github.com/jamsinclair/marklassian/pull/8))

## 1.2.0

### New Features

- Added support for embedding raw ADF nodes in Markdown via `<adf>…</adf>` tags. Content must be a valid JSON object or array of objects, each with a `type` string property. Invalid content throws with a descriptive error.

## 1.1.0

### New Features

- Added ADF support for task lists (GitHub Flavoured Markdown feature)
    - Thank you @sharmrt-v for the contribution [#4](https://github.com/jamsinclair/marklassian/pull/4)

## 1.0.4

### Changes

- Update `marked` dependency range to optionally support version 16.0.0

## 1.0.3

### Bug Fixes

- Fixes invalid ADF being generated when there are empty table cells ([#3](https://github.com/jamsinclair/marklassian/pull/3))

## 1.0.2

### Bug Fixes

- Fixes issues for code blocks without a language. Defaults to `text` language if no language is specified ([#1](https://github.com/jamsinclair/marklassian/pull/1))
