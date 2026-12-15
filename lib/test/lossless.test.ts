import anyTest, { type TestFn } from "ava";
import { adfToMarkdown, markdownToAdf } from "../index";
import {
  assertExcludes,
  assertIncludes,
  assertNotStartsWith,
  assertRendersSame,
  assertStartsWith,
} from "./test-helpers.js";
import losslessAttrs from "./fixtures/lossless-attrs.json" with {
  type: "json",
};
import losslessBlocks from "./fixtures/lossless-blocks.json" with {
  type: "json",
};
import losslessInline from "./fixtures/lossless-inline.json" with {
  type: "json",
};

import panels from "./fixtures/panels.json" with { type: "json" };

// Cast avoids TypeScript errors under this project's tsconfig — see core-markdown.test.ts for pattern
const test = anyTest as unknown as TestFn<void>;

const fixtures = {
  "lossless-attrs": losslessAttrs,
  "lossless-blocks": losslessBlocks,
  "lossless-inline": losslessInline,
  panels,
};

for (const [name, doc] of Object.entries(fixtures)) {
  test(`${name} round-trips`, (t) => {
    const markdown = adfToMarkdown(doc as any, {
      onWarning: (w) => t.fail(w.message),
    });
    const back = markdownToAdf(markdown);
    assertRendersSame(t, back, doc as any, markdown);
  });
}

const ADF = "<adf>";

/** Expected Markdown fragment for each block of lossless-inline.json, in order. */
const inlineExpectations: [string, string][] = [
  ["underline", ADF],
  ["textColor", ADF],
  ["backgroundColor", ADF],
  ["subsup", ADF],
  ["annotation", ADF],
  ["code with strong", ADF],
  ["link then code", "[`linked code`](https://example.com)"],
  ["code then link", ADF],
  ["strong em strike", "**_~~x~~_**"],
  ["strong strike em", "**~~*x*~~**"],
  ["em strong strike", "***~~x~~***"],
  ["em strike strong", "*~~**x**~~*"],
  ["strike strong em", "~~**_x_**~~"],
  ["strike em strong", "~~***x***~~"],
  ["strong em", "**_strong em_**"],
  ["em strong", "***em strong***"],
  ["link inside strong", ADF],
  ["strong inside link", "[**bold in link**](https://example.com)"],
  ["adjacent plain text", "one<adf>"],
  ["adjacent bold text", "**one**<adf>"],
  ["double space", ADF],
  ["tab", ADF],
  ["newline", ADF],
  ["leading space", ADF],
  ["trailing space", ADF],
  ["space after hardBreak", "line  \n<adf>"],
  ["less-than", "a \\<b> tag"],
  ["entities", "fish \\&amp; chips \\&#123;"],
  ["autolinks", "https\\://example.com and www\\.example.com"],
  ["email", "me\\@example.com"],
  ["heading", "\\# not a heading"],
  ["dash", "\\- not a list"],
  ["plus", "\\+ not a list"],
  ["star", "\\* not a list"],
  ["quote", "\\> not a quote"],
  ["setext", "\\==="],
  ["ordered dot", "12\\. not ordered"],
  ["ordered paren", "3\\) not ordered"],
  ["dash after hardBreak", "  \n\\- not a list"],
  ["ordered after hardBreak", "  \n1\\. not ordered"],
  ["tilde fence", "\\~\\~\\~ not a fence"],
  ["struck tilde fence", "~~\\~\\~\\~ struck~~"],
  ["strong edge space", '<adf>{"type":"text","text":" edge"'],
  ["em edge space", '<adf>{"type":"text","text":"edge "'],
  ["strike edge space", '<adf>{"type":"text","text":" edge "'],
  ["href with space", "[spaced href](<https://example.com/a b>)"],
  ["href with parens", "[paren href](<https://example.com/a_(b)>)"],
  ["href with angle brackets", ADF],
  ["escaped backslash before link", "end \\\\\\![link](https://example.com)"],
  ["href with &amp;", "[amp href](https://example.com/?a=1&amp;b=2)"],
  ["href with &lt;", "[lt href](https://example.com/&lt;x)"],
  ["mailto and xmpp", "mailto:a\\@b.co or xmpp:a\\@b.co"],
  ["plain marks", "plain **bold** *italic* [link](https://example.com) `code`"],
  ["table pipes", "| a\\|b |\n| --- |\n| `c\\|d` |"],
];

