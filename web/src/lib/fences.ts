export interface FenceMarker {
  marker: string;
  info: string;
}

export function fenceMarker(line: string): FenceMarker | null {
  const match = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)$/.exec(line);
  if (!match) return null;
  const [, marker, tail] = match;
  if (marker.startsWith("`") && tail.includes("`")) return null;
  return { marker, info: tail.trim() };
}

export function closesFence(open: FenceMarker, candidate: FenceMarker | null): boolean {
  return candidate !== null && candidate.marker[0] === open.marker[0]
    && candidate.marker.length >= open.marker.length && candidate.info === "";
}
