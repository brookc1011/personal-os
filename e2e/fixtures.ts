// Test fixtures: each spec runs in a fresh browser context (fresh IndexedDB, so a new
// device) against its own server workspace, chosen with test.use({ workspace: ... }).
import { test as base, expect, type Page } from '@playwright/test';
import { API_ORIGIN, emailFor, type WorkspaceName } from './env';

export interface ExportedTask {
  id: string;
  version: number;
  title: string;
  status: string;
  [field: string]: unknown;
}

export interface ServerExport {
  task: ExportedTask[];
  conflict: { id: string; recordId: string; field: string; resolvedAt: string | null }[];
}

export interface Server {
  email: string;
  /** GET /api/export for this workspace. */
  exportAll(): Promise<ServerExport>;
  /** POST /api/sync for this workspace, as another device. */
  sync(body: unknown): Promise<unknown>;
}

export const test = base.extend<{ workspace: WorkspaceName; server: Server }>({
  workspace: ['capture', { option: true }],

  // The Vite proxy sends one fixed dev identity, so the browser's /api calls are sent
  // straight to the e2e API with this spec's identity instead.
  context: async ({ context, workspace }, use) => {
    const email = emailFor(workspace);
    await context.route('**/api/**', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const response = await route.fetch({
        url: `${API_ORIGIN}${url.pathname}${url.search}`,
        headers: { ...req.headers(), 'x-test-email': email },
        maxRedirects: 0,
      });
      await route.fulfill({ response });
    });
    await use(context);
  },

  server: async ({ request, workspace }, use) => {
    const email = emailFor(workspace);
    const headers = { 'x-test-email': email };
    await use({
      email,
      async exportAll() {
        const res = await request.get(`${API_ORIGIN}/api/export`, { headers });
        expect(res.status()).toBe(200);
        return (await res.json()) as ServerExport;
      },
      async sync(body) {
        const res = await request.post(`${API_ORIGIN}/api/sync`, { headers, data: body });
        expect(res.status()).toBe(200);
        return res.json();
      },
    });
  },
});

export { expect };

/** A title no other run or spec has used, so leftovers can never satisfy an assertion. */
export const uniqueTitle = (label: string) => `${label} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** The header sync badge. Its accessible name carries the sync text ("Synced", "1 to sync"). */
export const syncBadge = (page: Page) => page.getByRole('banner').getByRole('button', { name: /^Sync status:/ });

export async function openApp(page: Page): Promise<void> {
  await page.goto('/');
  await expect(syncBadge(page)).toHaveAccessibleName(/Synced/);
}

export async function captureTask(page: Page, title: string): Promise<void> {
  const box = page.getByRole('textbox', { name: 'Get it out of your head' });
  await box.fill(title);
  await box.press('Enter');
  await expect(box).toHaveValue('');
}

export const inboxList = (page: Page) => page.getByRole('list', { name: 'Inbox' });

