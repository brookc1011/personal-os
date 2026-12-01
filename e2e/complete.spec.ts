import { captureTask, expect, inboxList, openApp, syncBadge, test, uniqueTitle } from './fixtures';

test.use({ workspace: 'complete' });

test('completing a task and pressing Undo restores it', async ({ page, server }) => {
  const title = uniqueTitle('Return library books');
  await openApp(page);
  await captureTask(page, title);
  const row = inboxList(page).getByText(title, { exact: true });
  await expect(row).toBeVisible();

  await page.getByRole('button', { name: `Complete "${title}"` }).click();
  await expect(row).toBeHidden();
  await expect(page.getByRole('button', { name: `Complete "${title}"` })).toHaveCount(0);

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(row).toBeVisible();
  await expect(page.getByRole('button', { name: `Complete "${title}"` })).toBeVisible();

  // The server ends up with the task open again.
  await expect(syncBadge(page)).toHaveAccessibleName(/Synced/);
  await expect
    .poll(async () => (await server.exportAll()).task.filter((t) => t.title === title).map((t) => t.status))
    .toEqual([expect.not.stringMatching(/^completed$/)]);
});