const inlineBlocks = adfToMarkdown(losslessInline as any).split("\n\n");

test("lossless-inline has one expectation per block", (t) => {
  t.is(inlineBlocks.length, inlineExpectations.length);
});

inlineExpectations.forEach(([name, expected], i) => {
  test(`inline: ${name}`, (t) => {
    assertIncludes(t, inlineBlocks[i], expected);
  });
});

test("plain marks come out without <adf>", (t) => {
  assertExcludes(t, inlineBlocks[inlineExpectations.length - 2]!, ADF);
});

const BLOCK_ADF = "<adf>\n";

/** Expected Markdown fragment for each block of lossless-blocks.json, in order. */
const blockExpectations: [string, string][] = [
  ["aligned paragraph", BLOCK_ADF],
  ["indented heading", BLOCK_ADF],
  ["rich list item", BLOCK_ADF],
  ["list item with two paragraphs", BLOCK_ADF],
  ["first list", BLOCK_ADF],
  ["second list", BLOCK_ADF],
  ["ordered first", "1. a"],
  ["ordered second", BLOCK_ADF],
  ["task list", BLOCK_ADF],
  ["media single", BLOCK_ADF],
  ["media group", BLOCK_ADF],
  ["table with attrs", BLOCK_ADF],
  ["table with cell attrs", BLOCK_ADF],
  ["table with rich cell", BLOCK_ADF],
  ["empty paragraph", BLOCK_ADF],
  ["multi-text code block", BLOCK_ADF],
  ["plain table", "| h1 | h2 |\n| --- | --- |\n| a | b |"],
  ["plain bullet list", "- x\n  1. nested\n- y"],
  ["plain ordered list", "3. one\n4. two"],
  ["plain code block", "```ts\nlet a = 1;\n```"],
  ["table with only localIds", "| h |\n| --- |\n| c |"],
  ["sep 1", "sep"],
  ["list item with attrs", BLOCK_ADF],
  ["sep 2", "sep"],
  ["list item paragraph with attrs", BLOCK_ADF],
  ["sep 3", "sep"],
  ["list with other attrs", BLOCK_ADF],
  ["sep 4", "sep"],
  ["list with only localIds", "- local ids"],
  ["code block with empty language", BLOCK_ADF],
  ["stray media", BLOCK_ADF],
];

const blockBlocks = adfToMarkdown(losslessBlocks as any).split("\n\n");

test("lossless-blocks has one expectation per block", (t) => {
  t.is(blockBlocks.length, blockExpectations.length);
});

blockExpectations.forEach(([name, expected], i) => {
  test(`block: ${name}`, (t) => {
    const out = blockBlocks[i]!;
    if (expected === BLOCK_ADF) assertStartsWith(t, out, expected);
    else t.is(out, expected);
  });
});

test("code block ending in a newline round-trips as Markdown", (t) => {
  const doc = {
    version: 1,
    type: "doc",
    content: [
      { type: "codeBlock", content: [{ type: "text", text: "line\n" }] },
    ],
  } as any;
  const markdown = adfToMarkdown(doc);
  assertExcludes(t, markdown, ADF);
  assertRendersSame(t, markdownToAdf(markdown), doc, markdown);
});

for (const text of ["a\n  ```\nb", "a\n   ````  \nb", "a\n```\t\nb"]) {
  test(`code block with an indented or padded backtick line round-trips: ${JSON.stringify(text)}`, (t) => {
    const doc = {
      version: 1,
      type: "doc",
      content: [
        { type: "codeBlock", content: [{ type: "text", text }] },
        { type: "paragraph", content: [{ type: "text", text: "x" }] },
      ],
    } as any;
    const markdown = adfToMarkdown(doc);
    assertExcludes(t, markdown, ADF);
    assertRendersSame(t, markdownToAdf(markdown), doc, markdown);
  });
}

