import { Marked } from "marked";
import type { Token, Tokens } from "marked";
import { ALLOWED_CONTENT } from "./adf-content.js";
import { rendersSame } from "./compare.js";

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
  type: "doc";
  content: AdfNode[];
};

type RelaxedToken = Token & {
  tokens?: RelaxedToken[];
  task?: boolean;
  checked?: boolean;
};

type AdfInlineToken = {
  type: "adf_inline";
  raw: string;
  adfJson: string;
};

/**
 * A local Marked instance with the adf_inline extension registered. Using a
 * local instance (rather than calling `marked.use()` on the global singleton)
 * ensures that importing marklassian does not affect any other use of marked
 * in the consumer's application.
 *
 * The extension intercepts <adf>…</adf> tags appearing within inline content
 * (paragraphs, table cells, headings, etc.) and produces a single `adf_inline`
 * token carrying the raw JSON string. Without this extension, marked's inline
 * lexer splits the tag into four separate tokens (html, text, html, text),
 * making it impossible to parse.
 */
const marked = new Marked({
  extensions: [
    {
      name: "adf_inline",
      level: "inline" as const,
      start(src: string) {
        // Use a case-insensitive search to match the tokenizer regex (/i),
        // so <ADF> tags are treated consistently by both functions.
        return src.search(/<adf>/i);
      },
      tokenizer(src: string): AdfInlineToken | undefined {
        const match = src.match(/^<adf>([\s\S]*?)<\/adf>/i);
        if (match) {
          return {
            type: "adf_inline",
            raw: match[0],
            adfJson: match[1]!.trim(),
          };
        }
      },
      // renderer is required by the marked extension interface but is not
      // relevant here — marklassian never renders to HTML.
      renderer() {
        return "";
      },
    },
  ],
});

/**
 * Generates a local ID for ADF elements.
 * @returns a random UUID v4 string
 */
const generateLocalId = (): string => globalThis.crypto.randomUUID();

/**
 * Serialises ADF for an `<adf>` tag. `<` and `|` are written as unicode escapes so the JSON
 * can't close the tag early or split a table cell; `JSON.parse` decodes them back.
 */
function adfJson(node: AdfNode | AdfNode[]): string {
  return JSON.stringify(node)
    .replace(/</g, "\\u003c")
    .replace(/\|/g, "\\u007c");
}

/**
 * Parses an <adf>...</adf> HTML token value and returns the embedded ADF node(s).
 * Returns null if the raw string is not an <adf> tag.
 * Throws a descriptive error if the tag content is not valid ADF JSON.
 */
