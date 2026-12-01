import { randomUUID } from 'node:crypto';
import { captureTask, expect, inboxList, openApp, syncBadge, test, uniqueTitle } from './fixtures';

test.use({ workspace: 'conflict' });

test('a title edited on two devices shows a conflict, and "Use this device\'s" wins', async ({ page, context, server }) => {
  const original = uniqueTitle('Book dentist');
  const fromOtherDevice = `${original} (other device)`;
  const fromThisDevice = `${original} (this device)`;

  await openApp(page);
  await captureTask(page, original);
  await expect(syncBadge(page)).toHaveAccessibleName(/Synced/);
  await expect.poll(async () => (await server.exportAll()).task.filter((t) => t.title === original).length).toBe(1);
  const saved = (await server.exportAll()).task.find((t) => t.title === original)!;

  // This device: open the task, go offline, rename it.
  await inboxList(page).getByText(original, { exact: true }).click();
  const detail = page.getByRole('region', { name: 'Task details' });
  await context.setOffline(true);
  await detail.getByRole('textbox', { name: 'Title' }).fill(fromThisDevice);
  await detail.getByRole('button', { name: 'Save' }).click();
  await expect(syncBadge(page)).toHaveAccessibleName(/\b1 to sync\b/);

  // Meanwhile another device renames it on the server.
  const reply = (await server.sync({
    deviceId: 'e2e-other-device',
    since: 0,
    mutations: [{ mutationId: randomUUID(), entity: 'task', id: saved.id, baseVersion: saved.version, changed: { title: fromOtherDevice } }],
  })) as { results: { status: string; conflicts?: string[] }[] };
  expect(reply.results).toEqual([expect.objectContaining({ status: 'applied' })]);
  expect(reply.results[0].conflicts ?? []).toEqual([]);

  // Back online: the server keeps the other device's title and reports the conflict.
  await context.setOffline(false);
  const banner = page.getByRole('group', { name: 'Edit conflict' });
  await expect(banner).toHaveCount(1);
  await expect(banner).toContainText(fromOtherDevice);
  await expect(banner).toContainText(fromThisDevice);

  await banner.getByRole('button', { name: "Use this device's" }).click();
  await expect(banner).toHaveCount(0);
  await expect(syncBadge(page)).toHaveAccessibleName(/Synced/);

  await expect.poll(async () => (await server.exportAll()).task.find((t) => t.id === saved.id)?.title).toBe(fromThisDevice);
  const conflicts = (await server.exportAll()).conflict.filter((c) => c.recordId === saved.id);
  expect(conflicts.length).toBeGreaterThan(0);
  expect(conflicts.filter((c) => !c.resolvedAt)).toEqual([]);
});
