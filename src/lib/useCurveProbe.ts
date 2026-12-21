import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

export function useCurveProbe() {
  const [target, setTarget] = useState<number | null>(null);
  const [fraction, setFraction] = useState(.5);
  const position = useRef(.5);
  const velocity = useRef(0);
  useEffect(() => {
    if (target === null) { velocity.current = 0; return; }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      position.current = target;
      setFraction(target);
      return;
    }
    let frame = 0;
    let last = 0;
    function animate(now: number) {
      if (target === null) return;
      const dt = last ? Math.min((now - last) / 1000, .02) : .016;
      last = now;
      velocity.current += (880 * (target - position.current) - 59 * velocity.current) * dt;
      position.current += velocity.current * dt;
      if (Math.abs(target - position.current) + Math.abs(velocity.current) < .001) {
        position.current = target;
        velocity.current = 0;
      } else frame = requestAnimationFrame(animate);
      setFraction(position.current);
    }
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [target]);

  function move(event: PointerEvent<SVGSVGElement>, left: number, right: number, top: number, bottom: number) {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    setTarget(point.x < left || point.x > right || point.y < top || point.y > bottom ? null : (point.x - left) / (right - left));
  }

  function key(event: KeyboardEvent<SVGSVGElement>) {
    if (event.key === "Escape") setTarget(null);
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const delta = event.key === "ArrowLeft" ? -.045 : .045;
    setTarget((current) => Math.min(1, Math.max(0, (current ?? .5) + delta)));
  }

  return { active: target !== null, fraction, move, key, clear: () => setTarget(null) };
}
