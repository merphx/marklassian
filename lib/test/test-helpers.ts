/**
 * Shared test utility functions for marklassian tests.
 */
import type { ExecutionContext } from "ava";
import { normaliseForComparison, rendersSame } from "../compare";
type AdfInput = Parameters<typeof normaliseForComparison>[0];

/**
 * Replaces randomly-generated UUIDs on taskList and taskItem nodes with
 * deterministic IDs so fixtures can be compared with t.deepEqual.
 */
export function normalizeAdfForTesting(adf: any): any {
  const normalized = JSON.parse(JSON.stringify(adf));
  let taskListCounter = 0;
  let taskItemCounter = 0;

  function traverse(node: any) {
    if (node.type === "taskList" && node.attrs?.localId) {
      node.attrs.localId = `test-task-list-id${taskListCounter > 0 ? `-${taskListCounter}` : ""}`;
      taskListCounter++;
    }
    if (node.type === "taskItem" && node.attrs?.localId) {
      taskItemCounter++;
      node.attrs.localId = `test-task-item-id-${taskItemCounter}`;
    }
    if (node.content && Array.isArray(node.content)) {
      node.content.forEach(traverse);
    }
  }

  if (normalized.content) normalized.content.forEach(traverse);
  return normalized;
}

/**
 * Asserts that two ADF values are equal under `rendersSame`'s comparison rule. Compares
 * the normalised values with `t.deepEqual` so a failure prints a structural diff.
 * `deepEqual` gives the diff but is not equivalent to `rendersSame`, which compares
 * `JSON.stringify` of key-sorted values (so it drops `undefined` keys and turns `NaN` and
 * holes into `null`). Both are asserted so the public predicate stays under test.
 */
export function assertRendersSame(
  t: ExecutionContext,
  actual: AdfInput,
  expected: AdfInput,
  markdown?: string,
): void {
  const message = markdown === undefined ? undefined : `Markdown:\n${markdown}`;
  t.deepEqual(
    normaliseForComparison(actual),
    normaliseForComparison(expected),
    message,
  );
  t.true(rendersSame(actual, expected), message);
}

/** Asserts that `actual` contains `expected`, showing both values on failure. */
export function assertIncludes(
  t: ExecutionContext,
  actual: string | undefined,
  expected: string,
): void {
  t.true(
    actual?.includes(expected) === true,
    `expected to include:\n${JSON.stringify(expected)}\nactual:\n${JSON.stringify(actual)}`,
  );
}

/** Asserts that `actual` does not contain `unexpected`, showing both values on failure. */
export function assertExcludes(
  t: ExecutionContext,
  actual: string,
  unexpected: string,
): void {
  t.false(
    actual.includes(unexpected),
    `expected not to include:\n${JSON.stringify(unexpected)}\nactual:\n${JSON.stringify(actual)}`,
  );
}

/** Asserts that `actual` starts with `prefix`, showing both values on failure. */
export function assertStartsWith(
  t: ExecutionContext,
  actual: string,
  prefix: string,
): void {
  t.true(
    actual.startsWith(prefix),
    `expected to start with:\n${JSON.stringify(prefix)}\nactual:\n${JSON.stringify(actual)}`,
  );
}

/** Asserts that `actual` does not start with `prefix`, showing both values on failure. */
export function assertNotStartsWith(
  t: ExecutionContext,
  actual: string,
  prefix: string,
): void {
  t.false(
    actual.startsWith(prefix),
    `expected not to start with:\n${JSON.stringify(prefix)}\nactual:\n${JSON.stringify(actual)}`,
  );
}
