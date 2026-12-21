import { useEffect, type RefObject } from "react";

const controlSelector = "button:not(:disabled), .nav-link";
const surfaceSelector = ".pool-market-card, .panel, .pool-picker .pill-button";

export function useHoverReflection(root: RefObject<HTMLElement>) {
  useEffect(() => {
    const container = root.current;
    if (!container) return;

    let current: HTMLElement | null = null;
    let frame = 0;
    let last = 0;
    let x = 0, y = 0, vx = 0, vy = 0, targetX = 0, targetY = 0;
    const fine = matchMedia("(hover: hover) and (pointer: fine)");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");

    function tick(time: number) {
      const dt = last ? Math.min((time - last) / 1000, .024) : .016;
      last = time;
      // Critically damped, preserving the current position and velocity on reversal.
      vx += (640 * (targetX - x) - 50 * vx) * dt;
      vy += (640 * (targetY - y) - 50 * vy) * dt;
      x += vx * dt;
      y += vy * dt;
      current?.style.setProperty("--magnet-x", x.toFixed(2) + "px");
      current?.style.setProperty("--magnet-y", y.toFixed(2) + "px");
      if (Math.abs(targetX - x) + Math.abs(targetY - y) + Math.abs(vx) + Math.abs(vy) > .025) {
        frame = requestAnimationFrame(tick);
      } else {
        frame = 0;
        last = 0;
      }
    }

    function animate() {
      if (!frame) frame = requestAnimationFrame(tick);
    }

    function clearControl() {
      current?.classList.remove("pearl-magnetic");
      current?.style.removeProperty("--magnet-x");
      current?.style.removeProperty("--magnet-y");
      current = null;
      cancelAnimationFrame(frame);
      frame = last = x = y = vx = vy = targetX = targetY = 0;
    }

    let surface: HTMLElement | null = null;
    const spotlights = new Map<HTMLElement, HTMLSpanElement>();
    function move(event: PointerEvent) {
      if (!fine.matches || event.pointerType !== "mouse" || !(event.target instanceof Element)) return;
      const control = event.target.closest<HTMLElement>(controlSelector);
      if (current && !current.isConnected) clearControl();
      for (const [host] of spotlights) if (!host.isConnected) spotlights.delete(host);
      if (control !== current) {
        if (control) {
          clearControl();
          current = control;
          control.classList.add("pearl-magnetic");
        } else {
          current?.classList.remove("pearl-magnetic");
          targetX = targetY = 0;
          if (!reduced.matches) animate();
        }
      }
      if (control && !reduced.matches) {
        control.classList.add("pearl-magnetic");
        const rect = control.getBoundingClientRect();
        const limit = rect.width < 70 ? 1 : 2;
        targetX = Math.max(-limit, Math.min(limit, (event.clientX - rect.left - rect.width / 2) * .045));
        targetY = Math.max(-limit, Math.min(limit, (event.clientY - rect.top - rect.height / 2) * .065));
        animate();
      }

      const nextSurface = event.target.closest<HTMLElement>(surfaceSelector);
      if (surface !== nextSurface) surface?.classList.remove("pearl-spotlit");
      surface = nextSurface;
      if (!surface) return;
      const rect = surface.getBoundingClientRect();
      let spotlight = spotlights.get(surface);
      if (!spotlight) {
        spotlight = document.createElement("span");
        spotlight.className = "pearl-spotlight-layer";
        spotlight.setAttribute("aria-hidden", "true");
        surface.append(spotlight);
        spotlights.set(surface, spotlight);
        void spotlight.offsetWidth;
      }
      spotlight.style.setProperty("--spot-x", event.clientX - rect.left + "px");
      spotlight.style.setProperty("--spot-y", event.clientY - rect.top + "px");
      surface.classList.add("pearl-spotlit");
    }

    function leave() {
      surface?.classList.remove("pearl-spotlit");
      surface = null;
      current?.classList.remove("pearl-magnetic");
      targetX = targetY = 0;
      if (!reduced.matches) animate();
    }

    container.addEventListener("pointermove", move, { passive: true });
    container.addEventListener("pointerleave", leave);
    return () => {
      container.removeEventListener("pointermove", move);
      container.removeEventListener("pointerleave", leave);
      surface?.classList.remove("pearl-spotlit");
      clearControl();
      spotlights.forEach((spotlight) => spotlight.remove());
    };
  }, [root]);
}
