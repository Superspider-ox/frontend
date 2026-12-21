import { useLayoutEffect, useRef, type RefObject } from "react";

export function SelectionCapsule({ group, selected, layoutId, className = "" }: {
  group: RefObject<HTMLElement>;
  selected: string;
  layoutId: string;
  className?: string;
}) {
  const capsule = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const container = group.current;
    const marker = capsule.current;
    if (!container || !marker) return;

    function place() {
      if (!container || !marker) return;
      const active = container.querySelector<HTMLElement>(selected);
      if (!active || container.clientWidth === 0) {
        marker.style.opacity = "0";
        return;
      }
      const scale = active.offsetWidth / container.clientWidth;
      const radius = Math.min(active.offsetHeight / 2, getComputedStyle(active).borderRadius.startsWith("999") ? 999 : 10);
      marker.style.borderRadius = radius / scale + "px / " + radius + "px";
      marker.style.transform = "translate(" + active.offsetLeft + "px, " + active.offsetTop + "px) scaleX(" + scale + ")";
      marker.style.height = active.offsetHeight + "px";
      marker.style.opacity = "1";
    }

    place();
    const observer = new ResizeObserver(place);
    observer.observe(container);
    for (const child of container.children) {
      if (child !== marker) observer.observe(child);
    }
    return () => observer.disconnect();
  }, [group, selected]);

  return <span ref={capsule} className={"selection-capsule " + className} data-layout-id={layoutId} aria-hidden="true" />;
}
