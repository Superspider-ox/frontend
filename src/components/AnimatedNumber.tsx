import { useEffect, useRef, useState } from "react";
import { formatNumber } from "../lib/format";
import { prefersReducedMotion } from "../lib/motion";

interface AnimatedNumberProps {
  value: number;
  format?: (value: number) => string;
  className?: string;
  duration?: number;
}

export function AnimatedNumber({ value, format = (current) => formatNumber(current), className = "", duration = 450 }: AnimatedNumberProps) {
  const [display, setDisplay] = useState(value);
  const [trend, setTrend] = useState<"up" | "down" | null>(null);
  const position = useRef(value);
  const frameRef = useRef(0);

  useEffect(() => {
    const from = position.current;
    if (from === value) return;

    if (prefersReducedMotion() || !Number.isFinite(from) || !Number.isFinite(value)) {
      position.current = value;
      setTrend(null);
      setDisplay(value);
      return;
    }

    setTrend(value > from ? "up" : "down");
    const flashTimer = window.setTimeout(() => setTrend(null), 600);

    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      position.current = from + (value - from) * eased;
      setDisplay(position.current);
      if (progress < 1) frameRef.current = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frameRef.current);
      window.clearTimeout(flashTimer);
    };
  }, [value, duration]);

  return <span className={`${className}${trend ? ` is-${trend}` : ""}`}>{format(display)}</span>;
}
