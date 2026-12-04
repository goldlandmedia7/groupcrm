import { useEffect, useRef, useState } from "react";

interface ArchitecturalHero3DProps {
  className?: string;
  theme?: "dark" | "light";
}

interface Point3D {
  x: number;
  y: number;
  z: number;
}

interface Line3D {
  p1: Point3D;
  p2: Point3D;
  type: "column" | "slab" | "core";
}

// Precompute static 3D model geometry once at module load
const NUM_FLOORS = 7;
const FLOOR_WIDTH = 90;
const FLOOR_DEPTH = 70;
const FLOOR_HEIGHT = 18;

const STATIC_LINES: Line3D[] = [];
for (let f = 0; f < NUM_FLOORS; f++) {
  const y = -f * FLOOR_HEIGHT + 50;
  const scale = 1 - f * 0.04;
  const w = (FLOOR_WIDTH * scale) / 2;
  const d = (FLOOR_DEPTH * scale) / 2;

  const c1: Point3D = { x: -w, y, z: -d };
  const c2: Point3D = { x: w, y, z: -d };
  const c3: Point3D = { x: w, y, z: d };
  const c4: Point3D = { x: -w, y, z: d };

  STATIC_LINES.push(
    { p1: c1, p2: c2, type: "slab" },
    { p1: c2, p2: c3, type: "slab" },
    { p1: c3, p2: c4, type: "slab" },
    { p1: c4, p2: c1, type: "slab" },
  );

  const cw = w * 0.35;
  const cd = d * 0.35;
  STATIC_LINES.push(
    { p1: { x: -cw, y, z: -cd }, p2: { x: cw, y, z: -cd }, type: "core" },
    { p1: { x: cw, y, z: -cd }, p2: { x: cw, y, z: cd }, type: "core" },
    { p1: { x: cw, y, z: cd }, p2: { x: -cw, y, z: cd }, type: "core" },
    { p1: { x: -cw, y, z: cd }, p2: { x: -cw, y, z: -cd }, type: "core" },
  );

  if (f < NUM_FLOORS - 1) {
    const nextY = -(f + 1) * FLOOR_HEIGHT + 50;
    const nextScale = 1 - (f + 1) * 0.04;
    const nw = (FLOOR_WIDTH * nextScale) / 2;
    const nd = (FLOOR_DEPTH * nextScale) / 2;

    STATIC_LINES.push(
      { p1: c1, p2: { x: -nw, y: nextY, z: -nd }, type: "column" },
      { p1: c2, p2: { x: nw, y: nextY, z: -nd }, type: "column" },
      { p1: c3, p2: { x: nw, y: nextY, z: nd }, type: "column" },
      { p1: c4, p2: { x: -nw, y: nextY, z: nd }, type: "column" },
    );
  }
}

// Precompute subtle datum base grid (5x5 lines, clean and unobtrusive)
const GRID_LINES: Array<{ p1: Point3D; p2: Point3D }> = [];
const GRID_COUNT = 2;
const GRID_SPACING = 36;
for (let i = -GRID_COUNT; i <= GRID_COUNT; i++) {
  GRID_LINES.push(
    {
      p1: { x: i * GRID_SPACING, y: 55, z: -GRID_COUNT * GRID_SPACING },
      p2: { x: i * GRID_SPACING, y: 55, z: GRID_COUNT * GRID_SPACING },
    },
    {
      p1: { x: -GRID_COUNT * GRID_SPACING, y: 55, z: i * GRID_SPACING },
      p2: { x: GRID_COUNT * GRID_SPACING, y: 55, z: i * GRID_SPACING },
    },
  );
}

const PITCH = 0.48;
const COS_P = Math.cos(PITCH);
const SIN_P = Math.sin(PITCH);
const FOV = 340;

/**
 * Procedural 3D Architectural Blueprint Visualization for Group CRM Hero
 *
 * Optimized for 60/120fps smooth rendering during page scroll:
 * - ResizeObserver caches canvas dimensions & capped DPR (prevents per-frame buffer reallocation)
 * - Batched path rendering (4 draw calls per frame total)
 * - Frame-rate independent delta-time rotation
 * - GPU-composited layer (translateZ(0) / will-change: transform)
 * - Stops rAF loop completely when off-screen or reduced-motion is enabled
 */
