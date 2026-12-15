import anyTest, { type TestFn } from "ava";
import { adfToMarkdown, type SafetyNetWarning } from "../index";
import { assertExcludes, assertIncludes } from "./test-helpers.js";

const test = anyTest as unknown as TestFn<void>;

const text = (s: string) => ({
  type: "paragraph",
  content: [{ type: "text", text: s }],
});
const bad = (attrs?: Record<string, unknown>) =>
  ({ type: "paragraph", content: "x", ...(attrs ? { attrs } : {}) }) as any;
const doc = (...content: any[]) =>
  ({ type: "doc", version: 1, content }) as any;

function collect(adf: any): { out: string; warnings: SafetyNetWarning[] } {
  const warnings: SafetyNetWarning[] = [];
  const out = adfToMarkdown(adf, { onWarning: (w) => warnings.push(w) });
  return { out, warnings };
}

test("serialiser throw warns once, without content", (t) => {
  const { warnings } = collect(doc(text("ok"), bad()));
  t.is(warnings.length, 1);
  const w = warnings[0]!;
  t.is(w.index, 1);
  t.is(w.nodeType, "paragraph");
  t.deepEqual(w.attrKeys, []);
  t.false(w.alsoCheckPrevious);
  assertIncludes(t, w.message, "couldn't be converted to Markdown");
  assertIncludes(t, w.message, "content[1]");
  assertIncludes(t, w.message, "Jira project RPCA");
  assertIncludes(
    t,
    w.message,
    "https://meridianenergy.atlassian.net/browse/RPCA",
  );
  assertExcludes(t, w.message, "ok");
});

test("attribute keys are reported, values are not", (t) => {
  const { warnings } = collect(doc(bad({ secret: "s3cret" })));
  t.deepEqual(warnings[0]!.attrKeys, ["secret"]);
  assertExcludes(t, warnings[0]!.message, "s3cret");
});

test("an invalid block warns once and the others stay Markdown", (t) => {
  const { out, warnings } = collect(doc(text("a"), { x: 1 }, text("b")));
  t.is(warnings.length, 1);
  const w = warnings[0]!;
  t.is(w.index, 1);
  t.is(w.nodeType, undefined);
  t.false(w.alsoCheckPrevious);
  assertIncludes(t, w.message, "block 1 is not valid ADF");
  assertExcludes(t, w.message, "Jira");
  const parts = out.split("\n\n");
  t.is(parts[0], "a");
  t.is(parts[2], "b");
  assertIncludes(t, parts[1]!, "<adf>");
});

test("a null block behaves the same and doesn't throw", (t) => {
  const { out, warnings } = collect(doc(text("a"), null, text("b")));
  t.is(warnings.length, 1);
  t.is(warnings[0]!.index, 1);
  t.deepEqual(warnings[0]!.attrKeys, []);
  assertIncludes(t, out, "a");
  assertIncludes(t, out, "b");
});

test("a throwing handler doesn't make adfToMarkdown throw", (t) => {
  const out = adfToMarkdown(doc(bad()), {
    onWarning: () => {
      throw new Error("x");
    },
  });
  t.is(typeof out, "string");
});

test("the default handler calls console.warn", (t) => {
  const original = console.warn;
  const calls: unknown[][] = [];
  console.warn = (...args: unknown[]) => void calls.push(args);
  t.teardown(() => {
    console.warn = original;
  });
  adfToMarkdown(doc(bad()));
  t.is(calls.length, 1);
  assertIncludes(t, String(calls[0]![0]), "couldn't be converted to Markdown");
});

test("plain documents don't warn", (t) => {
  t.is(collect(doc(text("a"), text("b"))).warnings.length, 0);
});
