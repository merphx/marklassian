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
  const { warnings } = collect(doc(text("zq-secret"), bad()));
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
  assertExcludes(t, w.message, "zq-secret");
});

test("attribute keys are reported, values are not", (t) => {
  // Allowed keys, so stage 1 reaches the serialiser and it throws on `content`.
  const { warnings } = collect(
    doc({
      type: "heading",
      attrs: { level: 2, localId: "s3cret" },
      content: "x",
    }),
  );
  t.deepEqual(warnings[0]!.attrKeys, ["level", "localId"]);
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
  t.is(out, "a\n\n<adf>\nnull\n</adf>\n\nb");
});

test("a throwing type getter doesn't make adfToMarkdown throw", (t) => {
  const block = {
    get type(): string {
      throw new Error("boom");
    },
  };
  t.is(typeof collect(doc(text("a"), block)).out, "string");
});

test("an attrs Proxy whose ownKeys throws doesn't make adfToMarkdown throw", (t) => {
  const attrs = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error("boom");
      },
    },
  );
  const { out, warnings } = collect(doc(bad(attrs as any)));
  t.is(typeof out, "string");
  t.is(warnings.length, 1);
  t.deepEqual(warnings[0]!.attrKeys, []);
});

test("a long type is not printed in the message", (t) => {
  // Reads as a paragraph until the serialiser throws, then as a long sentence.
  let thrown = false;
  const block = {
    get content(): never {
      thrown = true;
      throw new Error("boom");
    },
    get type(): string {
      return thrown ? "this is a long sentence holding zq-secret" : "paragraph";
    },
  };
  const { warnings } = collect(doc(block));
  t.is(warnings.length, 1);
  t.is(warnings[0]!.nodeType, undefined);
  assertExcludes(t, warnings[0]!.message, "zq-secret");
  assertIncludes(t, warnings[0]!.message, "(unknown)");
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
