import { captureTask, expect, inboxList, openApp, syncBadge, test, uniqueTitle } from './fixtures';

test.use({ workspace: 'capture' });

test('a captured task appears in Inbox and syncs to the server', async ({ page, server }) => {
  const title = uniqueTitle('Buy furnace filter');
  await openApp(page);

  await captureTask(page, title);

  await expect(inboxList(page).getByText(title, { exact: true })).toBeVisible();
  await expect(syncBadge(page)).toHaveAccessibleName(/Synced/);
  await expect.poll(async () => (await server.exportAll()).task.filter((t) => t.title === title).length).toBe(1);
});
