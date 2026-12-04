// Обход клеток как графа. neighbors(c) → соседи клетки (отсутствующий сосед — undefined/null).

// Связные компоненты клеток по признаку (например, вода). edge — компонента упирается в «ничто» (сосед отсутствует).
export function waterComponents(cells, neighbors, isWater) {
  const seen = new Set(), comps = [];
  for (const c of cells) {
    if (!isWater(c) || seen.has(c)) continue;
    const comp = { cells: [], edge: false }, stack = [c];
    seen.add(c);
    while (stack.length) {
      const x = stack.pop();
      comp.cells.push(x);
      for (const nb of neighbors(x)) {
        if (!nb) { comp.edge = true; continue; }
        if (isWater(nb) && !seen.has(nb)) { seen.add(nb); stack.push(nb); }
      }
    }
    comps.push(comp);
  }
  return comps;
}

// Кратчайший путь (поиск в ширину) от start до ближайшей клетки, где isGoal; идёт только по клеткам, где canEnter.
// Возвращает клетки пути [start, …, цель] или null, если цели не достичь.
export function pathTo(start, neighbors, isGoal, canEnter = () => true) {
  if (isGoal(start)) return [start];
  const prev = new Map([[start, null]]), queue = [start];
  while (queue.length) {
    const x = queue.shift();
    for (const y of neighbors(x)) {
      if (!y || prev.has(y) || !canEnter(y)) continue;
      prev.set(y, x);
      if (isGoal(y)) {
        const path = [];
        for (let p = y; p; p = prev.get(p)) path.unshift(p);
        return path;
      }
      queue.push(y);
    }
  }
  return null;
}
