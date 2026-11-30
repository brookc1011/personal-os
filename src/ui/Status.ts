// Display labels only. Stored status values stay unchanged.
export function statusLabel(status: string): string {
  const labels: Record<string, string> = {
    captured: 'In Inbox', ready: 'Ready', planned: 'Planned',
    in_progress: 'In progress', waiting: 'Waiting', someday: 'Someday',
    completed: 'Completed', cancelled: 'Cancelled',
  };
  return labels[status] ?? status.replaceAll('_', ' ');
}
