import { useEffect, useRef } from "react";

const POINTS = [
  { x: .12, y: .23, phase: 0, radius: 140 },
  { x: .78, y: .16, phase: 2, radius: 180 },
  { x: .9, y: .62, phase: 4, radius: 115 },
  { x: .22, y: .78, phase: 6, radius: 165 }
];

export function ExchangeAmbience() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const theme = document.documentElement;
    let frame = 0;
    let width = 0;
    let height = 0;
    let rgb = "";
    const pointer = { x: 0, y: 0, active: false };
    const cursor = { x: 0, y: 0, opacity: 0 };

    function resize() {
      if (!canvas || !context) return;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);
    }

    function updateColor() {
      if (canvas) rgb = getComputedStyle(canvas).getPropertyValue("--ambient-rgb").trim();
    }

    function paint(x: number, y: number, radius: number, opacity: number) {
      if (!context) return;
      const fill = context.createRadialGradient(x, y, 0, x, y, radius);
      fill.addColorStop(0, "rgba(" + rgb + "," + opacity + ")");
      fill.addColorStop(1, "rgba(" + rgb + ",0)");
      context.fillStyle = fill;
      context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }

    function draw(time: number) {
      context?.clearRect(0, 0, width, height);
      for (const point of POINTS) {
        const phase = time / 5400 + point.phase;
        paint(width * point.x + Math.sin(phase) * 42, height * point.y + Math.cos(phase) * 34, point.radius, .11);
      }
      cursor.x += (pointer.x - cursor.x) * .08;
      cursor.y += (pointer.y - cursor.y) * .08;
      cursor.opacity += ((pointer.active ? .1 : 0) - cursor.opacity) * .08;
      if (cursor.opacity > .002) paint(cursor.x, cursor.y, 135, cursor.opacity);
      frame = requestAnimationFrame(draw);
    }

    function syncAnimation() {
      cancelAnimationFrame(frame);
      context?.clearRect(0, 0, width, height);
      if (!motion.matches && !document.hidden) frame = requestAnimationFrame(draw);
    }

    function move(event: PointerEvent) {
      if (event.pointerType !== "mouse") return;
      if (!pointer.active) {
        cursor.x = event.clientX;
        cursor.y = event.clientY;
      }
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.active = true;
    }

    const leave = () => { pointer.active = false; };
    resize();
    updateColor();
    syncAnimation();
    const observer = new MutationObserver(updateColor);
    observer.observe(theme, { attributeFilter: ["data-theme"] });
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    window.addEventListener("blur", leave);
    document.addEventListener("visibilitychange", syncAnimation);
    motion.addEventListener("change", syncAnimation);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      window.removeEventListener("blur", leave);
      document.removeEventListener("visibilitychange", syncAnimation);
      motion.removeEventListener("change", syncAnimation);
    };
  }, []);

  return <canvas ref={ref} className="exchange-ambience" aria-hidden="true" />;
}
