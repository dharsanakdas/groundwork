// One place for chart colours so every chart reads the same way.
export const CHART = {
  ink: '#1f2a33',
  grid: '#e6e2da',
  axis: '#7a8086',
  budget: '#c9d3dc',
  spent: '#2f6690',
  over: '#c2412d',
  status: {
    todo: '#a3acb4',
    in_progress: '#2f6690',
    review: '#7b61a8',
    done: '#3a7d44',
  } as Record<string, string>,
  categories: ['#2f6690', '#d99a1e', '#3a7d44', '#7b61a8', '#c2412d', '#5f7480'],
};

export const monthLabel = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short' });
};
