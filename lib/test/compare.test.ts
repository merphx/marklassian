import anyTest, { type TestFn } from "ava";
import { normaliseForComparison, rendersSame } from "../index";

const test = anyTest as unknown as TestFn<void>;

const doc = (...content: any[]) => ({
  version: 1 as const,
  type: "doc" as const,
  content,
});

test("localId is ignored except on taskList and taskItem", (t) => {
  t.true(
    rendersSame(
      doc({ type: "paragraph", attrs: { localId: "a" }, content: [] }),
      doc({ type: "paragraph", content: [] }),
    ),
  );
  t.false(
    rendersSame(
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
    ),
  );
  t.false(
    rendersSame(
      doc({ type: "taskList", attrs: { localId: "a" }, content: [] }),
      doc({ type: "taskList", attrs: { localId: "b" }, content: [] }),
    ),
  );
});

test("order 1 equals no order; other orders differ", (t) => {
  const list = (attrs?: object) =>
    doc({ type: "orderedList", ...(attrs ? { attrs } : {}), content: [] });
  t.true(rendersSame(list({ order: 1 }), list()));
  t.false(rendersSame(list({ order: 0 }), list()));
  t.false(rendersSame(list({ order: 3 }), list()));
});

test("language text equals no language; other languages differ", (t) => {
  const code = (attrs?: object) =>
    doc({
      type: "codeBlock",
      ...(attrs ? { attrs } : {}),
      content: [{ type: "text", text: "x" }],
    });
  t.true(rendersSame(code({ language: "text" }), code()));
  t.false(rendersSame(code({ language: "js" }), code()));
});

test("different text differs", (t) => {
  const p = (text: string) =>
    doc({ type: "paragraph", content: [{ type: "text", text }] });
  t.false(rendersSame(p("a"), p("b")));
});

test("accepts node arrays", (t) => {
  t.true(
    rendersSame(
      [{ type: "paragraph", attrs: { localId: "a" } }],
      [{ type: "paragraph" }],
    ),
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
  t.true(
    rendersSame(
      doc({ type: "paragraph", attrs: { localId: "x" } }),
      doc({ type: "paragraph" }),
    ),
  );
  t.deepEqual(
    normaliseForComparison([{ type: "paragraph", attrs: { localId: "x" } }]),
    [{ type: "paragraph" }],
  );
});
