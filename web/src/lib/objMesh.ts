type Point = [number, number, number];

export interface OBJMesh {
  vertices: Point[];
  faces: number[][];
  limited: boolean;
}

const maxVertices = 30_000;
const maxFaces = 10_000;
const maxFaceVertices = 64;
const maxSource = 4_000_000;

export function parseOBJ(source: string): OBJMesh {
  const vertices: Array<Point | null> = [];
  const faces: number[][] = [];
  let limited = source.length > maxSource;
  const input = limited ? source.slice(0, maxSource).replace(/[^\n]*$/, "") : source;
  for (const line of input.split(/\r?\n/)) {
    const text = line.split("#", 1)[0].trim();
    if (!/^[vf]\s/.test(text)) continue;
    const [type, ...fields] = text.split(/\s+/, maxFaceVertices + 2);
    if (type === "v") {
      if (vertices.length === maxVertices) {
        limited = true;
        break;
      }
      const point = fields.slice(0, 3).map(Number);
      vertices.push(point.length === 3 && point.every(Number.isFinite) ? point as Point : null);
    } else if (fields.length >= 3) {
      if (fields.length > maxFaceVertices || faces.length === maxFaces) {
        limited = true;
        continue;
      }
      const face = fields.map((field) => {
        const value = field.split("/", 1)[0];
        const index = /^[+-]?\d+$/.test(value) ? Number(value) : 0;
        return index < 0 ? vertices.length + index : index - 1;
      });
      if (face.every((index) => index >= 0 && index < maxVertices)) faces.push(face);
    }
  }

  const drawable = faces.filter((face) => face.every((index) => vertices[index]) && new Set(face).size >= 3);
  const used = new Set(drawable.flat());
  const low: Point = [Infinity, Infinity, Infinity];
  const high: Point = [-Infinity, -Infinity, -Infinity];
  let magnitude = 1;
  for (const index of used) {
    const point = vertices[index]!;
    for (const axis of [0, 1, 2] as const) magnitude = Math.max(magnitude, Math.abs(point[axis]));
  }
  for (const index of used) {
    const point = vertices[index]!;
    for (const axis of [0, 1, 2] as const) {
      low[axis] = Math.min(low[axis], point[axis] / magnitude);
      high[axis] = Math.max(high[axis], point[axis] / magnitude);
    }
  }
  const center = low.map((min, axis) => (min + high[axis]) / 2);
  const normalized = vertices.map((point, index) => used.has(index)
    ? point!.map((value, axis) => value / magnitude - center[axis]) as Point
    : [0, 0, 0] as Point);
  let radius = 0;
  for (const index of used) radius = Math.max(radius, Math.hypot(...normalized[index]));
  if (radius > 0) {
    for (const index of used) normalized[index] = normalized[index].map((value) => value / radius) as Point;
  }
  return { vertices: normalized, faces: drawable, limited };
}
