export interface SearchLine<T> {
  text: string;
  target: T;
}

interface Match<T> {
  target: T;
  start: number;
  end: number;
}

// The iframe also instantiates this factory. Keep it self-contained.
export function createReadingSearch() {
  function searchText(text: string) {
    return text.normalize("NFC").toLowerCase().replace(/\s+/g, " ");
  }

  function findReadingMatches<T>(lines: readonly SearchLine<T>[], query: string): Match<T>[] {
    const needle = searchText(query).trim();
    if (!needle) return [];

    const matches: Match<T>[] = [];
    for (const line of lines) {
      let offset = line.text.indexOf(needle);
      while (offset !== -1) {
        matches.push({ target: line.target, start: offset, end: offset + needle.length });
        offset = line.text.indexOf(needle, offset + needle.length);
      }
    }
    return matches;
  }

  // Only the current hit needs a DOM range. Keep search offsets independent
  // of markup, collapsed whitespace and decomposed Unicode in the source.
  function matchOffsets(raw: string, start: number, end: number): [number, number] {
    if (searchText(raw).length === raw.length && !/\s\s/u.test(raw)) return [start, end];
    let offset = 0;
    let from = 0;
    for (const part of raw.matchAll(/\s+|\P{M}\p{M}*|\p{M}+/gu)) {
      const next = offset + searchText(part[0]).length;
      if (start >= offset && start < next) from = part.index;
      if (end <= next) return [from, part.index + part[0].length];
      offset = next;
    }
    return [from, raw.length];
  }

  function stepReadingMatch(position: number, change: number, count: number) {
    return count ? (Math.min(position, count - 1) + change + count) % count : 0;
  }

  return { searchText, findReadingMatches, matchOffsets, stepReadingMatch };
}

export const { searchText, findReadingMatches, matchOffsets, stepReadingMatch } = createReadingSearch();
