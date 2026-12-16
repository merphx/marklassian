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
const withBadFileSize = (example: AdfDoc): AdfDoc => {
  const copy = structuredClone(example) as AdfDoc;
  const media = (
    copy.content[0] as { content: { attrs: Record<string, unknown> }[] }
  ).content[0];
  if (media) media.attrs.__fileSize = "big";
  return copy;
};

type Malformed = {
  expectedViolations: { message: string; pointer: string }[];
  malformedExample: (example: AdfDoc) => AdfDoc;
};
const malformed: Record<string, Malformed> = {
  "confluence-file-metadata-on-media": {
    expectedViolations: [
      {
        message: "media node: attrs.__fileSize must be number",
        pointer: "/content/0/content/0",
      },
    ],
    malformedExample: withBadFileSize,
  },
  "inline-comment-on-inline-node": {
    expectedViolations: [
      {
        message:
          "emoji node: marks.0 annotation mark: attrs must have required property 'id'",
        pointer: "/content/0/content/0",
      },
    ],
    malformedExample: withoutAnnotationId,
  },
};

test("every known violation has a malformed example", (t) => {
  t.deepEqual(
    KNOWN_VIOLATIONS.map((e) => e.name).sort(),
    Object.keys(malformed).sort(),
  );
});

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

  test(`${entry.name}: a malformed instance is still reported`, (t) => {
    const row = malformed[entry.name];
    t.truthy(row, `no malformed example for ${entry.name}`);
    if (!row) return;
    t.deepEqual(
      adfViolations(row.malformedExample(entry.example)),
      row.expectedViolations,
    );
  });
}

const mediaDoc = (attrs: Record<string, unknown>): AdfDoc => ({
  type: "doc",
  version: 1,
  content: [
    {
      type: "mediaSingle",
      attrs: { layout: "center" },
      content: [
        {
          type: "media",
          attrs: { collection: "c", id: "i", type: "file", ...attrs },
        },
      ],
    },
  ],
});

test("an unlisted __fileOther attribute is still reported by the schema", (t) => {
  t.deepEqual(
    adfViolations(mediaDoc({ __fileName: "a.png", __fileOther: "x" })),
    [
      {
        message:
          "media node: attrs must NOT have additional properties (__fileOther)",
        pointer: "/content/0/content/0",
      },
    ],
  );
});

test("file metadata on a media node does not mutate the input", (t) => {
  const doc = mediaDoc({ __fileMimeType: "image/png", __fileSize: 1 });
  const before = structuredClone(doc);
  const stripped = stripKnownViolations(doc);
  t.deepEqual(doc, before);
  t.deepEqual(stripped.doc, mediaDoc({}));
  t.deepEqual(stripped.violations, []);
});

test("a media node with file metadata in a table cell is accepted", (t) => {
  const media = mediaDoc({
    __fileMimeType: "image/png",
    __fileName: "a.png",
    __fileSize: 1,
  }).content[0];
  const doc: AdfDoc = {
    type: "doc",
    version: 1,
    content: [
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [{ type: "tableCell", content: [media] }],
          },
        ],
      },
    ],
  };
  t.deepEqual(adfViolations(doc), []);
});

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
  const example = KNOWN_VIOLATIONS.find(
    (e) => e.name === "inline-comment-on-inline-node",
  )?.example as AdfDoc;
  const before = structuredClone(example);
  adfViolations(example);
  t.deepEqual(example, before);
  const stripped = stripKnownViolations(example);
  t.deepEqual(example, before);
  t.notDeepEqual(stripped.doc, before);
});

test("file metadata on a mediaInline node is still reported by the schema", (t) => {
  const doc: AdfDoc = {
    type: "doc",
    version: 1,
    content: [
      {
        type: "paragraph",
        content: [
          {
            type: "mediaInline",
            attrs: { __fileSize: 1, collection: "c", id: "i", type: "file" },
          },
        ],
      },
    ],
  };
  t.deepEqual(adfViolations(doc), [
    {
      message:
        "mediaInline node: attrs must NOT have additional properties (__fileSize)",
      pointer: "/content/0/content/0",
    },
  ]);
});

test("a media node with a valid __fileSize but no id is still reported", (t) => {
  t.deepEqual(
    adfViolations({
      type: "doc",
      version: 1,
      content: [
        {
          type: "mediaSingle",
          attrs: { layout: "center" },
          content: [
            {
              type: "media",
              attrs: { __fileSize: 1, collection: "c", type: "file" },
            },
          ],
        },
      ],
    }),
    [
      {
        message: "media node: attrs must have required property 'id'",
        pointer: "/content/0/content/0",
      },
    ],
  );
});
