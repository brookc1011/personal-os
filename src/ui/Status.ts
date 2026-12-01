// Display labels only. Stored status values stay unchanged.
export function statusLabel(status: string): string {
  const labels: Record<string, string> = {
    captured: 'In Inbox', ready: 'Ready', planned: 'Planned',
    in_progress: 'In progress', waiting: 'Waiting', someday: 'Someday',
    completed: 'Completed', cancelled: 'Cancelled',
  };
  return labels[status] ?? status.replaceAll('_', ' ');
}

// Display labels only. Stored energy values stay 'low' | 'medium' | 'high'.
export function energyLabel(energy: string): string {
  const labels: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High' };
  return labels[energy] ?? energy;
}

// Readable names for synced field names, used in the conflict banner.
export function fieldLabel(field: string): string {
  const labels: Record<string, string> = {
    title: 'Title', name: 'Name', notes: 'Notes', status: 'Status', areaId: 'Area',
    projectId: 'Project', energy: 'Energy', estimatedMinutes: 'Estimate (minutes)',
    dueDate: 'Due date', plannedDate: 'Planned date', outcome: 'Outcome',
    targetDate: 'Target date', sortOrder: 'Order', archived: 'Archived', deletedAt: 'Deleted',
  };
  if (labels[field]) return labels[field];
  const words = field.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