const panelMarkdown = adfToMarkdown(panels as any).split("\n\n");

test("standard panels start with their alert marker", (t) => {
  const markers = ["NOTE", "IMPORTANT", "TIP", "WARNING", "CAUTION"];
  markers.forEach((m, i) => {
    assertStartsWith(t, panelMarkdown[i]!, `> [!${m}]`);
  });
});

test("custom-coloured panel is written as <adf>", (t) => {
  assertStartsWith(
    t,
    adfToMarkdown({
      ...panels,
      content: [panels.content[5]],
    } as any),
    ADF,
  );
});

test("panel holding a list stays an alert", (t) => {
  const md = adfToMarkdown({ ...panels, content: [panels.content[6]] } as any);
  assertStartsWith(t, md, "> [!NOTE]");
});

const warningPanel = (t: any, md: string) => {
  const doc = markdownToAdf(md);
  t.is(doc.content[0]!.type, "panel");
  t.is(doc.content[0]!.attrs!.panelType, "warning");
  t.is(doc.content[0]!.content![0]!.content![0]!.text, "Body");
};

test("compact alert parses to a panel", (t) => {
  warningPanel(t, "> [!WARNING]\n> Body");
});

test("spaced alert parses to a panel", (t) => {
  warningPanel(t, "> [!WARNING]\n>\n> Body");
});

test("alert marker with no body stays a blockquote", (t) => {
  t.is(markdownToAdf("> [!NOTE]").content[0]!.type, "blockquote");
});

test("escaped alert marker stays a blockquote", (t) => {
  t.is(markdownToAdf("> \\[!NOTE]\n> x").content[0]!.type, "blockquote");
});

test("alert inside a list item stays a blockquote", (t) => {
  const doc = markdownToAdf("- item\n\n  > [!NOTE]\n  > x");
  const item = doc.content[0]!.content![0]!;
  t.true(item.content!.some((n) => n.type === "blockquote"));
  assertExcludes(t, JSON.stringify(doc), '"panel"');
});

test("<adf> blockquote with marker text stays a blockquote", (t) => {
  const doc = {
    version: 1,
    type: "doc",
    content: [
      {
        type: "blockquote",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "[!NOTE]" }] },
          { type: "paragraph", content: [{ type: "text", text: "x" }] },
        ],
      },
    ],
  } as any;
  const md = adfToMarkdown(doc);
  assertRendersSame(t, markdownToAdf(md), doc, md);
  t.is(markdownToAdf(md).content[0]!.type, "blockquote");
});

const text = (t: string) => ({ type: "text", text: t });
const para = (t: string) => ({ type: "paragraph", content: [text(t)] });
const doc = (...content: any[]) => ({ type: "doc", version: 1, content });

/** Asserts that `input` round-trips and that its Markdown contains `<adf>`; returns the Markdown. */
function assertNetCatches(t: any, input: any): string {
  const markdown = adfToMarkdown(input);
  assertRendersSame(t, markdownToAdf(markdown), input, markdown);
  assertIncludes(t, markdown, ADF);
  return markdown;
}

/** Asserts that `input` round-trips, that its Markdown contains `<adf>`, and that stage 1 made that call without a warning. */
function assertStageOneFallback(t: any, input: any): string {
  const markdown = adfToMarkdown(input, {
    onWarning: (w) => t.fail(w.message),
  });
  assertRendersSame(t, markdownToAdf(markdown), input, markdown);
  assertIncludes(t, markdown, ADF);
  return markdown;
}

test("paragraph with an unknown attribute falls back to <adf> in stage 1", (t) => {
  assertStageOneFallback(
    t,
    doc(para("before"), { ...para("odd"), attrs: { foo: 1 } }, para("after")),
  );
});

