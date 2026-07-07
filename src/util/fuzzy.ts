function levenshtein(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const distances: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));

  for (let i = 0; i < rows; i++) distances[i]![0] = i;
  for (let j = 0; j < cols; j++) distances[0]![j] = j;

  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      distances[i]![j] = Math.min(
        distances[i - 1]![j]! + 1,
        distances[i]![j - 1]! + 1,
        distances[i - 1]![j - 1]! + cost,
      );
    }
  }

  return distances[a.length]![b.length]!;
}

/**
 * Finds the closest string in `candidates` to `input`, for "did you mean"
 * style error messages. Returns undefined if nothing is close enough to be
 * a plausible typo (as opposed to just a different word).
 */
export function closestMatch(input: string, candidates: string[]): string | undefined {
  if (candidates.length === 0) return undefined;

  let best: string | undefined;
  let bestDistance = Infinity;
  for (const candidate of candidates) {
    const distance = levenshtein(input.toLowerCase(), candidate.toLowerCase());
    if (distance < bestDistance) {
      bestDistance = distance;
      best = candidate;
    }
  }

  const threshold = Math.max(2, Math.ceil(input.length / 3));
  return bestDistance <= threshold ? best : undefined;
}

export function suggestionSuffix(input: string, candidates: string[]): string {
  const match = closestMatch(input, candidates);
  return match ? ` Did you mean "${match}"?` : '';
}
