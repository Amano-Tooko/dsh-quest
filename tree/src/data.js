async function jget(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} → HTTP ${r.status}`);
  return r.json();
}

export async function loadAll() {
  const base = import.meta.env.BASE_URL || './';
  const [tree, report, details] = await Promise.all([
    jget(base + 'data/tree-data.json'),
    jget(base + 'data/direction-report.json'),
    jget(base + 'data/quest-details.json'),
  ]);
  return { tree, report, details };
}
