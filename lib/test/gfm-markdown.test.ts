import anyTest, { type TestFn } from "ava";
import { markdownToAdf } from "../index";
import { normalizeAdfForTesting } from "./test-helpers.js";

import taskListAdf from "./fixtures/gfm-task-list.json" with { type: "json" };
import nestedTaskListAdf from "./fixtures/gfm-nested-task-list.json" with {
  type: "json",
};

const test = anyTest as unknown as TestFn<void>;

test(`Can convert GFM task lists`, async (t) => {
  const markdown = `- [ ] Foo bar
- [ ] Baz yo`;

  const adf = await markdownToAdf(markdown);
  const normalizedAdf = normalizeAdfForTesting(adf);
  t.deepEqual(normalizedAdf, taskListAdf);
});

test(`Can convert nested GFM task lists with checked and unchecked items`, async (t) => {
  const markdown = `- [x] Completed task
- [ ] Incomplete task
  - [x] Nested completed
  - [ ] Nested incomplete`;

  const adf = await markdownToAdf(markdown);
  const normalizedAdf = normalizeAdfForTesting(adf);
  t.deepEqual(normalizedAdf, nestedTaskListAdf);
});

test(`Can handle task lists with formatting`, async (t) => {
  const markdown = `- [x] **Bold** task
- [ ] *Italic* task with [link](https://example.com)
- [ ] \`Code\` task`;

  const adf = await markdownToAdf(markdown);
  const normalizedAdf = normalizeAdfForTesting(adf);

  // Check that it's a task list
  t.is(normalizedAdf.content[0].type, "taskList");
  t.is(normalizedAdf.content[0].content.length, 3);

  // Check first item has bold formatting
  const firstItem = normalizedAdf.content[0].content[0];
  t.is(firstItem.attrs.state, "DONE");
  t.is(firstItem.content[0].marks[0].type, "strong");

  // Check second item has italic and link
  const secondItem = normalizedAdf.content[0].content[1];
  t.is(secondItem.attrs.state, "TODO");
  t.truthy(
    secondItem.content.some((node: any) =>
      node.marks?.some((mark: any) => mark.type === "em"),
    ),
  );
  t.truthy(
    secondItem.content.some((node: any) =>
      node.marks?.some((mark: any) => mark.type === "link"),
    ),
  );

  // Check third item has code formatting
  const thirdItem = normalizedAdf.content[0].content[2];
  t.is(thirdItem.attrs.state, "TODO");
  t.truthy(
    thirdItem.content.some((node: any) =>
      node.marks?.some((mark: any) => mark.type === "code"),
    ),
  );
});

test(`Handles mixed regular and task list items correctly`, async (t) => {
  const markdown = `- Regular item
- [ ] Task item
- Another regular item`;

  const adf = await markdownToAdf(markdown);

  // Mixed lists should be treated as regular bullet lists
  const firstContent = adf.content[0];
  t.is(firstContent?.type, "bulletList");
  t.truthy(firstContent?.content);
  t.is(firstContent?.content?.length, 3);

  // All items should be regular list items
  firstContent?.content?.forEach((item: any) => {
    t.is(item.type, "listItem");
  });
});

test("pads empty header cells with an empty paragraph", (t) => {
  const doc = markdownToAdf("| | B |\n|---|---|\n| 1 | 2 |");
  const firstHeader = doc.content[0]?.content?.[0]?.content?.[0];
  t.is(firstHeader?.type, "tableHeader");
  t.deepEqual(firstHeader?.content, [
    // ADF requires at least 1 character in a paragraph
    { type: "paragraph", content: [{ type: "text", text: " " }] },
  ]);
});
