import anyTest, { type TestFn } from "ava";
import {
  type AdfNode,
  type AdfViolation,
  adfSchemaMessages,
  adfViolations,
  assertValidAdf,
} from "../validate";

const test = anyTest as unknown as TestFn<void>;

const para = (text: string): AdfNode => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});
const doc = (...content: AdfNode[]): AdfNode =>
  ({ type: "doc", version: 1, content }) as AdfNode;
const badPara = (): AdfNode => ({
  type: "paragraph",
  attrs: { bogus: true },
  content: [{ type: "text", text: "x" }],
});
const badItem = (): AdfNode => ({
  type: "bulletList",
  content: [{ type: "listItem", content: [{ type: "text", text: "x" }] }],
});
const thrownMessage = (fn: () => void): string => {
  try {
    fn();
  } catch (e) {
    return (e as Error).message;
  }
  return "";
};

test("returns no violations for a valid document", (t) => {
  t.deepEqual(adfViolations(doc(para("hello"))), []);
});

test("reports a listItem with a text child at its own pointer", (t) => {
  t.deepEqual(adfViolations(doc(badItem())), [
    {
      message:
        "listItem node: content.0 must NOT have additional properties (text)",
      pointer: "/content/0/content/0",
    },
  ]);
});

test("reports a taskItem without localId", (t) => {
  const bad = doc({
    type: "taskList",
    attrs: { localId: "a" },
    content: [
      {
        type: "taskItem",
        attrs: { state: "TODO" },
        content: [{ type: "text", text: "x" }],
      },
    ],
  });
  t.deepEqual(adfViolations(bad), [
    {
      message: "taskItem node: attrs must have required property 'localId'",
      pointer: "/content/0/content/0",
    },
  ]);
});

test("reports an unknown node type at its parent", (t) => {
  t.deepEqual(
    adfViolations(doc({ type: "paragraph", content: [{ type: "bogus" }] })),
    [
      {
        message: "paragraph node: content.0 must have required property 'text'",
        pointer: "/content/0",
      },
    ],
  );
});

test("adfSchemaMessages returns messages only", (t) => {
  const bad = doc({ type: "paragraph", content: [{ type: "bogus" }] });
  t.deepEqual(
    adfSchemaMessages(bad),
    adfViolations(bad).map((v) => v.message),
  );
  t.deepEqual(adfSchemaMessages(doc(para("ok"))), []);
});

test("assertValidAdf does not throw for a valid document", (t) => {
  t.notThrows(() => assertValidAdf(doc(para("ok"))));
});

test("assertValidAdf lists the first 10 violations then a count of the rest", (t) => {
  const bad = doc(
    ...Array.from(
      { length: 12 },
      () => ({ type: "paragraph", content: [{ type: "bogus" }] }) as AdfNode,
    ),
  );
  const lines = thrownMessage(() => assertValidAdf(bad)).split("\n");
  t.deepEqual(lines, [
    "Invalid ADF:",
    ...Array.from(
      { length: 10 },
      (_, i) =>
        `/content/${i}: paragraph node: content.0 must have required property 'text'`,
    ),
    "... and 2 more",
  ]);
});

test("assertValidAdf does not repeat the prefix when no node localises the failure", (t) => {
  const message = thrownMessage(() => assertValidAdf({ type: "paragraph" }));
  t.is(message, "Invalid ADF:\n/: must have required property 'version'");
});

const malformed: [string, unknown, AdfViolation[]][] = [
  ["null", null, [{ message: "must be object", pointer: "/" }]],
  ['"x"', "x", [{ message: "must be object", pointer: "/" }]],
  [
    "{}",
    {},
    [{ message: "must have required property 'version'", pointer: "/" }],
  ],
  [
    "non-array content",
    { type: "doc", version: 1, content: {} },
    [{ message: "doc node: content must be array", pointer: "" }],
  ],
  [
    "a null child",
    { type: "doc", version: 1, content: [null] },
    [{ message: "doc node: content.0 must be object", pointer: "" }],
  ],
];
for (const [name, input, expected] of malformed) {
  test(`malformed input ${name} returns violations without throwing`, (t) => {
    t.deepEqual(adfViolations(input), expected);
  });
}

const breakout = { type: "breakout", attrs: { mode: "wide" } };
const expand = (): AdfNode => ({
  type: "expand",
  attrs: { title: "t" },
  marks: [breakout],
  content: [para("x")],
});
const codeBlock = (): AdfNode => ({
  type: "codeBlock",
  marks: [breakout],
  content: [{ type: "text", text: "x" }],
});
const pointers = (d: AdfNode) => adfViolations(d).map((v) => v.pointer);

test("smoke: accepts a breakout expand directly under doc", (t) => {
  t.deepEqual(adfViolations(doc(expand())), []);
});

test("smoke: accepts a breakout codeBlock directly under doc", (t) => {
  t.deepEqual(adfViolations(doc(codeBlock())), []);
});

test("does not report a breakout expand next to another violation", (t) => {
  t.deepEqual(pointers(doc(expand(), badItem())), ["/content/1/content/0"]);
});

test("does not report a breakout codeBlock next to another violation", (t) => {
  t.deepEqual(pointers(doc(codeBlock(), badItem())), ["/content/1/content/0"]);
});

test("reports only the invalid paragraph beside a breakout expand", (t) => {
  t.deepEqual(pointers(doc(expand(), badPara())), ["/content/1"]);
});

test("reports only the invalid paragraph beside a breakout codeBlock", (t) => {
  t.deepEqual(pointers(doc(codeBlock(), badPara())), ["/content/1"]);
});

test("a breakout expand inside a layoutColumn is reported at the layoutColumn", (t) => {
  const bad = doc({
    type: "layoutSection",
    content: [
      { type: "layoutColumn", attrs: { width: 50 }, content: [expand()] },
      { type: "layoutColumn", attrs: { width: 50 }, content: [para("y")] },
    ],
  });
  t.deepEqual(adfViolations(bad), [
    {
      message:
        "layoutColumn node: content.0 must NOT have additional properties (marks)",
      pointer: "/content/0/content/0",
    },
  ]);
});

test("still rejects a breakout expand inside a table cell", (t) => {
  const bad = doc({
    type: "table",
    content: [
      {
        type: "tableRow",
        content: [{ type: "tableCell", content: [expand()] }],
      },
    ],
  });
  t.deepEqual(adfViolations(bad), [
    {
      message:
        "tableCell node: content.0.type must be equal to one of the allowed values",
      pointer: "/content/0/content/0/content/0",
    },
  ]);
});

test("a bad media is reported as a media node at its own pointer and guards against prefix matching", (t) => {
  const bad = doc({
    type: "mediaSingle",
    attrs: { layout: "center" },
    content: [{ type: "media", attrs: { type: "bogus" } }],
  });
  t.deepEqual(adfViolations(bad), [
    {
      message: "media node: attrs must have required property 'id'",
      pointer: "/content/0/content/0",
    },
  ]);
});
