// Shared settings for the e2e run. Ports differ from day-to-day dev (8787 API, 5180 UI)
// so a test run never talks to, or collides with, servers someone already has open.
export const API_PORT = 8797;
export const UI_PORT = 5190;
export const API_ORIGIN = `http://127.0.0.1:${API_PORT}`;
export const UI_ORIGIN = `http://127.0.0.1:${UI_PORT}`;

// One workspace per spec: the worker gives each email its own Durable Object, so specs
// never see each other's tasks. Every email here is put on the e2e API's allow-list.
export const WORKSPACES = ['capture', 'complete', 'offline', 'conflict'] as const;
export type WorkspaceName = (typeof WORKSPACES)[number];
export const emailFor = (name: WorkspaceName) => `e2e-${name}@example.test`;