export const ArchitecturalHero3D = ({
  className = "",
  theme = "dark",
}: ArchitecturalHero3DProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hasCanvas, setHasCanvas] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mediaQuery.matches);
    const handleMotionChange = (e: MediaQueryListEvent) =>
      setReducedMotion(e.matches);
    mediaQuery.addEventListener("change", handleMotionChange);

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) {
      setHasCanvas(false);
      return;
    }

    let animationFrameId: number | null = null;
    let angle = 0.4;
    let lastTime = performance.now();
    let isVisible = true;
    let logicalWidth = canvas.clientWidth || 320;
    let logicalHeight = canvas.clientHeight || 144;

    const syncCanvasSize = (w: number, h: number) => {
      if (w <= 0 || h <= 0) return;
      logicalWidth = w;
      logicalHeight = h;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(w * dpr);
      const targetH = Math.round(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    syncCanvasSize(logicalWidth, logicalHeight);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        syncCanvasSize(width, height);
        if (reducedMotion) {
          drawFrame(0);
        }
      }
    });
    resizeObserver.observe(canvas);

    const drawFrame = (dt: number) => {
      if (!reducedMotion) {
        angle += 0.28 * dt;
      }

      ctx.clearRect(0, 0, logicalWidth, logicalHeight);

      const centerX = logicalWidth / 2;
      const centerY = logicalHeight / 2 + 8;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      const projectX = (p: Point3D) => {
        const rotX = p.x * cosA - p.z * sinA;
        const rotZ = p.x * sinA + p.z * cosA;
        const isoZ = p.y * SIN_P + rotZ * COS_P;
        const perspective = FOV / (FOV + isoZ);
        return centerX + rotX * perspective;
      };

      const projectY = (p: Point3D) => {
        const rotZ = p.x * sinA + p.z * cosA;
        const isoY = p.y * COS_P - rotZ * SIN_P;
        const isoZ = p.y * SIN_P + rotZ * COS_P;
        const perspective = FOV / (FOV + isoZ);
        return centerY + isoY * perspective;
      };

      // 1. Subtle datum grid (single batched draw call)
      ctx.beginPath();
      ctx.strokeStyle =
        theme === "dark"
          ? "rgba(245, 158, 11, 0.06)"
          : "rgba(30, 41, 59, 0.05)";
      ctx.lineWidth = 1;
      for (let i = 0; i < GRID_LINES.length; i++) {
        const g = GRID_LINES[i];
        ctx.moveTo(projectX(g.p1), projectY(g.p1));
        ctx.lineTo(projectX(g.p2), projectY(g.p2));
      }
      ctx.stroke();

      // 2. Core MEP/elevator shaft (single batched draw call)
      ctx.beginPath();
      ctx.strokeStyle =
        theme === "dark"
          ? "rgba(59, 130, 246, 0.28)"
          : "rgba(37, 99, 235, 0.25)";
      ctx.lineWidth = 1;
      for (let i = 0; i < STATIC_LINES.length; i++) {
        const line = STATIC_LINES[i];
        if (line.type !== "core") continue;
        ctx.moveTo(projectX(line.p1), projectY(line.p1));
        ctx.lineTo(projectX(line.p2), projectY(line.p2));
      }
      ctx.stroke();

      // 3. Floor slabs (single batched draw call)
      ctx.beginPath();
      ctx.strokeStyle =
        theme === "dark"
          ? "rgba(148, 163, 184, 0.42)"
          : "rgba(71, 85, 105, 0.4)";
      ctx.lineWidth = 1.1;
      for (let i = 0; i < STATIC_LINES.length; i++) {
        const line = STATIC_LINES[i];
        if (line.type !== "slab") continue;
        ctx.moveTo(projectX(line.p1), projectY(line.p1));
        ctx.lineTo(projectX(line.p2), projectY(line.p2));
      }
      ctx.stroke();

      // 4. Vertical structural columns (single batched draw call)
      ctx.beginPath();
      ctx.strokeStyle =
        theme === "dark"
          ? "rgba(245, 158, 11, 0.58)"
          : "rgba(217, 119, 6, 0.55)";
      ctx.lineWidth = 1.4;
      for (let i = 0; i < STATIC_LINES.length; i++) {
        const line = STATIC_LINES[i];
        if (line.type !== "column") continue;
        ctx.moveTo(projectX(line.p1), projectY(line.p1));
        ctx.lineTo(projectX(line.p2), projectY(line.p2));
      }
      ctx.stroke();
    };

    const tick = (now: number) => {
      if (!isVisible || document.hidden) {
        animationFrameId = null;
        return;
      }
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      drawFrame(dt);
      if (!reducedMotion) {
        animationFrameId = requestAnimationFrame(tick);
      } else {
        animationFrameId = null;
      }
    };

    const startLoop = () => {
      if (animationFrameId !== null) return;
      lastTime = performance.now();
      if (reducedMotion) {
        drawFrame(0);
      } else if (isVisible && !document.hidden) {
        animationFrameId = requestAnimationFrame(tick);
      }
    };

    const stopLoop = () => {
      if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
      }
    };

    const observer = new IntersectionObserver(([entry]) => {
      isVisible = entry.isIntersecting;
      if (isVisible && !document.hidden) {
        startLoop();
      } else {
        stopLoop();
      }
    });
    observer.observe(canvas);

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopLoop();
      } else if (isVisible) {
        startLoop();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    startLoop();

    return () => {
      stopLoop();
      resizeObserver.disconnect();
      observer.disconnect();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      mediaQuery.removeEventListener("change", handleMotionChange);
    };
  }, [reducedMotion, theme]);

  if (!hasCanvas) {
    return (
      <div className={`flex items-center justify-center p-6 ${className}`}>
        <svg
          viewBox="0 0 200 160"
          className="w-full h-full opacity-60 text-amber-500"
        >
          <polygon
            points="100,20 170,60 100,100 30,60"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <polygon
            points="100,50 170,90 100,130 30,90"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <line
            x1="30"
            y1="60"
            x2="30"
            y2="90"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <line
            x1="100"
            y1="100"
            x2="100"
            y2="130"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <line
            x1="170"
            y1="60"
            x2="170"
            y2="90"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        </svg>
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <canvas
        ref={canvasRef}
        className="w-full h-full block"
        style={{ willChange: "transform", transform: "translateZ(0)" }}
        aria-label="3D procedural architectural model representing UAE commercial contracting and engineering structure"
        role="img"
      />
    </div>
  );
};
