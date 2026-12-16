import { ajv, definitions, describeFirstError } from "./adf-schema-core.js";
import type { AdfDoc, AdfViolation } from "./validate.js";

type KnownViolationBase = {
  example: AdfDoc;
  name: string;
  nodeTypes: readonly string[];
  reason: string;
};

export type KnownViolation = KnownViolationBase &
  (
    | { attrs: Readonly<Record<string, "number" | "string">>; kind: "attrs" }
    | { kind: "mark"; markType: string }
  );

/**
 * Documents Confluence produces that the vendored schema rejects. `adfViolations` removes these marks
 * and attributes before checking. It still checks each removed mark against its own `<markType>_mark`
 * definition, and each removed attribute against its listed JSON type.
 */
export const KNOWN_VIOLATIONS: readonly KnownViolation[] = [
  {
    attrs: {
      __fileMimeType: "string",
      __fileName: "string",
      __fileSize: "number",
    },
    example: {
      type: "doc",
      version: 1,
      content: [
        {
          type: "mediaSingle",
          attrs: { layout: "center" },
          content: [
            {
              type: "media",
              attrs: {
                __fileMimeType: "image/png",
                __fileName: "example.png",
                __fileSize: 1024,
                collection: "contentId-1",
                id: "00000000-0000-0000-0000-000000000000",
                type: "file",
              },
            },
          ],
        },
      ],
    },
    kind: "attrs",
    name: "confluence-file-metadata-on-media",
    nodeTypes: ["media"],
    reason:
      "Confluence adds file metadata to media nodes when a page is saved through the REST API; the schema doesn't allow these attributes.",
  },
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
    kind: "mark",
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
 * Returns a deep copy of `doc` without the marks and attributes listed in `KNOWN_VIOLATIONS`, plus a
 * violation for each removed mark that fails its own `<markType>_mark` definition and each removed
 * attribute of the wrong JSON type. The input is never mutated.
 */
export function stripKnownViolations(doc: unknown): {
  doc: unknown;
  violations: AdfViolation[];
} {
  const copy = structuredClone(doc);
  const violations: AdfViolation[] = [];
  const walk = (node: unknown, pointer: string): void => {
    if (typeof node !== "object" || node === null) return;
    const n = node as {
      attrs?: unknown;
      content?: unknown;
      marks?: unknown;
      type?: unknown;
    };
    if (
      typeof n.type === "string" &&
      typeof n.attrs === "object" &&
      n.attrs !== null &&
      !Array.isArray(n.attrs)
    ) {
      const nodeType = n.type;
      const attrs = n.attrs as Record<string, unknown>;
      for (const known of KNOWN_VIOLATIONS) {
        if (known.kind !== "attrs" || !known.nodeTypes.includes(nodeType))
          continue;
        for (const [key, type] of Object.entries(known.attrs)) {
          if (!Object.hasOwn(attrs, key)) continue;
          if (typeof attrs[key] !== type)
            violations.push({
              message: `${nodeType} node: attrs.${key} must be ${type}`,
              pointer,
            });
          delete attrs[key];
        }
      }
    }
    if (typeof n.type === "string" && Array.isArray(n.marks)) {
      const nodeType = n.type;
      const kept: unknown[] = [];
      n.marks.forEach((mark: unknown, i: number) => {
        const markType = (mark as { type?: unknown } | null)?.type;
        const known = KNOWN_VIOLATIONS.find(
          (k): k is Extract<KnownViolation, { kind: "mark" }> =>
            k.kind === "mark" &&
            k.markType === markType &&
            k.nodeTypes.includes(nodeType),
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
      if (kept.length === 0) delete n.marks;
      else if (kept.length !== n.marks.length) n.marks = kept;
    }
    if (Array.isArray(n.content))
      n.content.forEach((c, i) => walk(c, `${pointer}/content/${i}`));
  };
  walk(copy, "");
  return { doc: copy, violations };
}
