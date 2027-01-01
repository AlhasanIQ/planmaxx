import type { OBJMesh } from "./objMesh";

interface Point {
  x: number;
  y: number;
  z: number;
  u: number;
  v: number;
  inverseDepth: number;
}

// A face can cross or obscure only part of another face. Interpolate reciprocal
// distance across each scan line so visibility is decided at each pixel.
function shade(points: Point[], faces: number[][], image: ImageData, depth: Float32Array) {
  const { data, width, height } = image;
  data.fill(0);
  depth.fill(0);
  const hits: { x: number; z: number }[] = [];
  // Limit overdraw from dense overlapping polygons. The complete wireframe
  // remains available when the shaded view would stall the review.
  let budget = 20_000_000;
  for (const face of faces) {
    const vertices = face.map(i => points[i]);
    let nx = 0, ny = 0, nz = 0;
    let top = height, bottom = 0;
    let prev = vertices[vertices.length - 1];
    for (const p of vertices) {
      nx += (prev.y - p.y) * (prev.z + p.z);
      ny += (prev.z - p.z) * (prev.x + p.x);
      nz += (prev.x - p.x) * (prev.y + p.y);
      top = Math.min(top, p.v);
      bottom = Math.max(bottom, p.v);
      prev = p;
    }
    const length = Math.hypot(nx, ny, nz);
    if (!length) continue;
    const light = (nx * -.42 + ny * .72 + nz * .54) * (nz < 0 ? -1 : 1) / length;
    const r = 47 + light * 63, g = 137 + light * 70, b = 128 + light * 60;
    for (let row = Math.max(0, Math.ceil(top - .5)); row < Math.min(bottom - .5, height); row++) {
      const y = row + .5;
      hits.length = 0;
      if ((budget -= vertices.length) < 0) return false;
      for (const p of vertices) {
        if ((p.v <= y) !== (prev.v <= y)) {
          const t = (y - prev.v) / (p.v - prev.v);
          hits.push({ x: prev.u + t * (p.u - prev.u), z: prev.inverseDepth + t * (p.inverseDepth - prev.inverseDepth) });
        }
        prev = p;
      }
      hits.sort((a, b) => a.x - b.x);
      for (let i = 1; i < hits.length; i += 2) {
        const a = hits[i - 1], bHit = hits[i];
        const left = Math.max(0, Math.ceil(a.x - .5));
        const right = Math.min(width, Math.ceil(bHit.x - .5));
        if (right <= left) continue;
        if ((budget -= right - left) < 0) return false;
        const step = (bHit.z - a.z) / (bHit.x - a.x);
        let z = a.z + (left + .5 - a.x) * step;
        for (let x = left; x < right; x++, z += step) {
          const pixel = row * width + x;
          if (depth[pixel] >= z) continue;
          depth[pixel] = z;
          const idx = pixel * 4;
          data[idx] = r;
          data[idx + 1] = g;
          data[idx + 2] = b;
          data[idx + 3] = 255;
        }
      }
    }
  }
  return true;
}

export function createMeshRenderer(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  let image: ImageData;
  let depth: Float32Array;
  return (mesh: OBJMesh, camera: { yaw: number; pitch: number; zoom: number }, wireframe: boolean, dark: boolean) => {
    const { clientWidth, clientHeight } = canvas;
    if (!ctx || !clientWidth || !clientHeight) return true;
    const density = Math.min(2, Math.sqrt(1_200_000 / (clientWidth * clientHeight)));
    const width = Math.max(1, Math.round(clientWidth * density));
    const height = Math.max(1, Math.round(clientHeight * density));
    if (!image || image.width !== width || image.height !== height) {
      canvas.width = width;
      canvas.height = height;
      image = ctx.createImageData(width, height);
      depth = new Float32Array(width * height);
    }
    const cy = Math.cos(camera.yaw), sy = Math.sin(camera.yaw);
    const cp = Math.cos(camera.pitch), sp = Math.sin(camera.pitch);
    const scale = Math.min(width, height) * .43 * camera.zoom;
    const points = mesh.vertices.map(([vx, vy, vz]) => {
      const x = vx * cy + vz * sy;
      const rotated = vz * cy - vx * sy;
      const y = vy * cp - rotated * sp;
      const z = vy * sp + rotated * cp;
      const inverseDepth = 4 / (4 - z);
      return { x, y, z, inverseDepth, u: width / 2 + x * scale * inverseDepth, v: height / 2 - y * scale * inverseDepth };
    });
    if (!wireframe && shade(points, mesh.faces, image, depth)) {
      ctx.putImageData(image, 0, 0);
      return true;
    }
    ctx.clearRect(0, 0, width, height);
    ctx.lineWidth = density;
    ctx.strokeStyle = dark ? "rgba(171,247,227,.57)" : "rgba(14,76,65,.55)";
    for (const face of mesh.faces) {
      ctx.beginPath();
      for (const i of face) ctx.lineTo(points[i].u, points[i].v);
      ctx.closePath();
      ctx.stroke();
    }
    return wireframe;
  };
}
