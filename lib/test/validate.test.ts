import anyTest, { type TestFn } from "ava";
import {
  type AdfNode,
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
  const found = adfViolations(doc(badItem()));
  t.is(found.length, 1);
  t.is(found[0]?.pointer, "/content/0/content/0");
  t.true(found[0]?.message.includes("listItem"));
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
  t.true(
    adfViolations(bad)
      .map((f) => f.message)
      .join("\n")
      .includes("localId"),
  );
});

test("reports an unknown node type at its parent", (t) => {
  const found = adfViolations(
    doc({ type: "paragraph", content: [{ type: "bogus" }] }),
  );
  t.is(found.length, 1);
  t.is(found[0]?.pointer, "/content/0");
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
  t.true(lines[0]?.startsWith("Invalid ADF:"));
  t.is(lines.filter((l) => l.startsWith("/content/")).length, 10);
  t.is(lines.at(-1), "... and 2 more");
});

test("assertValidAdf does not repeat the prefix when no node localises the failure", (t) => {
  const message = thrownMessage(() => assertValidAdf({ type: "paragraph" }));
  t.true(message.startsWith("Invalid ADF:\n/: "));
  t.is(message.match(/Invalid ADF/g)?.length, 1);
});

const malformed: [string, unknown][] = [
  ["null", null],
  ['"x"', "x"],
  ["{}", {}],
  ["non-array content", { type: "doc", version: 1, content: {} }],
  ["a null child", { type: "doc", version: 1, content: [null] }],
];
for (const [name, input] of malformed) {
  test(`malformed input ${name} returns violations without throwing`, (t) => {
    t.true(adfViolations(input).length > 0);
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

test("accepts a breakout expand directly under doc", (t) => {
  t.deepEqual(adfViolations(doc(expand())), []);
});

test("accepts a breakout codeBlock directly under doc", (t) => {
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

test("rejects a breakout expand inside a layoutColumn with one whole-document violation", (t) => {
  const bad = doc({
    type: "layoutSection",
    content: [
      { type: "layoutColumn", attrs: { width: 50 }, content: [expand()] },
      { type: "layoutColumn", attrs: { width: 50 }, content: [para("y")] },
    ],
  });
  t.is(adfViolations(bad).length, 1);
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
  t.true(adfViolations(bad).length > 0);
});

test("a bad media is reported as a media node at its own pointer", (t) => {
  const bad = doc({
    type: "mediaSingle",
    attrs: { layout: "center" },
    content: [{ type: "media", attrs: { type: "bogus" } }],
  });
  const found = adfViolations(bad);
  t.deepEqual(
    found.map((f) => f.pointer),
    ["/content/0/content/0"],
  );
  t.true(found[0]?.message.startsWith("media node:"));
});
