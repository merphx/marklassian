import anyTest, { type TestFn } from "ava";
import { adfToMarkdown, markdownToAdf, rendersSame } from "../index";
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
  "lossless-blocks": losslessBlocks,
  "lossless-inline": losslessInline,
  panels,
};

for (const [name, doc] of Object.entries(fixtures)) {
  test(`${name} round-trips`, (t) => {
    const markdown = adfToMarkdown(doc as any);
    const back = markdownToAdf(markdown);
    t.true(rendersSame(back, doc as any), markdown);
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
    t.true(inlineBlocks[i]?.includes(expected), inlineBlocks[i]);
  });
});

test("plain marks come out without <adf>", (t) => {
  t.false(inlineBlocks[inlineExpectations.length - 2]!.includes(ADF));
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
    t.true(
      expected === BLOCK_ADF ? out.startsWith(expected) : out === expected,
      out,
    );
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
  t.false(markdown.includes(ADF));
  t.true(rendersSame(markdownToAdf(markdown), doc), markdown);
});

const panelMarkdown = adfToMarkdown(panels as any).split("\n\n");

test("standard panels start with their alert marker", (t) => {
  const markers = ["NOTE", "IMPORTANT", "TIP", "WARNING", "CAUTION"];
  markers.forEach((m, i) => {
    t.true(panelMarkdown[i]!.startsWith(`> [!${m}]`), panelMarkdown[i]);
  });
});

test("custom-coloured panel is written as <adf>", (t) => {
  t.true(
    adfToMarkdown({
      ...panels,
      content: [panels.content[5]],
    } as any).startsWith(ADF),
  );
});

test("panel holding a list stays an alert", (t) => {
  const md = adfToMarkdown({ ...panels, content: [panels.content[6]] } as any);
  t.true(md.startsWith("> [!NOTE]"), md);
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
  t.false(JSON.stringify(doc).includes('"panel"'));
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
  t.true(rendersSame(markdownToAdf(md), doc), md);
  t.is(markdownToAdf(md).content[0]!.type, "blockquote");
});
