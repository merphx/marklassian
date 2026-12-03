import anyTest, { type TestFn } from "ava";
import { ALLOWED_CONTENT } from "../adf-content";
import {
  allowedContent,
  loadSchema,
} from "../scripts/generate-adf-content.mjs";

const test = anyTest as unknown as TestFn<void>;

test("adf-content.ts matches the installed ADF schema", (t) => {
  const committed = Object.fromEntries(
    Object.entries(ALLOWED_CONTENT).map(([parent, types]) => [
      parent,
      [...types].sort(),
    ]),
  );
  t.deepEqual(
    committed,
    allowedContent(loadSchema().schema),
    "Run `npm run -w lib generate:adf-content` and commit the result",
  );
});
