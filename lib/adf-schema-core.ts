import type { ErrorObject } from "ajv";
import Ajv4 from "ajv-draft-04";
import adfFullSchema from "./adf-schema.json" with { type: "json" };

const Ajv = Ajv4 as unknown as typeof Ajv4.default;
export const ajv = new Ajv({ strict: false });
export const definitions = (
  adfFullSchema as { definitions: Record<string, unknown> }
).definitions;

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

export { adfFullSchema };
