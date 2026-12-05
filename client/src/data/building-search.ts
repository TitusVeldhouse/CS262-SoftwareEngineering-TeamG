type NamedBuilding = {
  name: string;
};

type RankedBuilding<T> = {
  building: T;
  exact: boolean;
  distance: number;
  originalIndex: number;
};

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function editDistance(left: string, right: string) {
  const distances = Array.from({ length: left.length + 1 }, () =>
    Array<number>(right.length + 1).fill(0),
  );

  for (let row = 0; row <= left.length; row += 1) {
    distances[row][0] = row;
  }
  for (let column = 0; column <= right.length; column += 1) {
    distances[0][column] = column;
  }

  for (let row = 1; row <= left.length; row += 1) {
    for (let column = 1; column <= right.length; column += 1) {
      const substitutionCost =
        left[row - 1] === right[column - 1] ? 0 : 1;
      distances[row][column] = Math.min(
        distances[row - 1][column] + 1,
        distances[row][column - 1] + 1,
        distances[row - 1][column - 1] + substitutionCost,
      );

      if (
        row > 1 &&
        column > 1 &&
        left[row - 1] === right[column - 2] &&
        left[row - 2] === right[column - 1]
      ) {
        distances[row][column] = Math.min(
          distances[row][column],
          distances[row - 2][column - 2] + 1,
        );
      }
    }
  }

  return distances[left.length][right.length];
}

function maxTypoDistance(word: string) {
  if (word.length < 3 || !/[a-z]/.test(word)) return 0;
  if (word.length < 7) return 1;
  return 2;
}

function fuzzyDistance(query: string, haystack: string) {
  const queryWords = query.split(" ");
  const haystackWords = haystack.split(" ");
  let totalDistance = 0;

  for (const queryWord of queryWords) {
    if (haystack.includes(queryWord)) continue;

    const threshold = maxTypoDistance(queryWord);
    if (threshold === 0) return null;

    let bestDistance = threshold + 1;
    for (const haystackWord of haystackWords) {
      const minPrefixLength = Math.max(1, queryWord.length - threshold);
      const maxPrefixLength = Math.min(
        haystackWord.length,
        queryWord.length + threshold,
      );
      for (
        let prefixLength = minPrefixLength;
        prefixLength <= maxPrefixLength;
        prefixLength += 1
      ) {
        const distance = editDistance(
          queryWord,
          haystackWord.slice(0, prefixLength),
        );
        if (distance < bestDistance) bestDistance = distance;
        if (bestDistance === 1) break;
      }
      if (bestDistance === 1) break;
    }

    if (bestDistance > threshold) return null;
    totalDistance += bestDistance;
  }

  return totalDistance;
}

export function searchBuildings<T extends NamedBuilding>(
  buildings: readonly T[],
  query: string,
  aliases: Readonly<Record<string, string>> = {},
): T[] {
  const normalizedQuery = normalize(query);
  if (!normalizedQuery) return [...buildings];

  const queryWords = normalizedQuery.split(" ");
  const ranked: RankedBuilding<T>[] = [];

  buildings.forEach((building, originalIndex) => {
    const haystack = normalize(
      `${building.name} ${aliases[building.name] ?? ""}`,
    );
    const exact = queryWords.every((word) => haystack.includes(word));
    const distance = exact ? 0 : fuzzyDistance(normalizedQuery, haystack);

    if (distance !== null) {
      ranked.push({ building, exact, distance, originalIndex });
    }
  });

  ranked.sort((left, right) => {
    if (left.exact !== right.exact) return left.exact ? -1 : 1;
    if (!left.exact && left.distance !== right.distance) {
      return left.distance - right.distance;
    }
    return left.originalIndex - right.originalIndex;
  });

  return ranked.map(({ building }) => building);
}
