import anyTest, { type ExecutionContext, type TestFn } from "ava";
import { normaliseForComparison, rendersSame } from "../index";

const test = anyTest as unknown as TestFn<void>;

/** Asserts `rendersSame` is true, and that the normalised forms deep-equal so a failure shows the diff. */
function expectSame(t: ExecutionContext, a: any, b: any): void {
  t.deepEqual(normaliseForComparison(a), normaliseForComparison(b));
  t.true(rendersSame(a, b));
}

/** Asserts `rendersSame` is false, showing both normalised values if it is true. */
function expectDiffer(t: ExecutionContext, a: any, b: any): void {
  const na = normaliseForComparison(a);
  const nb = normaliseForComparison(b);
  t.false(
    rendersSame(a, b),
    `expected these to differ, but both normalise to:\n${JSON.stringify(na)}\nand:\n${JSON.stringify(nb)}`,
  );
}

const doc = (...content: any[]) => ({
  version: 1 as const,
  type: "doc" as const,
  content,
});

test("localId is ignored except on taskList and taskItem", (t) => {
  expectSame(
    t,
    doc({ type: "paragraph", attrs: { localId: "a" }, content: [] }),
    doc({ type: "paragraph", content: [] }),
  );
  expectDiffer(
    t,
    doc({
      type: "taskItem",
      attrs: { localId: "a", state: "TODO" },
      content: [],
    }),
    doc({
      type: "taskItem",
      attrs: { localId: "b", state: "TODO" },
      content: [],
    }),
  );
  expectDiffer(
    t,
    doc({ type: "taskList", attrs: { localId: "a" }, content: [] }),
    doc({ type: "taskList", attrs: { localId: "b" }, content: [] }),
  );
});

test("order 1 equals no order; other orders differ", (t) => {
  const list = (attrs?: object) =>
    doc({ type: "orderedList", ...(attrs ? { attrs } : {}), content: [] });
  expectSame(t, list({ order: 1 }), list());
  expectDiffer(t, list({ order: 0 }), list());
  expectDiffer(t, list({ order: 3 }), list());
});

test("language text equals no language; other languages differ", (t) => {
  const code = (attrs?: object) =>
    doc({
      type: "codeBlock",
      ...(attrs ? { attrs } : {}),
      content: [{ type: "text", text: "x" }],
    });
  expectSame(t, code({ language: "text" }), code());
  expectDiffer(t, code({ language: "js" }), code());
});

test("different text differs", (t) => {
  const p = (text: string) =>
    doc({ type: "paragraph", content: [{ type: "text", text }] });
  expectDiffer(t, p("a"), p("b"));
});

test("accepts node arrays", (t) => {
  expectSame(
    t,
    [{ type: "paragraph", attrs: { localId: "a" } }],
    [{ type: "paragraph" }],
  );
});

test("inputs are not mutated", (t) => {
  const a = doc({ type: "paragraph", attrs: { localId: "a" }, content: [] });
  const copy = JSON.parse(JSON.stringify(a));
  normaliseForComparison(a);
  rendersSame(a, doc());
  t.deepEqual(a, copy);
});

test("malformed nodes do not throw", (t) => {
  t.notThrows(() =>
    rendersSame(
      doc({ attrs: { localId: "a" } }),
      doc({ type: "paragraph", content: "x" }),
    ),
  );
  t.notThrows(() => normaliseForComparison([{ content: "x" } as any]));
});

test("an attrs object emptied by removal is dropped", (t) => {
  expectSame(
    t,
    doc({ type: "paragraph", attrs: { localId: "x" } }),
    doc({ type: "paragraph" }),
  );
  t.deepEqual(
    normaliseForComparison([{ type: "paragraph", attrs: { localId: "x" } }]),
    [{ type: "paragraph" }],
  );
});

test("media attrs starting with __ are ignored", (t) => {
  const bare = {
    type: "media",
    attrs: { id: "a", type: "file", collection: "c" },
  };
  const draft = {
    type: "media",
    attrs: {
      ...bare.attrs,
      __fileName: "a.png",
      __fileMimeType: "image/png",
      __fileSize: 12,
    },
  };
  expectSame(t, doc(bare as any), doc(draft as any));
  t.false(
    rendersSame(
      doc(bare as any),
      doc({ ...draft, attrs: { ...draft.attrs, id: "b" } } as any),
    ),
  );
  t.false(
    rendersSame(
      doc(bare as any),
      doc({ ...draft, attrs: { ...draft.attrs, alt: "x" } } as any),
    ),
  );
});
