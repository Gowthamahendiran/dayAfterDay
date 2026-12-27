export function movePlanExercise<T>(items: readonly T[], index: number, offset: -1 | 1): T[] {
  const destination = index + offset;
  if (!Number.isInteger(index) || index < 0 || index >= items.length || destination < 0 || destination >= items.length) {
    return [...items];
  }
  const reordered = [...items];
  [reordered[index], reordered[destination]] = [reordered[destination], reordered[index]];
  return reordered;
}
