import anyTest, { type TestFn } from "ava";
import { adfToMarkdown, markdownToAdf, rendersSame } from "../index";
import losslessInline from "./fixtures/lossless-inline.json" with {
  type: "json",
};

// Cast avoids TypeScript errors under this project's tsconfig — see core-markdown.test.ts for pattern
const test = anyTest as unknown as TestFn<void>;

const fixtures = {
  "lossless-inline": losslessInline,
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
