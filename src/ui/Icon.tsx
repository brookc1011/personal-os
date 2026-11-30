export function Icon({ name }: { name: 'tasks' | 'organize' | 'more' | 'plus' }) {
  const paths = {
    tasks: 'm4 7 2 2 4-4M13 7h7M4 15l2 2 4-4m3 2h7',
    organize: 'M3 6h7l2 3h9v11H3ZM3 6V4h7l2 2h7v3',
    more: 'M4 6h16M4 12h16M4 18h16',
    plus: 'M12 5v14M5 12h14',
  };
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}
