import { captureTask, expect, inboxList, openApp, syncBadge, test, uniqueTitle } from './fixtures';

test.use({ workspace: 'offline' });

test('a task captured offline waits, then syncs exactly once on reconnect', async ({ page, context, server }) => {
  const title = uniqueTitle('Call the plumber');
  await openApp(page);

  await context.setOffline(true);
  await captureTask(page, title);
  await expect(inboxList(page).getByText(title, { exact: true })).toBeVisible();
  await expect(syncBadge(page)).toHaveAccessibleName(/\b1 to sync\b/);
  expect((await server.exportAll()).task.filter((t) => t.title === title)).toHaveLength(0);

  await context.setOffline(false);
  await expect(syncBadge(page)).toHaveAccessibleName(/Synced/);
  await expect.poll(async () => (await server.exportAll()).task.filter((t) => t.title === title).length).toBe(1);

  // A later sync must not send it again.
  await page.reload();
  await expect(syncBadge(page)).toHaveAccessibleName(/Synced/);
  expect((await server.exportAll()).task.filter((t) => t.title === title)).toHaveLength(1);
});