test("rule with an unknown attribute falls back to <adf> in stage 1", (t) => {
  assertStageOneFallback(t, doc(para("a"), { type: "rule", attrs: { x: 1 } }));
});

test("safety net: heading ending in ' #' keeps its hash", (t) => {
  const md = assertNetCatches(
    t,
    doc({ type: "heading", attrs: { level: 2 }, content: [text("C #")] }),
  );
  assertNotStartsWith(t, md, "## ");
});

test("panel with panelType 'constructor' falls back to <adf> in stage 1", (t) => {
  assertStageOneFallback(
    t,
    doc({
      type: "panel",
      attrs: { panelType: "constructor" },
      content: [para("x")],
    }),
  );
});

test("only the block with an unknown attribute becomes <adf>", (t) => {
  const md = adfToMarkdown(
    doc(para("keep me"), { ...para("odd"), attrs: { foo: 1 } }) as any,
  );
  assertStartsWith(t, md, "keep me\n\n<adf>");
});

test("array input with an unknown attribute round-trips as document content", (t) => {
  const input = [para("a"), { type: "rule", attrs: { x: 1 } }];
  const md = adfToMarkdown(input as any);
  assertIncludes(t, md, ADF);
  assertRendersSame(t, markdownToAdf(md), doc(...input) as any, md);
});

test("safety net: invalid ADF never throws", (t) => {
  const inputs: any[] = [
    doc({ content: [text("no type")] }),
    doc({ type: "paragraph", content: "x" }),
    doc(null, { type: "paragraph", content: [null] }),
    doc({ type: "bulletList", content: [{ type: "listItem", content: "x" }] }),
    doc({ type: "heading", attrs: null, content: [{ type: "text" }] }),
    { type: "doc", content: "x" },
    [undefined],
    {} as any,
  ];
  for (const input of inputs) {
    t.notThrows(() => t.is(typeof adfToMarkdown(input), "string"));
  }
});

test("safety net: 500 blocks convert in under 2 seconds", (t) => {
  const blocks = Array.from({ length: 500 }, (_, i) =>
    i % 10 === 0
      ? { ...para(`odd ${i}`), attrs: { foo: i } }
      : para(`Paragraph ${i} with **some** text`),
  );
  const input = doc(...blocks);
  adfToMarkdown(input as any);
  const start = performance.now();
  const md = adfToMarkdown(input as any);
  const elapsed = performance.now() - start;
  t.log(`500 blocks: ${elapsed.toFixed(1)} ms`);
  t.true(elapsed < 2000, `${elapsed} ms`);
  assertRendersSame(t, markdownToAdf(md), input as any);
});

test("safety net: an unserialisable block doesn't swap the blocks after it", (t) => {
  // A BigInt attribute makes `adfJson` throw, so the block is written as "".
  const md = adfToMarkdown(
    doc(
      para("a"),
      { ...para("b"), attrs: { foo: 1n } },
      para("c"),
      para("d"),
    ) as any,
  );
  t.is(md, "a\n\nc\n\nd");
});

test("strong carrying only localId is written as Markdown", (t) => {
  const input = doc(para("a"), {
    type: "paragraph",
    content: [
      { ...text("x"), marks: [{ type: "strong", attrs: { localId: "x" } }] },
    ],
  });
  const md = adfToMarkdown(input as any, {
    onWarning: (w) => t.fail(w.message),
  });
  t.is(md, "a\n\n**x**");
  assertRendersSame(t, markdownToAdf(md), input as any, md);
});

test("bulletList with an order attribute is written as <adf>", (t) => {
  const input = doc({
    type: "bulletList",
    attrs: { order: 3 },
    content: [{ type: "listItem", content: [para("x")] }],
  });
  const md = adfToMarkdown(input as any, {
    onWarning: (w) => t.fail(w.message),
  });
  assertStartsWith(t, md, BLOCK_ADF);
  assertRendersSame(t, markdownToAdf(md), input as any, md);
});
