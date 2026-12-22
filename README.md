# Marklassian

A lightweight JavaScript library that transforms Markdown to the [Atlassian Document Format (ADF)](https://developer.atlassian.com/cloud/jira/platform/apis/document/structure/). Built for easy integration with Atlassian products and APIs.

[![license](https://img.shields.io/github/license/merphx/marklassian.svg)](LICENSE.md)

## Features

- Convert Markdown to ADF with a single function call
- Support for the most common Markdown syntax
- TypeScript-ready with full type definitions
- Works in all modern JavaScript environments (Browsers, Node.js, Deno, Bun)
- Lightweight, doesn't depend on AtlasKit dependencies

## Installation

This library is distributed as a tarball attached to each [GitHub release](https://github.com/merphx/marklassian/releases), not via npm. Add it to your `package.json`, replacing `1.5.0` with the version you want:

```jsonc
{
  "dependencies": {
    "marklassian": "https://github.com/merphx/marklassian/releases/download/v1.5.0/marklassian-1.5.0.tgz"
  }
}
```

## Usage

```javascript
import { markdownToAdf } from 'marklassian';

const markdown = '# Hello World';
const adf = markdownToAdf(markdown);
```

## Supported Markdown Features

- Headings (H1-H6)
- Paragraphs and line breaks
- Emphasis (bold, italic, strikethrough)
- Links and images
- Code blocks with language support
- Ordered and unordered lists with nesting
- Blockquotes
- Horizontal rules
- Tables
- Task lists (GitHub Flavoured Markdown feature)

## Embedding ADF nodes

For cases where Markdown doesn't cover a required Confluence or Jira structure (macros, panels, status badges, etc.), you can embed raw ADF nodes directly inside `<adf>` tags:

```markdown
# My page

<adf>
{"type":"extension","attrs":{"extensionType":"com.atlassian.confluence.macro.core","extensionKey":"status","parameters":{"macroParams":{"title":{"value":"Done"},"colour":{"value":"Green"}}}}}
</adf>

More content here.
```

The content inside `<adf>…</adf>` must be either:

- A single JSON object with at least a `"type"` string property, or
- A JSON array of such objects

This matches the structure of a node in an ADF document's `content` array. All `attrs`, `content`, and `marks` fields are passed through unchanged.

If the tag content is not valid JSON, or any parsed value is not an object with a `"type"` string, `markdownToAdf` will throw an error.

⚠️ Please note
- `<adf>` can appear either as a block-level element (surrounded by blank lines) or inline within a paragraph, list item, table cell, etc. Inline placement embeds the ADF node(s) into the surrounding paragraph content:

  ```markdown
  See the <adf>{"type":"inlineCard","attrs":{"url":"https://example.com"}}</adf> card above.

  | Status | Notes |
  | --- | --- |
  | <adf>{"type":"emoji","attrs":{"shortName":":white_check_mark:","text":"✅"}}</adf> Done | All good |
  ```
- The embedded ADF nodes are not processed or validated by this library. They are passed through verbatim into the output document. This means that you are responsible for ensuring that the embedded ADF is valid and correctly structured for your use case.
- Placing an `<adf>` tag inside a Markdown link (e.g. `[text <adf>...</adf>](https://example.com)`) is not supported and the behaviour is undefined. ADF does not allow non-text inline nodes (such as `mention` or `date`) to carry a `link` mark, so there is no valid ADF representation for this construct.

## API Reference

### `markdownToAdf(markdown: string): AdfDocument`

Converts a Markdown string to an ADF document object (JSON serialisable).

### `adfToMarkdown(adf: AdfDocument | AdfNode[], options?: AdfToMarkdownOptions): string`

Converts ADF to Markdown, losslessly: anything Markdown can't carry is written as an `<adf>` tag, so converting back gives the same document. Standard panels become GFM alerts (`> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]` and `> [!CAUTION]`). Alerts only convert at document level: panels inside lists, quotes or tables stay `<adf>`. It never throws.

Use `rendersSame(a, b)` to compare two ADF documents the way the library does (`localId` ignored except on task lists and task items, default `order` and `language` values equal to leaving them out, and `media` attributes whose names start with `__`, such as `__fileName`, ignored).

### Warnings

`adfToMarkdown` checks its own output. If a top-level block's serialiser throws, or a block doesn't round-trip as Markdown, it writes that block as `<adf>` and raises a warning. The output is still lossless, but the warning means a bug in marklassian, so report it in Jira project RPCA (<https://meridianenergy.atlassian.net/browse/RPCA>) with a minimal ADF sample. The message names the block index and node type, never page content. A block that isn't valid ADF (not an object with a string `type`) also warns, but that's a problem with the input, not a bug.

Warnings go to `console.warn`. Pass `onWarning` to send them elsewhere, or `() => {}` to silence them:

```typescript
adfToMarkdown(adf, { onWarning: (w) => logger.warn(`page 123: ${w.message}`) });
```

A handler that throws can't make `adfToMarkdown` throw. Add context before the message if you like, but leave the message as it is.

### Validation: `marklassian/validate`

```typescript
import { adfViolations, assertValidAdf } from 'marklassian/validate';
```

A separate entry point, so `import 'marklassian'` doesn't load ajv. It exports:

- `adfViolations(doc)`: the deepest failing nodes as `{ message, pointer }`, where `pointer` is a JSON Pointer from the document root. Empty when the document is valid.
- `adfSchemaMessages(doc)`: the same messages without pointers.
- `assertValidAdf(doc)`: throws `Invalid ADF:` followed by up to 10 violations.
- The types `AdfDoc`, `AdfNode` and `AdfViolation`.

Confluence writes some ADF the published schema rejects. The validator skips a short, hard-coded list of these known violations (see `lib/known-violations.ts`), and reports everything else. Today the list has two entries: the `__fileMimeType`, `__fileName` and `__fileSize` attributes on a `media` node, and an `annotation` (inline comment) mark on a `date`, `emoji` or `status` node. The validator still checks each skipped attribute for its JSON type, and each skipped mark against the `annotation` mark's own schema definition. See [ADR 003](docs/adr/003-own-validation-and-the-known-violations-list.md).

### Types

```typescript
type AdfNode = {
    type: string;
    attrs?: Record<string, any>;
    content?: AdfNode[];
    marks?: AdfMark[];
    text?: string;
};

type AdfMark = {
    type: string;
    attrs?: Record<string, any>;
};

type AdfDocument = {
    version: 1;
    type: 'doc';
    content: AdfNode[];
};
```

## Caveats

Marklassian aims to provide a lightweight, fast and mostly accurate conversion from Markdown to ADF.

If you have complex Markdown or require strict conformance to the ADF format, you may need want to use the official Atlassian libraries. These are hefty dependencies that may bloat your project and require manual tree shaking.

The following example demonstrates how to use the official Atlassian libraries for Markdown to ADF conversion:

```javascript
import { defaultSchema } from '@atlaskit/adf-schema';
import { JSONTransformer } from '@atlaskit/editor-json-transformer';
import { MarkdownTransformer } from '@atlaskit/editor-markdown-transformer';

const jsonTransformer = new JSONTransformer();
const markdownTransformer = new MarkdownTransformer(defaultSchema);

const markdownDocument = '';
const adfDocument = jsonTransformer.encode(markdownTransformer.parse(markdownDocument));
```

Sourced from <https://jira.atlassian.com/browse/JRACLOUD-77436>

## Bumping the ADF schema

The schema is the `@atlaskit/adf-schema` devDependency, vendored into the library by two generated files.

1. Change the pinned version in `lib/package.json`. If your `.npmrc` sets npm's `min-release-age`, pick the newest version that setting allows.
2. Run `npm install`, then `npm run -w lib generate`. That runs `generate:adf-schema` (writes `lib/adf-schema.json`) and `generate:adf-content` (writes `lib/adf-content.ts`).
3. Run `npm run -w lib test -- --concurrency=1`.
4. If a known-violation "obsolete" test fails, the new schema accepts that entry's example. Remove the entry from `lib/known-violations.ts` and note the removal in `CHANGELOG.md`.

To add an entry, start from a real Confluence page that fails validation with an unknown violation. Investigate it first, because the page may be wrong rather than the schema. If Confluence wrote it, add an entry with a minimal hand-written example. Never put page content in this public repo.

## References

For those interested in the ADF format, the following resources may be helpful:
- [Atlassian Document Format (ADF) Reference](https://developer.atlassian.com/cloud/jira/platform/apis/document/structure/)
- [Atlassian Document Format Interactive Builder](https://developer.atlassian.com/cloud/jira/platform/apis/document/playground/)
- [@atlaskit/adf-utils](https://www.npmjs.com/package/@atlaskit/adf-utils), an official Atlassian library for working with ADF documents. Provides validation and a Java-like builder API for creating ADF documents.

## License

MIT
