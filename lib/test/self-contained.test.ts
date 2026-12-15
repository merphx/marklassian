/**
 * Property test for the single-check safety net in `adfToMarkdown`. It backs
 * the argument that top-level blocks are self-contained: rewriting one block
 * as `<adf>` can't change how any other block parses.
 */
import anyTest, { type TestFn } from "ava";
import { adfToMarkdown, markdownToAdf, rendersSame } from "../index";
import { assertRendersSame } from "./test-helpers.js";

// Cast avoids TypeScript errors under this project's tsconfig — see core-markdown.test.ts for pattern
const test = anyTest as unknown as TestFn<void>;

type Node = {
  attrs?: Record<string, unknown>;
  content?: Node[];
  text?: string;
  type: string;
};

const SEED = 20261214;
const CASES = 300;

/** Seeded 32-bit PRNG (mulberry32), returning floats in [0, 1). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ADVERSARIAL = [
  "[x]: u",
  "<pre>",
  "<!--",
  "<div>",
  "<script>",
  "<style>",
  "<textarea>",
  "<?x",
  "<!X",
  "<![CDATA[",
  "<span>",
  "x\n<span>\ny",
  "[x]",
  "```",
  " ```",
  "  ```  ",
  "   ````\t",
  "``` ",
  "- ",
  "1. ",
  "    indented",
  "===",
  "---",
  "> [!NOTE]",
  "alpha",
  "beta gamma",
  "delta",
];

/** Builds a random document generator over the given PRNG. */
function generator(random: () => number) {
  const int = (n: number) => Math.floor(random() * n);
  const pick = <T>(xs: readonly T[]): T => xs[int(xs.length)]!;
  const words = () =>
    Array.from({ length: 1 + int(3) }, () => pick(ADVERSARIAL)).join(
      pick([" ", "\n", ""]),
    );
  const text = (): Node => ({ type: "text", text: words() || "x" });
  const paragraph = (): Node => ({ type: "paragraph", content: [text()] });
  const list = (type: "bulletList" | "orderedList"): Node => ({
    type,
    ...(type === "orderedList" ? { attrs: { order: 1 } } : {}),
    content: Array.from({ length: 1 + int(3) }, () => ({
      type: "listItem",
      content: [paragraph()],
    })),
  });
  const cell = (type: string): Node => ({
    type,
    attrs: {},
    content: [paragraph()],
  });
  const kinds: (() => Node | Node[])[] = [
    paragraph,
    () => ({
      type: "heading",
      attrs: { level: 1 + int(6) },
      content: [text()],
    }),
    () => list("bulletList"),
    () => list("orderedList"),
    () => [list("bulletList"), list("bulletList")],
    () => [list("orderedList"), list("orderedList")],
    () => ({
      type: "codeBlock",
      ...(random() < 0.5 ? { attrs: { language: "ts" } } : {}),
      content: [
        {
          type: "text",
          text: Array.from({ length: 1 + int(4) }, () =>
            pick(ADVERSARIAL),
          ).join("\n"),
        },
      ],
    }),
    () => ({ type: "blockquote", content: [paragraph()] }),
    () => ({
      type: "panel",
      attrs: { panelType: pick(["info", "note", "warning"]) },
      content: [paragraph()],
    }),
    () => ({
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [cell("tableHeader"), cell("tableHeader")],
        },
        { type: "tableRow", content: [cell("tableCell"), cell("tableCell")] },
      ],
    }),
    () => ({ type: "rule" }),
    () => ({
      type: "paragraph",
      attrs: { unknownAttribute: "x" },
      content: [text()],
    }),
  ];
  return (): Node[] => {
    const target = 1 + int(8);
    const blocks: Node[] = [];
    while (blocks.length < target) blocks.push(...[pick(kinds)()].flat());
    return blocks.slice(0, 8);
  };
}

const blockAdf = (node: Node): string =>
  `<adf>\n${JSON.stringify(node).replace(/</g, "\\u003c").replace(/\|/g, "\\u007c")}\n</adf>`;

const LISTS = new Set(["bulletList", "orderedList"]);

const random = mulberry32(SEED);
const generate = generator(random);

for (let index = 0; index < CASES; index++) {
  const content = generate();
  const doc = { type: "doc", version: 1, content };

  test(`self-contained blocks: seed ${SEED} case ${index}`, (t) => {
    const noWarn = { onWarning: (w: { message: string }) => t.fail(w.message) };
    const markdown = adfToMarkdown(doc as never, noWarn);
    assertRendersSame(t, markdownToAdf(markdown), doc as never, markdown);

    // Each block on its own, as the serialiser writes it in context.
    const parts = content.map((node, j) =>
      j > 0 && LISTS.has(node.type) && content[j - 1]!.type === node.type
        ? blockAdf(node)
        : adfToMarkdown([node] as never, noWarn),
    );
    // No context effects: the document is exactly its blocks written alone.
    const keptParts = content.map((_, j) => j).filter((j) => parts[j] !== "");
    const expected = keptParts.map((j) => parts[j]).join("\n\n");
    if (markdown !== expected) {
      let prefix = "";
      const differing =
        keptParts.find((j, k) => {
          prefix += (k > 0 ? "\n\n" : "") + parts[j];
          return !markdown.startsWith(prefix);
        }) ?? keptParts.at(-1);
      t.fail(
        `block ${differing} differs from its standalone output\nactual:\n${markdown}\nexpected:\n${expected}`,
      );
    }
    for (let i = 0; i < content.length; i++) {
      const swappedParts = parts.map((p, j) =>
        j === i ? blockAdf(content[j]!) : p,
      );
      const kept = content
        .map((_, j) => j)
        .filter((j) => swappedParts[j] !== "");
      const joined = kept.map((j) => swappedParts[j]).join("\n\n");
      const parsed = markdownToAdf(joined).content as Node[];
      t.is(parsed.length, kept.length, `swapping block ${i}:\n${joined}`);
      kept.forEach((j, k) => {
        if (j === i || parts[j]!.startsWith("<adf>")) return;
        t.true(
          rendersSame([parsed[k]!] as never, [content[j]!] as never),
          `swapping block ${i} changed block ${j}:\n${joined}`,
        );
      });
    }
  });
}
