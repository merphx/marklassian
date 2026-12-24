# Changelog

## 2.2.2

### Changes

- `markdownToAdf` strips spaces and tabs at the start and end of a paragraph or list item and beside line breaks, as CommonMark does. It also strips them beside an image that splits a paragraph. Text nodes with these spaces no longer round-trip as `<adf>` tags. Text after an image in a table cell keeps its leading space. Code-marked text and other Unicode spaces, such as a non-breaking space, are kept.

## 2.2.1

### Changes

- `rendersSame` and `normaliseForComparison` now ignore attributes whose name starts with `__` on `media` nodes, such as `__fileName`, `__fileMimeType` and `__fileSize`. Confluence can add them to one copy of a page, such as its editor draft, and leave them off another, such as the published body. They don't change how the page renders

## 2.2.0

### New Features

- A second known violation: Confluence adds `__fileMimeType`, `__fileName` and `__fileSize` attributes to `media` nodes when a page is saved through the REST API. The validator skips them, but still reports any that has the wrong JSON type. `__fileMimeType` and `__fileName` must be strings, and `__fileSize` must be a number. Any other attribute on a `media` node is still checked by the schema. See ADR 003

## 2.1.0

### New Features

- New `marklassian/validate` entry point: `adfViolations`, `adfSchemaMessages`, `assertValidAdf` and the `AdfDoc`, `AdfNode` and `AdfViolation` types. The main `marklassian` entry doesn't load ajv. `ajv` and `ajv-draft-04` are now runtime dependencies
- A hard-coded list of known violations that Confluence writes, which the validator skips. It has one entry: an `annotation` mark on a `date`, `emoji` or `status` node. Each skipped mark is still checked against the `annotation` mark's own definition. Any other violation is still reported. See ADR 003

### Bug Fixes

- The per-node check now accepts a node that matches any schema definition for its type, including root-only variants such as `expand_root_only_node`. A document-level `expand` or `codeBlock` with a `breakout` mark was reported as a violation even though the whole-document check accepts it

### Changes

- Raised `@atlaskit/adf-schema` to 57.7.85 (a development dependency only). The schema is vendored as `lib/adf-schema.json`. Regenerate it with `npm run -w lib generate:adf-schema`

## 2.0.0

`adfToMarkdown` is now lossless by default: Markdown that goes back through `markdownToAdf` gives the same document. There's no opt-out. If you display the output rather than convert it back, expect `<adf>` tags where 1.5.1 wrote lossy Markdown. Run `adfToMarkdown` on a sample of your documents and search the output for `<adf>` before you upgrade. Upgrading changes the output for many documents, so this is a major release.

### Breaking changes

- `adfToMarkdown` writes anything that wouldn't round-trip as an `<adf>` tag. That covers:
    - every task list, and unsupported marks (underline, colour, sub- and superscript, inline comments)
    - media
    - tables with attributes other than `localId`, rich or empty cells, no header row, or uneven rows
    - lists with rich items or extra attributes
    - code blocks with `language: ""` or several text nodes
    - empty paragraphs, and aligned or indented blocks
    - a heading with no `level` (invalid ADF)
    - inline text with leading, trailing or repeated whitespace, marks in a non-standard order, hard breaks at a line edge or doubled, and adjacent lists of the same type
- `adfToMarkdown` also parses its own output once more and writes any top-level block that doesn't round-trip as `<adf>`. If the block counts differ, it rewrites everything from the first mismatch onwards. Converting a real Confluence page takes about 2 ms or less, and 500 blocks of real page content take about 16 ms. It never throws. If a block can't be serialised as JSON at all (it contains a BigInt or a circular value, for example), the whole top-level block is dropped from the output.
- An allow-list of the attributes each node and mark can carry as Markdown now decides unknown-attribute and bad-value fallbacks in stage 1, at any depth, and these fallbacks raise no warning. Stage 1 writes `<adf>` for unknown attributes and for bad values such as `level: 9`, `order: "3"`, `order: -1` and `panelType: "constructor"`. A heading with no `level`, or a link with no `href`, becomes `<adf>` there too. Three results differ from the earlier 2.0.0 work:
    - a mark carrying only `localId` becomes Markdown (it was inline `<adf>`)
    - `order` on a `bulletList` becomes `<adf>`
    - a link whose `href` isn't a string becomes `<adf>` (it was converted to a string)
- Standard panels and GFM alerts now map to each other in both directions (see the table below). `markdownToAdf` turns a top-level alert with a body into a `panel`, where it used to give a `blockquote`. A panel with a custom type, extra attributes, or content that needs `<adf>` stays `<adf>`. Alerts only convert at document level, not inside lists, quotes or tables.

    | Panel type | Alert |
    | --- | --- |
    | info | `[!NOTE]` |
    | note | `[!IMPORTANT]` |
    | success | `[!TIP]` |
    | warning | `[!WARNING]` |
    | error | `[!CAUTION]` |

- `markdownToAdf`: an `orderedList` starting at 1 has no `attrs`, and a fence with no info string has no `language`. A ` ```text ` fence keeps `language: "text"`.
- `markdownToAdf`: adjacent text nodes with the same marks are merged, so escaped characters no longer split text. Non-breaking spaces are preserved.
- `markdownToAdf`: `**[x](u)**` keeps the link (marks `[strong, link]`), ``**`x`**`` gives `[code]` (it was `[strong]`), and a hard break inside emphasis or a link becomes `hardBreak`.
- `adfToMarkdown` writes `***x***` as `**_x_**`, and escapes more characters (`<`, `|`, `&` entities, autolink forms and line-start block openers).
- `<adf>` JSON escapes `<` and `|` as `\u003c` and `\u007c`.

Regenerate any stored `adfToMarkdown` or `markdownToAdf` output and snapshots. Use `rendersSame` to compare ADF without depending on these defaults.

### Bug Fixes

- A list that starts at `0.` keeps `order: 0` instead of losing it.
- A code block whose content holds a backtick line with up to 3 leading spaces, or with trailing spaces or tabs, no longer closes early and spills into the following blocks. 1.5.1 has this bug.

### New Features

- New `onWarning` option for `adfToMarkdown(adf, { onWarning })`. When the safety net rewrites a block, or a top-level block's serialiser throws, the library raises a warning that names the block index and node type and asks for a bug report in Jira project RPCA. The default handler is `console.warn`. Pass your own handler to redirect warnings, or `() => {}` to silence them. Warnings carry no page content. A block that isn't an object with a string `type` gets an "is not valid ADF" warning instead, with no bug-report request. The new `AdfToMarkdownOptions` and `SafetyNetWarning` types describe the option and the warning.
- New `rendersSame(a, b)` export: returns `true` when two ADF documents are equal under the library's rules (`localId` ignored except on `taskList` and `taskItem`, and explicit default `order: 1` or `language: "text"` equal to leaving them out). `normaliseForComparison`, which applies those rules, is exported too.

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
