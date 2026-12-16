/**
 * Ported from ee-tools `packages/atlassian/src/adf/validate.ts`, itself ported from ee-agentic-coding-plugin
 * `src/adf/validate.ts` at commit e6735ddabe77e294ccdecaac4833308684fa9950. `validatorFor` uses the variant
 * rule from ee-agentic-coding-plugin commit 1221ae2. The schema is vendored as `adf-schema.json`
 * (`npm run -w lib generate:adf-schema`), so `@atlaskit/adf-schema` stays a devDependency.
 */
import type { ErrorObject } from "ajv";
import Ajv4 from "ajv-draft-04";
import { stripKnownViolations } from "./known-violations.js";
import adfFullSchema from "./adf-schema.json" with { type: "json" };

export type AdfDoc = { content: unknown[]; type: "doc"; version: 1 };
export type AdfNode = {
  [key: string]: unknown;
  content?: AdfNode[];
  type: string;
};
export type AdfViolation = { message: string; pointer: string };

const MAX_LISTED = 10;

const Ajv = Ajv4 as unknown as typeof Ajv4.default;
export const ajv = new Ajv({ strict: false });
const validateAdfDoc = ajv.compile(adfFullSchema);

type Validator = ReturnType<typeof ajv.compile>;
export const definitions = (
  adfFullSchema as { definitions: Record<string, unknown> }
).definitions;
const nodeValidators = new Map<string, Validator | null>();

/** Variant suffixes the schema appends to a node's base name (e.g. expand_root_only_node). */
const VARIANT_SUFFIXES = [
  "caption",
  "full",
  "root_only",
  "with_alignment",
  "with_font_size",
  "with_indentation",
  "with_marks",
  "with_no_marks",
];

/**
 * Per-node validators from the schema's own `definitions`. A node passes when it matches ANY definition
 * for its type: `<base>_node` or `<base>_<variant>_node`, where `<base>` is the snake-cased type
 * (tableRow -> table_row) or the raw type (the schema keeps some camelCase names, e.g. bodiedExtension,
 * listItem) and `<variant>` is one of VARIANT_SUFFIXES. Variants include root-only forms such as
 * `expand_root_only_node` (a `breakout` mark directly under `doc`). Only listed suffixes count, so
 * `media` never picks up `media_single_node` or `media_group_node`. This is looser than the schema, which
 * allows a root-only variant only at document level. A misplaced root-only node is rejected by its parent's
 * per-node check, at the parent's pointer, or by the whole-document fallback in `adfViolations` when no
 * node fails. Types with no definition (unknown or invented types) have no validator: their
 * parent fails instead, and the whole-document check is the fallback.
 */
function validatorFor(type: string): Validator | null {
  if (nodeValidators.has(type)) return nodeValidators.get(type) ?? null;
  const snake = type.replace(/([A-Z])/g, "_$1").toLowerCase();
  const names = new Set<string>();
  for (const base of new Set([snake, type])) {
    for (const suffix of ["", ...VARIANT_SUFFIXES.map((v) => `_${v}`)]) {
      const name = `${base}${suffix}_node`;
      if (name in definitions) names.add(name);
    }
  }
  const checks = [...names].map((name) =>
    ajv.compile({ $ref: `#/definitions/${name}`, definitions } as object),
  );
  const v =
    checks.length === 0
      ? null
      : checks.length === 1
        ? (checks[0] ?? null)
        : anyOf(checks);
  nodeValidators.set(type, v);
  return v;
}

/** Combines validators: passes when any passes; otherwise exposes the first one's errors. */
function anyOf(checks: Validator[]): Validator {
  const combined = ((n: unknown) => {
    for (const c of checks) if (c(n)) return true;
    combined.errors = checks[0]?.errors ?? null;
    return false;
  }) as unknown as Validator;
  return combined;
}

/** The first concrete schema error (not an anyOf/oneOf/if/$ref wrapper) as a path and message. */
export function describeFirstError(errors: ErrorObject[]): {
  message: string;
  where: string | undefined;
} {
  const e =
    errors.find((x) => !["anyOf", "oneOf", "if", "$ref"].includes(x.keyword)) ??
    errors[0];
  const where = e?.instancePath.split("/").filter(Boolean).join(".");
  const extra =
    e?.keyword === "additionalProperties"
      ? ` (${String((e.params as { additionalProperty?: string }).additionalProperty)})`
      : "";
  return { message: `${e?.message ?? "schema violation"}${extra}`, where };
}

/** First schema complaint in plain words, preferring a concrete keyword over anyOf/oneOf wrappers. */
function firstComplaint(type: string, errors: ErrorObject[]): string {
  const { message, where } = describeFirstError(errors);
  return `${type} node: ${where ? `${where} ` : ""}${message}`;
}

/** Walks bottom-up: a node is reported only when it fails its own definition and no descendant does. */
function deepestFailures(
  n: AdfNode,
  pointer: string,
  out: AdfViolation[],
): boolean {
  if (typeof n !== "object" || n === null || typeof n.type !== "string")
    return false;
  let childFailed = false;
  (Array.isArray(n.content) ? n.content : []).forEach((c, i) => {
    if (deepestFailures(c, `${pointer}/content/${i}`, out)) childFailed = true;
  });
  if (childFailed) return true;
  const v = validatorFor(n.type);
  if (!v || v(n)) return false;
  out.push({ message: firstComplaint(n.type, v.errors ?? []), pointer });
  return true;
}

/**
 * Deepest failing nodes of an ADF document, bottom-up, as JSON Pointers relative to the document root
 * (e.g. `/content/3/content/0`). Empty when the document validates. When the whole-document check fails
 * but no node localises it, returns one violation at the schema's own instance path (`/` for the root).
 */
export function adfViolations(doc: unknown): AdfViolation[] {
  const { doc: stripped, violations: markViolations } =
    stripKnownViolations(doc);
  return [...structuralViolations(stripped), ...markViolations];
}

/** The document-wide check, without the known-violation handling. */
function structuralViolations(doc: unknown): AdfViolation[] {
  if (validateAdfDoc(doc)) return [];
  const found: AdfViolation[] = [];
  deepestFailures(doc as AdfNode, "", found);
  if (found.length > 0) return found;
  const first = (validateAdfDoc.errors ?? [])[0];
  return [
    {
      message: first?.message ?? "schema violation",
      pointer: first?.instancePath || "/",
    },
  ];
}

/** Plain-words schema complaints for an ADF document, as written (no cell padding); empty when it validates. */
export function adfSchemaMessages(doc: unknown): string[] {
  return adfViolations(doc).map((v) => v.message);
}

/**
 * Throws when the document violates the ADF schema. The message starts `Invalid ADF:` and lists at most
 * 10 violations as `<JSON pointer>: <message>`, then `... and N more`. The document is checked as given.
 */
export function assertValidAdf(doc: unknown): asserts doc is AdfDoc {
  const found = adfViolations(doc);
  if (found.length === 0) return;
  const lines = found
    .slice(0, MAX_LISTED)
    .map((v) => `${v.pointer}: ${v.message}`);
  if (found.length > MAX_LISTED)
    lines.push(`... and ${found.length - MAX_LISTED} more`);
  throw new Error(`Invalid ADF:\n${lines.join("\n")}`);
}
