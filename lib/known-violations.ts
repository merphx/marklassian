import { ajv, definitions, describeFirstError } from "./validate.js";
import type { AdfDoc, AdfViolation } from "./validate.js";

export type KnownViolation = {
  example: AdfDoc;
  markType: string;
  name: string;
  nodeTypes: readonly string[];
  reason: string;
};

/**
 * Documents Confluence produces that the vendored schema rejects. `adfViolations` removes these marks
 * before checking, and still checks each removed mark against its own `<markType>_mark` definition.
 */
export const KNOWN_VIOLATIONS: readonly KnownViolation[] = [
  {
    example: {
      type: "doc",
      version: 1,
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "emoji",
              attrs: { shortName: ":smile:" },
              marks: [
                {
                  type: "annotation",
                  attrs: { annotationType: "inlineComment", id: "comment-1" },
                },
              ],
            },
          ],
        },
      ],
    },
    markType: "annotation",
    name: "inline-comment-on-inline-node",
    nodeTypes: ["date", "emoji", "status"],
    reason:
      "Confluence anchors inline comments on inline nodes; the schema allows annotation marks on text only.",
  },
];

type Validator = ReturnType<typeof ajv.compile>;
const markValidators = new Map<string, Validator>();

/** One compiled `<markType>_mark` validator per mark type, compiled on first use. */
function markValidator(markType: string): Validator {
  let v = markValidators.get(markType);
  if (!v) {
    v = ajv.compile({
      $ref: `#/definitions/${markType}_mark`,
      definitions,
    } as object);
    markValidators.set(markType, v);
  }
  return v;
}

/**
 * Returns a deep copy of `doc` without the marks listed in `KNOWN_VIOLATIONS`, plus a violation for each
 * removed mark that fails its own `<markType>_mark` definition. The input is never mutated.
 */
export function stripKnownViolations(doc: unknown): {
  doc: unknown;
  violations: AdfViolation[];
} {
  const copy = structuredClone(doc);
  const violations: AdfViolation[] = [];
  const walk = (node: unknown, pointer: string): void => {
    if (typeof node !== "object" || node === null) return;
    const n = node as { content?: unknown; marks?: unknown; type?: unknown };
    if (typeof n.type === "string" && Array.isArray(n.marks)) {
      const nodeType = n.type;
      const kept: unknown[] = [];
      n.marks.forEach((mark: unknown, i: number) => {
        const markType = (mark as { type?: unknown } | null)?.type;
        const known = KNOWN_VIOLATIONS.find(
          (k) => k.markType === markType && k.nodeTypes.includes(nodeType),
        );
        if (!known) {
          kept.push(mark);
          return;
        }
        const v = markValidator(known.markType);
        if (!v(mark)) {
          const { message, where } = describeFirstError(v.errors ?? []);
          violations.push({
            message: `${nodeType} node: marks.${i} ${known.markType} mark: ${where ? `${where} ` : ""}${message}`,
            pointer,
          });
        }
      });
      if (kept.length === n.marks.length) {
        // nothing removed
      } else if (kept.length === 0) delete n.marks;
      else n.marks = kept;
    }
    if (Array.isArray(n.content))
      n.content.forEach((c, i) => walk(c, `${pointer}/content/${i}`));
  };
  walk(copy, "");
  return { doc: copy, violations };
}
