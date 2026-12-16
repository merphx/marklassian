import anyTest, { type TestFn } from "ava";
import Ajv4 from "ajv-draft-04";
import adfSchema from "../adf-schema.json" with { type: "json" };
import { KNOWN_VIOLATIONS, stripKnownViolations } from "../known-violations.js";
import { type AdfDoc, adfViolations } from "../validate.js";

const test = anyTest as unknown as TestFn<void>;

const Ajv = Ajv4 as unknown as typeof Ajv4.default;
const rawSchema = new Ajv({ strict: false }).compile(adfSchema);

const badPara = {
  type: "paragraph",
  attrs: { bogus: true },
  content: [{ type: "text", text: "x" }],
};
const withoutAnnotationId = (example: AdfDoc): AdfDoc => {
  const copy = structuredClone(example) as AdfDoc;
  const emoji = (copy.content[0] as { content: Record<string, unknown>[] })
    .content[0] as { marks: { attrs: Record<string, unknown> }[] };
  delete emoji.marks[0]?.attrs.id;
  return copy;
};

for (const entry of KNOWN_VIOLATIONS) {
  test(`${entry.name}: the raw schema rejects the example`, (t) => {
    t.false(
      rawSchema(entry.example),
      `entry ${entry.name} is obsolete under this schema: remove it`,
    );
  });

  test(`${entry.name}: the example is accepted`, (t) => {
    t.deepEqual(adfViolations(entry.example), []);
  });

  test(`${entry.name}: an unrelated violation is still reported`, (t) => {
    const doc = {
      ...entry.example,
      content: [...entry.example.content, badPara],
    };
    t.deepEqual(adfViolations(doc), [
      {
        message:
          "paragraph node: attrs must NOT have additional properties (bogus)",
        pointer: "/content/1",
      },
    ]);
  });

  test(`${entry.name}: a malformed mark is still reported`, (t) => {
    t.deepEqual(adfViolations(withoutAnnotationId(entry.example)), [
      {
        message:
          "emoji node: marks.0 annotation mark: attrs must have required property 'id'",
        pointer: "/content/0/content/0",
      },
    ]);
  });
}

const annotation = {
  type: "annotation",
  attrs: { annotationType: "inlineComment", id: "a" },
};
const emoji = (marks: unknown[]) => ({
  type: "emoji",
  attrs: { shortName: ":smile:" },
  marks,
});
const inTable = (inline: unknown): AdfDoc => ({
  type: "doc",
  version: 1,
  content: [
    {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [
            {
              type: "tableCell",
              content: [{ type: "paragraph", content: [inline] }],
            },
          ],
        },
      ],
    },
  ],
});
const cellEmojiPointer = "/content/0/content/0/content/0/content/0/content/0";

test("an annotated emoji in a table cell is accepted", (t) => {
  t.deepEqual(adfViolations(inTable(emoji([annotation]))), []);
});

test("a malformed mark on an emoji in a table cell is reported at its full pointer", (t) => {
  t.deepEqual(
    adfViolations(
      inTable(
        emoji([
          { type: "annotation", attrs: { annotationType: "inlineComment" } },
        ]),
      ),
    ),
    [
      {
        message:
          "emoji node: marks.0 annotation mark: attrs must have required property 'id'",
        pointer: cellEmojiPointer,
      },
    ],
  );
});

test("an annotated mention is still judged by the schema", (t) => {
  const mention = {
    type: "mention",
    attrs: { id: "1" },
    marks: [annotation],
  };
  const doc: AdfDoc = {
    type: "doc",
    version: 1,
    content: [{ type: "paragraph", content: [mention] }],
  };
  t.false(
    rawSchema(doc),
    "schema now allows annotated mentions: pick another node",
  );
  t.deepEqual(adfViolations(doc), [
    {
      message: "mention node: must NOT have additional properties (marks)",
      pointer: "/content/0/content/0",
    },
  ]);
});

test("a malformed mark is reported at its original index", (t) => {
  const doc: AdfDoc = {
    type: "doc",
    version: 1,
    content: [
      {
        type: "paragraph",
        content: [
          emoji([
            { type: "strong" },
            { type: "annotation", attrs: { annotationType: "inlineComment" } },
          ]),
        ],
      },
    ],
  };
  t.deepEqual(adfViolations(doc), [
    {
      message: "emoji node: must NOT have additional properties (marks)",
      pointer: "/content/0/content/0",
    },
    {
      message:
        "emoji node: marks.1 annotation mark: attrs must have required property 'id'",
      pointer: "/content/0/content/0",
    },
  ]);
});

test("adfViolations does not mutate its input", (t) => {
  const example = KNOWN_VIOLATIONS[0]?.example as AdfDoc;
  const before = structuredClone(example);
  adfViolations(example);
  t.deepEqual(example, before);
  const stripped = stripKnownViolations(example);
  t.deepEqual(example, before);
  t.notDeepEqual(stripped.doc, before);
});