function parseAdfTag(raw: string): AdfNode | AdfNode[] | null {
  const match = raw.trim().match(/^<adf>([\s\S]*?)<\/adf>$/i);
  if (!match) return null;

  const json = match[1]!.trim();

  if (json.length === 0) {
    throw new Error(
      "<adf> tag content is empty — expected a JSON object or array",
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error(`Invalid JSON in <adf> tag: ${json}`);
  }

  if (Array.isArray(parsed)) {
    return parsed.map((item, i) => {
      if (typeof item !== "object" || item === null || Array.isArray(item)) {
        throw new Error(
          `ADF node must be a JSON object or array of objects (item ${i} is not an object)`,
        );
      }
      const node = item as Record<string, unknown>;
      if (typeof node.type !== "string" || node.type.length === 0) {
        throw new Error(`ADF node must have a "type" string property`);
      }
      return node as AdfNode;
    });
  }

  if (typeof parsed !== "object" || parsed === null) {
    throw new Error(
      `ADF node must be a JSON object or array, got: ${JSON.stringify(parsed)}`,
    );
  }

  const node = parsed as Record<string, unknown>;
  if (typeof node.type !== "string" || node.type.length === 0) {
    throw new Error(`ADF node must have a "type" string property`);
  }

  return node as AdfNode;
}

export function markdownToAdf(markdown: string): AdfDocument {
  const tokens = marked.lexer(markdown);
  return {
    version: 1,
    type: "doc",
    content: tokensToAdf(tokens),
  };
}

function tokensToAdf(
  tokens?: RelaxedToken[],
  parent: Parent = "doc",
): AdfNode[] {
  if (!tokens) return [];

  return tokens
    .map((token) => {
      switch (token.type) {
        case "paragraph":
          return processParagraph(token.tokens, parent);

        case "heading":
          return {
            type: "heading",
            attrs: { level: token.depth },
            content: inlineToAdf(token.tokens),
          };

        case "list":
          // Check if this is a task list (all items have task: true)
          const allItemsAreTasks = token.items.every(
            (item: RelaxedToken) => item.task,
          );

          if (
            allItemsAreTasks &&
            token.items.some((item: RelaxedToken) => item.task)
          ) {
            return {
              type: "taskList",
              attrs: { localId: generateLocalId() },
              content: token.items.map((item: RelaxedToken) =>
                processTaskItem(item),
              ),
            };
          } else {
            return {
              type: token.ordered ? "orderedList" : "bulletList",
              ...(token.ordered && token.start !== "" && token.start !== 1
                ? { attrs: { order: token.start } }
                : {}),
              content: token.items.map((item: RelaxedToken) =>
                processListItem(item),
              ),
            };
          }

        case "code":
          return {
            type: "codeBlock",
            ...(token.lang ? { attrs: { language: token.lang } } : {}),
            content: [
              {
                type: "text",
                text: token.text,
              },
            ],
          };

        case "blockquote": {
          const panel = parent === "doc" ? alertToPanel(token) : null;
          if (panel) return panel;
          return {
            type: "blockquote",
            content: tokensToAdf(token.tokens, "blockquote"),
          };
        }

        case "hr":
          return { type: "rule" };

        case "table":
          return processTable(token as Tokens.Table);

        case "html": {
          const adfNode = parseAdfTag(token.raw);
          if (adfNode) return adfNode;
          return null;
        }

        default:
          return null;
      }
    })
    .filter(Boolean)
    .flat() as AdfNode[];
}

/** GFM alert markers and the panel type each one stands for. */
const ALERT_PANEL_TYPES: Record<string, string> = {
  CAUTION: "error",
  IMPORTANT: "note",
  NOTE: "info",
  TIP: "success",
  WARNING: "warning",
};

const PANEL_ALERT_MARKERS = Object.fromEntries(
  Object.entries(ALERT_PANEL_TYPES).map(([marker, type]) => [type, marker]),
);

/**
 * Turns a blockquote into a panel when its raw first line is exactly a GFM
 * alert marker and a body follows. Returns null otherwise, so the caller
 * keeps the blockquote. The body is re-lexed from the raw text because the
 * compact form puts it in the marker's own paragraph.
 */
function alertToPanel(token: RelaxedToken): AdfNode | null {
  const lines = (token.raw as string).replace(/\n+$/, "").split("\n");
  const match = /^ {0,3}> ?\[!([A-Z]+)\][ \t]*$/.exec(lines[0]!);
  const panelType = match && ALERT_PANEL_TYPES[match[1]!];
  if (!panelType) return null;
  const body = lines
    .slice(1)
    .map((line) => line.replace(/^ {0,3}> ?/, ""))
    .join("\n");
  if (body.trim() === "") return null;
  const content = tokensToAdf(marked.lexer(body), "blockquote");
  if (content.length === 0) return null;
  return { type: "panel", attrs: { panelType }, content };
}

function createMediaNode(token: Tokens.Image): AdfNode {
  return {
    type: "mediaSingle",
    attrs: {
      layout: "center",
    },
    content: [
      {
        type: "media",
        attrs: {
          type: "external",
          url: token.href,
          alt: token.text || "",
        },
      },
    ],
  };
}

/** A table cell's content, padded to one paragraph when empty: ADF requires at least one node. */
function cellContent(tokens?: RelaxedToken[]): AdfNode[] {
  const content = processParagraph(tokens, "tableCell");
  if (content.length === 0) {
    content.push({
      type: "paragraph",
      content: [
        {
          type: "text",
          // ADF requires at least 1 char
          text: " ",
        },
      ],
    });
  }
  return content;
}

function processTable(token: Tokens.Table): AdfNode {
  const headers = token.header.map((header) => ({
    type: "tableHeader",
    content: cellContent(header.tokens),
  }));

  const rows = token.rows.map((row) => ({
    type: "tableRow",
    content: row.map((cell) => ({
      type: "tableCell",
      content: cellContent(cell.tokens),
    })),
  }));

  const content = [];

  if (headers.length) {
    content.push({
      type: "tableRow",
      content: headers,
    });
  }

  return {
    type: "table",
    content: content.concat(rows),
  };
}

/** Parent nodes whose block content is built here; others (taskItem) take inline content only. */
type Parent = keyof typeof ALLOWED_CONTENT | "taskItem";

/** A run of paragraph tokens: inline text, an image, or block nodes lifted from one `<adf>` tag. */
type Segment =
  | { kind: "inline"; tokens: RelaxedToken[] }
  | { kind: "image"; token: Tokens.Image }
  | { kind: "block"; nodes: AdfNode[] };

/**
 * The node(s) of an `adf_inline` token when they must leave the paragraph: every node is
 * allowed directly in the parent (each parent's set holds block types only). A one-line `<adf>`
 * tag is lexed by marked as a paragraph, but a paragraph cannot hold block nodes. A node the
 * parent does not allow either stays where it is: lifting it would be just as invalid.
 */
function hoistableNodes(token: RelaxedToken, parent: Parent): AdfNode[] | null {
  if (token.type !== "adf_inline" || parent === "taskItem") return null;
  const parsed = parseAdfTag(`<adf>${(token as AdfInlineToken).adfJson}</adf>`);
  const nodes =
    parsed === null ? [] : Array.isArray(parsed) ? parsed : [parsed];
  const allowed = ALLOWED_CONTENT[parent];
  return nodes.length > 0 && nodes.every((n) => allowed.has(n.type))
    ? nodes
    : null;
}

/** Splits paragraph tokens into runs. A tight list item's text arrives as one `text` token holding the rest. */
function segmentParagraph(tokens: RelaxedToken[], parent: Parent): Segment[] {
  const flat = tokens.flatMap((t) =>
    t.type === "text" && t.tokens ? (t.tokens as RelaxedToken[]) : [t],
  );
  const segments: Segment[] = [];
  for (const token of flat) {
    const nodes = hoistableNodes(token, parent);
    const last = segments[segments.length - 1];
    if (nodes) segments.push({ kind: "block", nodes });
    else if (token.type === "image")
      segments.push({ kind: "image", token: token as Tokens.Image });
    else if (last?.kind === "inline") last.tokens.push(token);
    else segments.push({ kind: "inline", tokens: [token] });
  }
  return segments;
}

/** Trims whitespace at the given edge of a paragraph's text; returns null if nothing is left. */
function trimParagraphEdge(
  content: AdfNode[],
  edge: "start" | "end",
): AdfNode[] | null {
  const nodes = [...content];
  const i = edge === "start" ? 0 : nodes.length - 1;
  const node = nodes[i];
  if (node?.type === "text" && typeof node.text === "string") {
    const text =
      edge === "start"
        ? node.text.replace(/^[ \t]+/, "")
        : node.text.replace(/[ \t]+$/, "");
    if (text) nodes[i] = { ...node, text };
    else nodes.splice(i, 1);
  }
  return nodes.length > 0 ? nodes : null;
}

/**
 * Renders runs: text beside a lifted block loses the whitespace on that side. So does text
 * beside an image, except in a table cell, which keeps the space after an image.
 */
function renderSegments(segments: Segment[], parent: Parent): AdfNode[] {
  const trimBesideImage = parent !== "tableCell";
  return segments.flatMap((segment, i): AdfNode[] => {
    if (segment.kind === "block") return segment.nodes;
    if (segment.kind === "image") return [createMediaNode(segment.token)];
    const beside = (kind?: Segment["kind"]) =>
      trimBesideImage && kind === "image";
    let content: AdfNode[] | null = inlineToAdf(segment.tokens, {
      end: i === segments.length - 1 || beside(segments[i + 1]?.kind),
      start: i === 0 || beside(segments[i - 1]?.kind),
    });
    if (segments[i - 1]?.kind === "block")
      content = trimParagraphEdge(content, "start");
    if (content && segments[i + 1]?.kind === "block")
      content = trimParagraphEdge(content, "end");
    return content ? [{ type: "paragraph", content }] : [];
  });
}

function processParagraph(
  tokens?: RelaxedToken[],
  parent: Parent = "doc",
): AdfNode[] {
  if (!tokens) return [];
  return renderSegments(segmentParagraph(tokens, parent), parent);
}

function processListItem(item: RelaxedToken): AdfNode {
  const itemContent: AdfNode[] = [];
  let currentParagraphTokens: RelaxedToken[] = [];

  (item.tokens || []).forEach((token: RelaxedToken) => {
    if (
      token.type === "text" ||
      token.type === "em" ||
      token.type === "strong" ||
      token.type === "del" ||
      token.type === "link" ||
      token.type === "codespan"
    ) {
      currentParagraphTokens.push(token);
    } else {
      if (currentParagraphTokens.length) {
        itemContent.push(
          ...processParagraph(currentParagraphTokens, "listItem"),
        );
        currentParagraphTokens = [];
      }

      if (token.type === "list") {
        // Check if nested list is a task list (all items have task: true)
        const allItemsAreTasks = token.items.every(
          (nestedItem: RelaxedToken) => nestedItem.task,
        );

        if (
          allItemsAreTasks &&
          token.items.some((nestedItem: RelaxedToken) => nestedItem.task)
        ) {
          itemContent.push({
            type: "taskList",
            attrs: { localId: generateLocalId() },
            content: token.items.map((nestedItem: RelaxedToken) =>
              processTaskItem(nestedItem),
            ),
          });
        } else {
          itemContent.push({
            type: token.ordered ? "orderedList" : "bulletList",
            ...(token.ordered && token.start !== "" && token.start !== 1
              ? { attrs: { order: token.start } }
              : {}),
            content: token.items.map((nestedItem: RelaxedToken) =>
              processListItem(nestedItem),
            ),
          });
        }
      } else {
        const processed = tokensToAdf([token], "listItem");
        if (processed.length) {
          itemContent.push(...processed);
        }
      }
    }
  });

  if (currentParagraphTokens.length) {
    itemContent.push(...processParagraph(currentParagraphTokens, "listItem"));
  }

  return {
    type: "listItem",
    content: itemContent,
  };
}

function processTaskItem(item: RelaxedToken): AdfNode {
  const itemContent: AdfNode[] = [];
  let currentParagraphTokens: RelaxedToken[] = [];

  (item.tokens || []).forEach((token: RelaxedToken) => {
    if (
      token.type === "text" ||
      token.type === "em" ||
      token.type === "strong" ||
      token.type === "del" ||
      token.type === "link" ||
      token.type === "codespan"
    ) {
      currentParagraphTokens.push(token);
    } else {
      if (currentParagraphTokens.length) {
        // For task items, content is directly inline text nodes, not wrapped in paragraphs
        itemContent.push(...inlineToAdf(currentParagraphTokens));
        currentParagraphTokens = [];
      }

      if (token.type === "list") {
        // Check if nested list is a task list (all items have task: true)
        const allItemsAreTasks = token.items.every(
          (nestedItem: RelaxedToken) => nestedItem.task,
        );

        if (
          allItemsAreTasks &&
          token.items.some((nestedItem: RelaxedToken) => nestedItem.task)
        ) {
          itemContent.push({
            type: "taskList",
            attrs: { localId: generateLocalId() },
            content: token.items.map((nestedItem: RelaxedToken) =>
              processTaskItem(nestedItem),
            ),
          });
        } else {
          itemContent.push({
            type: token.ordered ? "orderedList" : "bulletList",
            ...(token.ordered && token.start !== "" && token.start !== 1
              ? { attrs: { order: token.start } }
              : {}),
            content: token.items.map((nestedItem: RelaxedToken) =>
              processListItem(nestedItem),
            ),
          });
        }
      } else {
        const processed = tokensToAdf([token], "taskItem");
        if (processed.length) {
          itemContent.push(...processed);
        }
      }
    }
  });

  if (currentParagraphTokens.length) {
    // For task items, content is directly inline text nodes, not wrapped in paragraphs
    itemContent.push(...inlineToAdf(currentParagraphTokens));
  }

  return {
    type: "taskItem",
    attrs: {
      localId: generateLocalId(),
      state: item.checked ? "DONE" : "TODO",
    },
    content: itemContent,
  };
}

function getSafeText(token: RelaxedToken): string {
  if (
    token.tokens?.length === 1 &&
    token.tokens[0] &&
    "text" in token.tokens[0]
  ) {
    return getSafeText(token.tokens[0]);
  }

  if ("text" in token) {
    return token.text
      .replace(/\n$/, "")
      .replace(/\n/g, " ")
      .replace(/[ \t\r\f\v]+/g, " ");
  }

  return "";
}

/** Text nodes lifted verbatim from an `<adf>` tag: never merged with a neighbour. */
const fromAdfTag = new WeakSet<AdfNode>();

/** Appends `mark` unless a mark of that type is already present. */
function withMark(marks: AdfMark[], mark: AdfMark): AdfMark[] {
  return marks.some((m) => m.type === mark.type) ? marks : [...marks, mark];
}

/** A text node, omitting `marks` when there are none; code keeps only `link` beside it. */
function textNode(text: string, marks: AdfMark[]): AdfNode {
  const kept = marks.some((m) => m.type === "code")
    ? marks.filter((m) => m.type === "link" || m.type === "code")
    : marks;
  return kept.length > 0
    ? { type: "text", text, marks: kept }
    : { type: "text", text };
}

/**
 * Resolves a single inline token to ADF node(s), accumulating marks from the
 * outermost to the innermost as it recurses into emphasis and link spans.
 *
 * - adf_inline tokens are parsed and emitted as their ADF node(s) directly,
 *   with no marks applied.
 * - em/strong/del/link tokens recurse into their children, adding their mark.
 * - codespan, escape and text tokens become one text node carrying the marks.
 */
function resolveInlineToken(
  token: RelaxedToken,
  marks: AdfMark[] = [],
): AdfNode[] {
  switch (token.type) {
    case "adf_inline": {
      const node = parseAdfTag(
        `<adf>${(token as AdfInlineToken).adfJson}</adf>`,
      );
      if (!node) return [];
      const nodes = Array.isArray(node) ? node : [node];
      nodes.forEach((n) => fromAdfTag.add(n));
      return nodes;
    }
    case "em":
    case "strong":
    case "del":
    case "link": {
      const mark: AdfMark =
        token.type === "link"
          ? { type: "link", attrs: { href: (token as Tokens.Link).href } }
          : { type: token.type === "del" ? "strike" : token.type };
      const accumulated = withMark(marks, mark);
      if (!token.tokens?.length)
        return [textNode(getSafeText(token), accumulated)];
      return token.tokens.flatMap((t) => resolveInlineToken(t, accumulated));
    }
    case "codespan":
      return [textNode(getSafeText(token), withMark(marks, { type: "code" }))];
    case "escape":
      return [textNode((token as Tokens.Escape).text, marks)];
    case "br":
      return [{ type: "hardBreak" }];
    case "text":
      if (token.tokens) {
        return token.tokens.flatMap((t) => resolveInlineToken(t, marks));
      }
      return [textNode(getSafeText(token), marks)];
    default:
      return [];
  }
}

/** True when two mark lists are identical, in order. */
function sameMarks(a?: AdfMark[], b?: AdfMark[]): boolean {
  return JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
}

/**
 * Converts inline tokens to ADF. Adjacent text nodes with the same marks are
 * merged, so text split by escapes (`a\*b`) comes back as one node; nodes from
 * an `<adf>` tag are kept as written.
 */
function inlineToAdf(
  tokens?: RelaxedToken[],
  edges = { end: true, start: true },
): AdfNode[] {
  if (!tokens) return [];
  const out: AdfNode[] = [];
  for (const node of tokens.flatMap((t) => resolveInlineToken(t))) {
    if (node.type === "text" && !node.text) continue;
    const last = out[out.length - 1];
    if (
      last?.type === "text" &&
      node.type === "text" &&
      !fromAdfTag.has(last) &&
      !fromAdfTag.has(node) &&
      sameMarks(last.marks, node.marks)
    ) {
      out[out.length - 1] = { ...last, text: `${last.text}${node.text}` };
    } else {
      out.push(node);
    }
  }
  return trimInlineEdges(out, edges);
}

/**
 * Applies CommonMark's whitespace stripping to converted inline content: spaces and tabs at the
 * start and end of the content (when `edges` says so), beside a hard break, and around a soft
 * line break go. Other Unicode spaces stay. Code-marked
 * text and nodes from an `<adf>` tag are kept as written.
 */
function trimInlineEdges(
  nodes: AdfNode[],
  edges: { end: boolean; start: boolean },
): AdfNode[] {
  const plain = (n?: AdfNode) =>
    n?.type === "text" &&
    typeof n.text === "string" &&
    !fromAdfTag.has(n) &&
    !n.marks?.some((m) => m.type === "code");
  const out: AdfNode[] = [];
  nodes.forEach((node, i) => {
    if (!plain(node)) {
      out.push(node);
      return;
    }
    let value = (node.text as string).replace(/[ \t]*\n[ \t]*/g, "\n");
    if ((edges.start && i === 0) || nodes[i - 1]?.type === "hardBreak")
      value = value.replace(/^[ \t]+/, "");
    if (
      (edges.end && i === nodes.length - 1) ||
      nodes[i + 1]?.type === "hardBreak"
    )
      value = value.replace(/[ \t]+$/, "");
    if (value) out.push(value === node.text ? node : { ...node, text: value });
  });
  return out;
}

/** Mark types Markdown can express. */
const MARKDOWN_MARKS = new Set(["code", "em", "link", "strike", "strong"]);

/** Whitespace the parser collapses or trims: any ASCII whitespace but a single space. */
const COLLAPSIBLE_WHITESPACE = /[\t\n\r\f\v]| {2,}/;

/** Escapes applied to text anywhere outside code, in order. */
const TEXT_ESCAPES: [RegExp, string][] = [
  [/[\\*_`~\[|<]/g, "\\$&"],
  [/&(?=[A-Za-z][A-Za-z0-9]*;|#[0-9]+;|#[xX][0-9A-Fa-f]+;)/g, "\\&"],
  [/\b(https?|ftp):(?=\/\/)/gi, "$1\\:"],
  [/\b(www)\.(?=[A-Za-z0-9-])/gi, "$1\\."],
  [/(?<=[A-Za-z0-9._+-])@(?=[A-Za-z0-9_-])/g, "\\@"],
];

/** Escapes for a line's first text: block openers (`#`, `-`, `>`, `1.` …) followed by a space, tab or the end. */
const LINE_START_ESCAPES: [RegExp, string][] = [
  [/^([#\-+=])(?=\1*(?:[ \t]|$))/, "\\$1"],
  [/^>/, "\\>"],
  [/^(\d{1,9})([.)])(?=[ \t]|$)/, "$1\\$2"],
];

/** Wraps a text node in `<adf>`. */
const inlineAdf = (node: AdfNode): string => `<adf>${adfJson(node)}</adf>`;

/**
 * True when a node can't be written as Markdown, judged from the node, its
 * marks and its neighbours.
 */
function needsInlineAdf(
  node: AdfNode,
  prev: AdfNode | undefined,
  next: AdfNode | undefined,
): boolean {
  if (hasDisallowedAttrs(node)) return true;
  if (node.type === "hardBreak") {
    // A break at either edge is dropped; two in a row make a blank line.
    return !prev || !next || next.type === "hardBreak";
  }
  if (node.type !== "text") return true;
  const text = node.text ?? "";
  const marks = node.marks ?? [];
  const types = marks.map((m) => m.type);
  const link = marks.find((m) => m.type === "link");

  if (text === "") return true;
  if (types.some((t) => !MARKDOWN_MARKS.has(t))) return true;
  if (new Set(types).size !== types.length) return true;
  if (marks.some(hasDisallowedAttrs)) return true;
  if (link && types[0] !== "link") return true;
  if (link && /[<>\\\n]/.test(link.attrs!.href as string)) return true;
  if (types.includes("code") && types.some((t) => t !== "code" && t !== "link"))
    return true;
  if (types.includes("code") && (/`/.test(text) || /^ | $/.test(text)))
    return true;

  if (prev?.type === "text" && sameMarks(prev.marks, node.marks)) return true;

  if (COLLAPSIBLE_WHITESPACE.test(text)) return true;
  const lineStart = !prev || prev.type === "hardBreak";
  const lineEnd = !next || next.type === "hardBreak";
  if (lineStart && /^\s/.test(text)) return true;
  if (lineEnd && /\s$/.test(text)) return true;
  if (
    types.some((t) => t === "strong" || t === "em" || t === "strike") &&
    /^\s|\s$/.test(text)
  )
    return true;
  return false;
}

/** Writes `text` with its marks as Markdown, outermost mark first. */
function markedText(
  node: AdfNode,
  lineStart: boolean,
  inTable: boolean,
): string {
  const marks = node.marks ?? [];
  let text = node.text ?? "";
  if (marks.some((m) => m.type === "code")) {
    text = `\`${inTable ? text.replace(/\|/g, "\\|") : text}\``;
  } else {
    for (const [pattern, replacement] of TEXT_ESCAPES) {
      text = text.replace(pattern, replacement);
    }
    if (marks.some((m) => m.type === "link")) text = text.replace(/\]/g, "\\]");
    if (lineStart && marks.length === 0) {
      for (const [pattern, replacement] of LINE_START_ESCAPES) {
        text = text.replace(pattern, replacement);
      }
    }
  }
  for (let i = marks.length - 1; i >= 0; i--) {
    const mark = marks[i]!;
    if (mark.type === "strike") text = `~~${text}~~`;
    if (mark.type === "em") {
      const delimiter = marks[i - 1]?.type === "strong" ? "_" : "*";
      text = `${delimiter}${text}${delimiter}`;
    }
    if (mark.type === "strong") text = `**${text}**`;
    if (mark.type === "link") {
      const href = mark.attrs!.href as string;
      const target =
        /[ ()]/.test(href) || (inTable && href.includes("|"))
          ? `<${href}>`
          : href;
      text = `[${text}](${inTable ? target.replace(/\|/g, "\\|") : target})`;
    }
  }
  return text;
}

/** Punctuation or symbol, per CommonMark's flanking rules. */
const isPunctuation = (ch: string): boolean => /[\p{P}\p{S}]/u.test(ch);

/**
 * True when an emphasis span (`**`, `*`, `_`, `~~`) written beside `before` and
 * `after` would fail to open or close: punctuation just inside a delimiter needs
 * whitespace or punctuation just outside it.
 */
function delimitersBreak(
  piece: string,
  before: string,
  after: string,
): boolean {
  const open = piece.match(/^(\*+|_+|~+)/)?.[1];
  if (!open) return false;
  const close = piece.match(/(\*+|_+|~+)$/)?.[1] ?? "";
  const first = piece[open.length] ?? "";
  const last = piece[piece.length - close.length - 1] ?? "";
  const loose = (ch: string) => ch === "" || /\s/.test(ch) || isPunctuation(ch);
  if (before && before.slice(-1) === open[0]) return true;
  if (after && after[0] === close[0]) return true;
  if (isPunctuation(first) && !loose(before.slice(-1))) return true;
  if (isPunctuation(last) && !loose(after.slice(0, 1))) return true;
  return false;
}

/**
 * Converts an array of inline ADF nodes to a Markdown string. Each node is
 * written as Markdown only when it reads back unchanged; otherwise as inline
 * `<adf>`. The decision uses the node, its marks and its neighbours: the
 * serialiser never parses its own output.
 */
function inlineNodesToMarkdown(nodes?: AdfNode[], inTable = false): string {
  if (!nodes) return "";
  const pieces = nodes.map((node, i) => {
    const prev = nodes[i - 1];
    if (needsInlineAdf(node, prev, nodes[i + 1])) return inlineAdf(node);
    if (node.type === "hardBreak") return "  \n";
    return markedText(node, !prev || prev.type === "hardBreak", inTable);
  });
  // Emphasis delimiters depend on the characters either side, so check each
  // span against its neighbours' final text. Swapping a span for `<adf>` puts
  // punctuation beside its neighbours, which never breaks them.
  for (let i = 0; i < pieces.length; i++) {
    const before = pieces[i - 1] ?? "";
    const after = pieces[i + 1] ?? "";
    if (delimitersBreak(pieces[i]!, before, after))
      pieces[i] = inlineAdf(nodes[i]!);
  }
  // `!` before a link would turn it into an image.
  for (let i = 1; i < pieces.length; i++) {
    // Only an even run of backslashes leaves the `!` unescaped.
    if (
      pieces[i]!.startsWith("[") &&
      /(?:^|[^\\])(?:\\\\)*!$/.test(pieces[i - 1]!)
    ) {
      pieces[i - 1] = `${pieces[i - 1]!.slice(0, -1)}\\!`;
    }
  }
  return pieces.join("");
}

/** A node written as block `<adf>`. */
const blockAdf = (node: AdfNode): string => `<adf>\n${adfJson(node)}\n</adf>`;

const ADF_OPEN = "<adf>";

const LIST_TYPES = new Set(["bulletList", "orderedList"]);

/**
 * The attributes the serialiser writes as Markdown, per node or mark type,
 * with a check for each allowed value. Types not listed allow none.
 */
const MARKDOWN_ATTRS: Record<
  string,
  Record<string, (value: unknown) => boolean>
> = {
  codeBlock: {
    language: (v) => typeof v === "string" && /^[^\s`]+$/.test(v),
  },
  heading: {
    level: (v) =>
      Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 6,
  },
  link: { href: (v) => typeof v === "string" },
  orderedList: { order: (v) => Number.isInteger(v) && (v as number) >= 0 },
  panel: {
    panelType: (v) =>
      typeof v === "string" && Object.hasOwn(PANEL_ALERT_MARKERS, v),
  },
};

/** Attributes a node or mark needs before it can be written as Markdown. */
const REQUIRED_ATTRS: Record<string, string[]> = {
  heading: ["level"],
  link: ["href"],
};

/**
 * True when a node or mark has an attribute Markdown can't hold: any key
 * besides `localId` (which the comparison rule ignores) that isn't in
 * `MARKDOWN_ATTRS` for its type, or whose value fails that check. Also true
 * when a key in `REQUIRED_ATTRS` is missing.
 */
function hasDisallowedAttrs(item: AdfNode | AdfMark): boolean {
  const attrs = item.attrs ?? {};
  const required = Object.hasOwn(REQUIRED_ATTRS, item.type)
    ? REQUIRED_ATTRS[item.type]!
    : [];
  if (required.some((key) => !Object.hasOwn(attrs, key))) return true;
  const allowed = Object.hasOwn(MARKDOWN_ATTRS, item.type)
    ? MARKDOWN_ATTRS[item.type]!
    : {};
  return Object.entries(attrs).some(
    ([key, value]) =>
      key !== "localId" &&
      !(Object.hasOwn(allowed, key) && allowed[key]!(value)),
  );
}

/** True when a paragraph is non-empty and carries no marks or attributes of its own. */
function isPlainParagraph(node: AdfNode): boolean {
  return (
    node.type === "paragraph" &&
    !node.marks?.length &&
    !hasDisallowedAttrs(node) &&
    (node.content?.length ?? 0) > 0
  );
}

/**
 * True when a list reads back as the same list from Markdown: every item is
 * one plain paragraph followed by plain lists, and no two lists of the same
 * type sit side by side inside an item (they would merge into one).
 */
function isPlainList(node: AdfNode): boolean {
  if (node.marks?.length) return false;
  if (hasDisallowedAttrs(node)) return false;
  return (node.content ?? []).every((item) => {
    const [first, ...rest] = item.content ?? [];
    if (
      item.type !== "listItem" ||
      item.marks?.length ||
      hasDisallowedAttrs(item) ||
      !first ||
      !isPlainParagraph(first)
    )
      return false;
    return rest.every(
      (child, i) =>
        LIST_TYPES.has(child.type) &&
        isPlainList(child) &&
        (i === 0 ? true : rest[i - 1]!.type !== child.type),
    );
  });
}

/** Renders a listItem of a plain list with the given indent and prefix (e.g. "- " or "1. "). */
function listItemToMarkdown(
  item: AdfNode,
  indent: number,
  prefix: string,
): string {
  const pad = " ".repeat(indent);
  const lines: string[] = [];
  for (const child of item.content ?? []) {
    if (child.type === "paragraph") {
      lines.push(`${pad}${prefix}${inlineNodesToMarkdown(child.content)}`);
    } else {
      lines.push(blockNodeToMarkdown(child, indent + prefix.length));
    }
  }
  return lines.join("\n");
}

/** True when a code block holds one text node and no attributes other than a Markdown-safe language. */
function isPlainCodeBlock(node: AdfNode): boolean {
  if (node.marks?.length || node.content?.length !== 1) return false;
  const text = node.content[0]!;
  if (
    text.type !== "text" ||
    typeof text.text !== "string" ||
    text.marks?.length
  )
    return false;
  return !hasDisallowedAttrs(node);
}

/**
 * True when a table reads back as the same table from a GFM table: no
 * attributes anywhere, a header row then body rows of equal width, and
 * cells that each hold one plain paragraph without a line break.
 */
function isPlainTable(node: AdfNode): boolean {
  if (hasDisallowedAttrs(node) || node.marks?.length) return false;
  const rows = node.content ?? [];
  const width = rows[0]?.content?.length ?? 0;
  if (rows.length === 0 || width === 0) return false;
  return rows.every((row, r) => {
    if (row.type !== "tableRow" || hasDisallowedAttrs(row)) return false;
    const cells = row.content ?? [];
    return (
      cells.length === width &&
      cells.every((cell) => {
        if (cell.type !== (r === 0 ? "tableHeader" : "tableCell")) return false;
        if (hasDisallowedAttrs(cell)) return false;
        const [only] = cell.content ?? [];
        return (
          cell.content?.length === 1 &&
          isPlainParagraph(only!) &&
          !only!.content!.some((n) => n.type === "hardBreak")
        );
      })
    );
  });
}

/**
 * Whether block `i` is a list of the same type as the block before it.
 * Back-to-back lists of one type would read back as a single list.
 */
function mergesWithPrevious(nodes: AdfNode[], i: number): boolean {
  const prev = nodes[i - 1];
  return (
    !!prev && LIST_TYPES.has(nodes[i]!.type) && prev.type === nodes[i]!.type
  );
}

/**
 * Converts an array of block ADF nodes to Markdown, joining blocks with a
 * blank line.
 */
function blockNodesToMarkdown(
  nodes: AdfNode[],
  indent = 0,
  topLevel = false,
): string {
  return nodes
    .map((node, i) =>
      mergesWithPrevious(nodes, i)
        ? blockAdf(node)
        : blockNodeToMarkdown(node, indent, topLevel),
    )
    .filter((s) => s !== "")
    .join("\n\n");
}

/**
 * Converts a single block ADF node to a Markdown string. Unknown node types
 * fall back to an <adf> passthrough block.
 */
function blockNodeToMarkdown(
  node: AdfNode,
  indent = 0,
  topLevel = false,
): string {
  if (node.marks?.length || hasDisallowedAttrs(node)) return blockAdf(node);
  switch (node.type) {
    case "panel": {
      const panelType = node.attrs?.panelType;
      const marker = Object.hasOwn(PANEL_ALERT_MARKERS, panelType)
        ? PANEL_ALERT_MARKERS[panelType]
        : undefined;
      const content = node.content ?? [];
      if (!topLevel || !marker) return blockAdf(node);
      // Content that needs <adf> would not read back inside the alert.
      const inner = blockNodesToMarkdown(content);
      if (content.length === 0 || inner.includes(ADF_OPEN))
        return blockAdf(node);
      const quoted = inner
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"));
      return [`> [!${marker}]`, ">", ...quoted].join("\n");
    }

    case "heading": {
      const level = node.attrs!.level as number;
      return `${"#".repeat(level)} ${inlineNodesToMarkdown(node.content)}`;
    }

    case "paragraph": {
      if (!node.content?.length) return blockAdf(node);
      const text = inlineNodesToMarkdown(node.content);
      // A paragraph whose rendered text starts with "# " (one or more hashes
      // followed by a space) would be re-parsed as a heading on round-trip.
      // Escape the leading # to prevent that.
      return text.replace(/^(#+) /, "\\$1 ");
    }

    case "blockquote": {
      const inner = blockNodesToMarkdown(node.content ?? []);
      return inner
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n");
    }

    case "bulletList":
      if (!isPlainList(node)) return blockAdf(node);
      return (node.content ?? [])
        .map((item) => listItemToMarkdown(item, indent, "- "))
        .join("\n");

    case "orderedList": {
      if (!isPlainList(node)) return blockAdf(node);
      const start = node.attrs?.order ?? 1;
      return (node.content ?? [])
        .map((item, i) => listItemToMarkdown(item, indent, `${start + i}. `))
        .join("\n");
    }

    case "codeBlock": {
      if (!isPlainCodeBlock(node)) return blockAdf(node);
      // Atlassian does not support nested code block macros, so an extended
      // fence will not arise from Confluence content in practice. This is a
      // defensive measure for content created outside Confluence.
      // Note: markdownToAdf does not preserve fence depth in ADF, so the
      // MD→ADF direction cannot mirror this behavior.
      //
      // Per the CommonMark spec (and marked's implementation), only a line
      // holding nothing but backticks (up to three spaces of indent and
      // trailing spaces or tabs) can close a fenced code block. A backtick
      // sequence embedded mid-line is safe and does not need to be accounted
      // for here.
      const text = node.content?.[0]?.text ?? "";
      const longestBacktickLine = (
        text.match(/^ {0,3}(`+)[ \t]*$/gm) ?? ([] as string[])
      ).reduce((max: number, s: string) => {
        const run = s.match(/`+/)?.[0].length ?? 0;
        return Math.max(max, run);
      }, 0);
      const fenceLength = Math.max(3, longestBacktickLine + 1);
      const fence = "`".repeat(fenceLength);
      const lang = node.attrs?.language ?? "";
      return `${fence}${lang}\n${text}\n${fence}`;
    }

    case "table": {
      if (!isPlainTable(node)) return blockAdf(node);
      const rows = node.content ?? [];
      const output: string[] = [];
      let separatorEmitted = false;
      for (const row of rows) {
        const cells = row.content ?? [];
        const isHeaderRow =
          cells.length > 0 && cells[0]?.type === "tableHeader";
        const cellTexts = cells.map((cell) =>
          inlineNodesToMarkdown(cell.content?.[0]?.content, true),
        );
        output.push(`| ${cellTexts.join(" | ")} |`);
        if (isHeaderRow && !separatorEmitted) {
          output.push(`| ${cells.map(() => "---").join(" | ")} |`);
          separatorEmitted = true;
        }
      }
      return output.join("\n");
    }

    case "rule":
      return "---";

    default:
      return blockAdf(node);
  }
}

/** Options for `adfToMarkdown`. */
export type AdfToMarkdownOptions = {
  /** Receives each safety-net warning. Defaults to `console.warn`. Pass `() => {}` to silence. */
  onWarning?: (warning: SafetyNetWarning) => void;
};

/** A warning raised when the safety net, or a serialiser failure, rewrites a block as `<adf>`. */
export type SafetyNetWarning = {
  /** True when the block count changed, so the culprit may be the block before `index`. */
  alsoCheckPrevious: boolean;
  /** The block's attribute keys (not values). */
  attrKeys: string[];
  /** Top-level block index, or -1 when the safety-net parse failed. */
  index: number;
  /** Human-readable message, including how to report the bug. */
  message: string;
  /** The block's node type, or `undefined` if it has none. */
  nodeType: string | undefined;
};

/**
 * Converts an Atlassian Document Format (ADF) document or node array to
 * GitHub-flavored Markdown.
 *
 * Never throws. Input is assumed to be trusted Atlassian API output. Unknown
 * node types are serialized as <adf> passthrough blocks so they survive the
 * round-trip losslessly. Missing or malformed fields fall back to safe defaults.
 *
 * The output is parsed once, and each block that doesn't render the same as
 * its source is rewritten as `<adf>`. One check is enough because top-level
 * blocks, joined by a blank line, can't change how a neighbour parses:
 * 1. Lists: a following list of the same type is written as `<adf>`
 *    (`mergesWithPrevious`), and text starting a line with whitespace becomes
 *    inline `<adf>` (`needsInlineAdf`), so no block joins a list item.
 * 2. Link reference definitions: text escapes `[` (`TEXT_ESCAPES`).
 * 3. HTML blocks: text escapes `<` (`TEXT_ESCAPES`) and `adfJson` writes it
 *    as `\u003c`, so no HTML block that runs across blank lines can open.
 * 4. Fenced code: the fence is longer than any line that could close it
 *    (`codeBlock` case), and `isPlainCodeBlock` rejects unsafe languages.
 * 5. Block `<adf>`: its JSON is one line, so it ends at the next blank line,
 *    and a list or quote before it can't absorb it.
 * `test/self-contained.test.ts` checks this on random documents.
 */
export function adfToMarkdown(
  adf: AdfDocument | AdfNode[],
  options?: AdfToMarkdownOptions,
): string {
  let nodes: AdfNode[];
  try {
    const content = Array.isArray(adf) ? adf : adf?.content;
    nodes = Array.isArray(content) ? content : [];
  } catch {
    return "";
  }
  const warn = (build: () => SafetyNetWarning): void => {
    try {
      (options?.onWarning ?? defaultOnWarning)(build());
    } catch {
      // A failing handler must not break the conversion.
    }
  };
  const invalid = new Set<number>();
  nodes.forEach((node, i) => {
    if (!isValidBlock(node)) invalid.add(i);
  });
  const results = nodes.map((_, i) =>
    invalid.has(i)
      ? { text: safeBlockAdf(nodes[i]!), threw: false }
      : serialiseTopLevelBlock(nodes, i),
  );
  const blocks = results.map((r) => r.text);
  results.forEach((r, i) => {
    if (invalid.has(i)) warn(() => invalidBlockWarning(nodes, i));
    else if (r.threw) warn(() => blockWarning(nodes, i, "threw", false));
  });
  const { indices, countMismatch, parseThrew } = differingBlocks(
    nodes,
    blocks,
    invalid,
  );
  if (parseThrew) warn(parseFailureWarning);
  indices.forEach((i, n) => {
    blocks[i] = safeBlockAdf(nodes[i]!);
    if (parseThrew) return;
    if (countMismatch) {
      if (n === 0) warn(() => blockWarning(nodes, i, "mismatch", i > 0));
    } else warn(() => blockWarning(nodes, i, "mismatch", false));
  });
  return blocks.filter((s) => s !== "").join("\n\n");
}

/** Where bug reports about safety-net warnings go. */
const ISSUES_URL = "https://meridianenergy.atlassian.net/browse/RPCA";

const REPORT_SENTENCE = `Please report it in Jira project RPCA (${ISSUES_URL}) with a minimal ADF sample, with any sensitive text removed.`;

/** Writes a warning's message to `console.warn`. */
function defaultOnWarning(warning: SafetyNetWarning): void {
  console.warn(warning.message);
}

/** Builds the warning for a block the serialiser threw on or the net rewrote. No page content is included. */
function blockWarning(
  nodes: AdfNode[],
  index: number,
  reason: "mismatch" | "threw",
  alsoCheckPrevious: boolean,
): SafetyNetWarning {
  const block: unknown = nodes[index];
  const nodeType = readNodeType(block);
  const attrKeys = readAttrKeys(block);
  const subject = `block ${index} (${nodeType ?? "(unknown)"})${
    alsoCheckPrevious ? ", or the block before it," : ""
  }`;
  const problem =
    reason === "threw"
      ? "couldn't be converted to Markdown"
      : "didn't round-trip as Markdown";
  const message =
    `marklassian: ${subject} ${problem}, so it was written as <adf>. ` +
    "The output is still lossless, but this is a bug in marklassian. " +
    `To reproduce, convert \`content[${index}]\` of the input on its own, then trim it to the smallest part that still warns. ` +
    REPORT_SENTENCE;
  return { alsoCheckPrevious, attrKeys, index, message, nodeType };
}

/** True when a block is an object with a string `type`. */
function isValidBlock(node: unknown): boolean {
  try {
    return (
      node !== null &&
      typeof node === "object" &&
      typeof (node as { type?: unknown }).type === "string"
    );
  } catch {
    return false;
  }
}

/** Reads a block's type only when it looks like a node type name, so warnings can't carry page content. */
function readNodeType(block: unknown): string | undefined {
  try {
    if (block === null || typeof block !== "object") return undefined;
    const type = (block as { type?: unknown }).type;
    return typeof type === "string" && /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(type)
      ? type
      : undefined;
  } catch {
    return undefined;
  }
}

/** Reads a block's attribute keys defensively. */
function readAttrKeys(block: unknown): string[] {
  try {
    if (block === null || typeof block !== "object") return [];
    const attrs = (block as { attrs?: unknown }).attrs;
    return attrs !== null && typeof attrs === "object"
      ? Object.keys(attrs)
      : [];
  } catch {
    return [];
  }
}

/** Builds the warning for a block that isn't valid ADF. This isn't a library bug, so it doesn't ask for a report. */
function invalidBlockWarning(
  nodes: AdfNode[],
  index: number,
): SafetyNetWarning {
  return {
    alsoCheckPrevious: false,
    attrKeys: readAttrKeys(nodes[index]),
    index,
    message: `marklassian: block ${index} is not valid ADF (it has no node type), so it was written as <adf> unchanged. markdownToAdf will reject it until the source document is fixed.`,
    nodeType: undefined,
  };
}

/** Builds the warning for a safety-net parse that threw. */
function parseFailureWarning(): SafetyNetWarning {
  return {
    alsoCheckPrevious: false,
    attrKeys: [],
    index: -1,
    message: `marklassian: the safety-net parse failed, so every block was written as <adf>. ${REPORT_SENTENCE}`,
    nodeType: undefined,
  };
}

/** Writes a block as `<adf>`, or as an empty string if it can't be serialised. */
function safeBlockAdf(node: AdfNode): string {
  try {
    return blockAdf(node);
  } catch {
    return "";
  }
}

/**
 * Serialises top-level block `i`, as `blockNodesToMarkdown` would. A block
 * whose serialiser throws is written as `<adf>`, and `threw` is set.
 */
function serialiseTopLevelBlock(
  nodes: AdfNode[],
  i: number,
): { text: string; threw: boolean } {
  try {
    const node = nodes[i]!;
    if (mergesWithPrevious(nodes, i))
      return { text: blockAdf(node), threw: false };
    return { text: blockNodeToMarkdown(node, 0, true), threw: false };
  } catch {
    return { text: safeBlockAdf(nodes[i]!), threw: true };
  }
}

/**
 * Parses the joined Markdown once and returns the indices of top-level blocks
 * that don't render the same as the source. Blocks written as `""` produce no
 * output, so only the others are compared, in order. If the block count
 * differs, which the argument above `adfToMarkdown` rules out, every block
 * from the first mismatch to the end differs, and `countMismatch` is set. If
 * the parse throws, every block differs, and `parseThrew` is set.
 */
function differingBlocks(
  nodes: AdfNode[],
  blocks: string[],
  invalid: ReadonlySet<number> = new Set(),
): { indices: number[]; countMismatch: boolean; parseThrew: boolean } {
  const kept = nodes
    .map((_, i) => i)
    .filter((i) => blocks[i] !== "" && !invalid.has(i));
  let parsed: AdfNode[];
  try {
    parsed = markdownToAdf(kept.map((i) => blocks[i]).join("\n\n")).content;
  } catch {
    return { countMismatch: false, indices: kept, parseThrew: true };
  }
  const differs = (k: number): boolean => {
    try {
      return !rendersSame([parsed[k]!], [nodes[kept[k]!]!]);
    } catch {
      return true;
    }
  };
  const positions = kept.map((_, k) => k);
  if (parsed.length === kept.length)
    return {
      countMismatch: false,
      indices: positions.filter(differs).map((k) => kept[k]!),
      parseThrew: false,
    };
  const compared = positions.slice(0, Math.min(parsed.length, kept.length));
  const first = compared.find(differs) ?? compared.length;
  // Extra parsed blocks with every pair matching: the last block made them.
  return {
    countMismatch: true,
    indices: kept.slice(Math.min(first, kept.length - 1)),
    parseThrew: false,
  };
}

export { normaliseForComparison, rendersSame } from "./compare.js";
