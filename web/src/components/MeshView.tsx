import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Box, Maximize, Minus, Plus, RotateCcw } from "lucide-react";
import { createMeshRenderer } from "../lib/meshRenderer";
import { parseOBJ } from "../lib/objMesh";

const initialCamera = { yaw: 0.62, pitch: 0.48, zoom: 1 };
type Camera = typeof initialCamera;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
const orbit = (camera: Camera, x: number, y: number): Camera => ({
  ...camera,
  yaw: (camera.yaw + x) % (2 * Math.PI),
  pitch: clamp(camera.pitch + y, -Math.PI / 2, Math.PI / 2),
});
const zoomed = (camera: Camera, factor: number): Camera => ({
  ...camera, zoom: clamp(camera.zoom * factor, 0.45, 4),
});

export function MeshView({ source, onObservation }: { source: string; onObservation: (text: string) => void }) {
  const mesh = useMemo(() => parseOBJ(source), [source]);
  const [camera, setCamera] = useState(initialCamera);
  const [dense, setDense] = useState(false);
  const [wireframe, setWireframe] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const latest = useRef({ mesh, camera, wireframe });
  const repaint = useRef<() => void>(() => {});
  const available = mesh.faces.length > 0;
  const degrees = (radians: number) => Math.round(radians * 180 / Math.PI);
  const zoom = Math.round(camera.zoom * 100);

  const angle = `yaw ${degrees(camera.yaw)}°, pitch ${degrees(camera.pitch)}°, zoom ${zoom}% · ${wireframe || dense ? "wireframe" : "shaded"}`;
  useLayoutEffect(() => {
    if (available) onObservation(angle);
  }, [available, angle, onObservation]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const draw = createMeshRenderer(canvas);
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const current = latest.current;
        setDense(!draw(current.mesh, current.camera, current.wireframe, Boolean(stage.closest(".dark"))));
      });
    };
    repaint.current = schedule;
    const resize = new ResizeObserver(schedule);
    resize.observe(stage);
    const theme = new MutationObserver(schedule);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      theme.disconnect();
    };
  }, []);
  useLayoutEffect(() => {
    latest.current = { mesh, camera, wireframe };
    repaint.current();
  }, [mesh, camera, wireframe]);

  return (
    <section className="mesh-view" aria-label="3D geometry inspector">
      <div className="mesh-view-stage" ref={stageRef}>
        <canvas
          ref={canvasRef}
          tabIndex={available ? 0 : undefined}
          aria-label="OBJ model. Use arrow keys to orbit, plus and minus to zoom, and Home to reset."
          onKeyDown={(event) => {
            const steps: Record<string, [number, number]> = {
              ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1],
            };
            const step = steps[event.key];
            if (step) setCamera((value) => orbit(value, ...step));
            else if (event.key === "+" || event.key === "=") setCamera((value) => zoomed(value, 1.2));
            else if (event.key === "-") setCamera((value) => zoomed(value, 1 / 1.2));
            else if (event.key === "Home") setCamera(initialCamera);
            else return;
            event.preventDefault();
          }}
          onPointerDown={(event) => {
            if (!available || drag.current || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
          }}
          onPointerMove={(event) => {
            const previous = drag.current;
            if (!previous || previous.id !== event.pointerId) return;
            const dx = (event.clientX - previous.x) * 0.009;
            const dy = (event.clientY - previous.y) * 0.009;
            drag.current = { id: previous.id, x: event.clientX, y: event.clientY };
            setCamera((value) => orbit(value, dx, dy));
          }}
          onLostPointerCapture={(event) => {
            if (drag.current?.id === event.pointerId) drag.current = null;
          }}
        />
        {available ? (
          <div className="mesh-view-caption">
            <Box size={15} aria-hidden="true" />
            <span>{mesh.faces.length.toLocaleString()} {mesh.faces.length === 1 ? "face" : "faces"}{dense ? " · Dense mesh, wireframe only" : mesh.limited ? " · Preview limited" : ""} · Drag to orbit</span>
          </div>
        ) : <p className="mesh-view-empty">No drawable OBJ faces in this sample.</p>}
      </div>
      <div className="mesh-view-controls" role="group" aria-label="3D view controls">
        <button type="button" className="btn btn-sm" aria-label="Zoom out" disabled={!available || camera.zoom <= 0.45} onClick={() => setCamera((value) => zoomed(value, 1 / 1.2))}><Minus size={15} /></button>
        <span className="mesh-view-zoom" aria-label={`Zoom ${zoom} percent`}>{zoom}%</span>
        <button type="button" className="btn btn-sm" aria-label="Zoom in" disabled={!available || camera.zoom >= 4} onClick={() => setCamera((value) => zoomed(value, 1.2))}><Plus size={15} /></button>
        <button type="button" className="btn btn-sm" title="Fit model" aria-label="Fit model" disabled={!available} onClick={() => setCamera((value) => ({ ...value, zoom: 1 }))}><Maximize size={15} /></button>
        <button type="button" className="btn btn-sm" title="Reset view" aria-label="Reset view" disabled={!available} onClick={() => setCamera(initialCamera)}><RotateCcw size={15} /></button>
        <button type="button" className="btn btn-sm" aria-pressed={wireframe} disabled={!available} onClick={() => setWireframe((value) => !value)}>Wireframe</button>
      </div>
    </section>
  );
}
