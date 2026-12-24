import anyTest, { type TestFn } from "ava";
import { adfToMarkdown, markdownToAdf } from "../index";

const test = anyTest as unknown as TestFn<void>;

const text = (value: string) => ({ type: "text", text: value });

for (const [input, expected] of [
  ["word word ", "word word"],
  [" word word", "word word"],
  ["  word  ", "word"],
  ["word word\t", "word word"],
] as const) {
  test(`paragraph ${JSON.stringify(input)} has no edge whitespace`, (t) => {
    t.deepEqual(markdownToAdf(input).content, [
      { type: "paragraph", content: [text(expected)] },
    ]);
    t.false(adfToMarkdown(markdownToAdf(input)).includes("<adf>"));
  });
}

test("a long line ending in a space has no edge whitespace", (t) => {
  const line = Array.from({ length: 300 }, (_, i) => `w${i}`).join(" ");
  const adf = markdownToAdf(`${line} `);
  t.deepEqual(adf.content, [{ type: "paragraph", content: [text(line)] }]);
  t.false(adfToMarkdown(adf).includes("<adf>"));
});

test("a heading with a trailing space has no edge whitespace", (t) => {
  const adf = markdownToAdf("## Title \n");
  t.deepEqual(adf.content, [
    { type: "heading", attrs: { level: 2 }, content: [text("Title")] },
  ]);
  t.false(adfToMarkdown(adf).includes("<adf>"));
});

test("a list item with trailing space has no edge whitespace", (t) => {
  const md = adfToMarkdown(markdownToAdf("- item \n- other  "));
  t.false(md.includes("<adf>"));
});

test("a table cell has no edge whitespace", (t) => {
  const md = adfToMarkdown(markdownToAdf("| a | b |\n|---|---|\n| x  | y |"));
  t.false(md.includes("<adf>"));
});

test("whitespace before a soft line break is stripped", (t) => {
  const adf = markdownToAdf("one \ntwo");
  t.deepEqual(adf.content, [{ type: "paragraph", content: [text("one two")] }]);
  t.false(adfToMarkdown(adf).includes("<adf>"));
});

test("whitespace beside a hard break is stripped", (t) => {
  const adf = markdownToAdf("one  \n two");
  const p = adf.content[0] as { content: { type: string; text?: string }[] };
  t.deepEqual(
    p.content.map((n) => n.text ?? n.type),
    ["one", "hardBreak", "two"],
  );
});

test("code span edge spaces are kept", (t) => {
  const adf = markdownToAdf("`  a  `");
  t.deepEqual(adf.content, [
    {
      type: "paragraph",
      content: [{ type: "text", text: " a ", marks: [{ type: "code" }] }],
    },
  ]);
});

test("adfToMarkdown still lifts a text node with a trailing space", (t) => {
  const md = adfToMarkdown({
    version: 1,
    type: "doc",
    content: [{ type: "paragraph", content: [text("word word ")] }],
  } as never);
  t.true(md.includes("<adf>"));
});

test("text beside an image loses its edge spaces", (t) => {
  const adf = markdownToAdf("a ![i](u) b");
  const texts = JSON.stringify(adf).match(/"text":"[^"]*"/g);
  t.deepEqual(texts, ['"text":"a"', '"text":"b"']);
  const lifted = adfToMarkdown(adf).match(/<adf>[\s\S]*?<\/adf>/g);
  t.is(lifted?.length, 1);
  t.true(lifted?.[0].includes('"mediaSingle"'));
});

test("a trailing non-breaking space is kept", (t) => {
  t.deepEqual(markdownToAdf("a\u00a0").content, [
    { type: "paragraph", content: [text("a\u00a0")] },
  ]);
});
