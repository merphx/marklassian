import type { markdownToAdf } from "./index.js";

type AdfDocument = ReturnType<typeof markdownToAdf>;
type AdfNode = AdfDocument["content"][number];

/** Node types whose `localId` carries meaning, so it is kept. */
const LOCAL_ID_KEPT = new Set(["taskItem", "taskList"]);

/** Removes the attributes the comparison rule treats as insignificant from one node's `attrs`. */
function stripAttrs(
  type: unknown,
  attrs: Record<string, unknown>,
): Record<string, unknown> {
  const out = { ...attrs };
  if (!LOCAL_ID_KEPT.has(type as string)) delete out.localId;
  if (type === "orderedList" && out.order === 1) delete out.order;
  if (type === "codeBlock" && out.language === "text") delete out.language;
  if (type === "media") {
    for (const key of Object.keys(out)) {
      if (key.startsWith("__")) delete out[key];
    }
  }
  return out;
}

/** Deep-copies a value, applying the comparison rule to every node-shaped object. */
function normaliseValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normaliseValue);
  if (typeof value !== "object" || value === null) return value;
  const node = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(node)) {
    if (
      key === "attrs" &&
      typeof child === "object" &&
      child !== null &&
      !Array.isArray(child)
    ) {
      const attrs = stripAttrs(node.type, child as Record<string, unknown>);
      if (Object.keys(attrs).length > 0) out.attrs = normaliseValue(attrs);
    } else {
      out[key] = normaliseValue(child);
    }
  }
  return out;
}

/**
 * Returns a deep copy of `doc` under the design's comparison rule: two documents are
 * equal when they deep-equal after removing `localId` on every node except `taskList`
 * and `taskItem`, `order: 1` on `orderedList`, `language: "text"` on `codeBlock`,
 * and attributes whose key starts with `__` on `media`.
 * An `attrs` object left empty by that removal is dropped. Never mutates or throws.
 */
export function normaliseForComparison(
  doc: AdfDocument | AdfNode[],
): AdfDocument | AdfNode[] {
  return normaliseValue(doc) as AdfDocument | AdfNode[];
}

/** True when `a` and `b` are equal under the comparison rule described on {@link normaliseForComparison}. */
export function rendersSame(
  a: AdfDocument | AdfNode[],
  b: AdfDocument | AdfNode[],
): boolean {
  return (
    JSON.stringify(sortKeys(normaliseForComparison(a))) ===
    JSON.stringify(sortKeys(normaliseForComparison(b)))
  );
}

/** Copies a value with object keys sorted, so key order never affects equality. */
function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))
      .map(([k, v]) => [k, sortKeys(v)]),
  );
}
