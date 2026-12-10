"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/** Keep the cutout concentric with the rendered status capsule, including its
 * border. ResizeObserver also handles loaded fonts and changing badge counts. */
export function NotchedPanel({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const panel = ref.current;
    const tabs = panel?.querySelector<HTMLElement>(".panel-topline > .tabs");
    if (!panel || !tabs) return;

    let previous = "";
    const measure = () => {
      const bounds = panel.getBoundingClientRect();
      const capsule = tabs.getBoundingClientRect();
      const gap = parseFloat(
        getComputedStyle(panel).getPropertyValue("--notch-gap"),
      );
      const left = capsule.left - bounds.left - gap;
      const right = capsule.right - bounds.left + gap;
      const radius = capsule.height / 2 + gap;
      const centerY = capsule.top - bounds.top + capsule.height / 2;
      const bottom = centerY + radius;
      const shoulder = Math.max(
        0,
        Math.min(12, left / 2, (bounds.width - right) / 2, centerY),
      );
      // Circular lower corners share the capsule's centers. The small upper
      // shoulders join the cutout smoothly to the straight panel edge.
      const path = `M ${left - shoulder} -1 H ${right + shoulder} V 0
        Q ${right} 0 ${right} ${shoulder} V ${centerY}
        A ${radius} ${radius} 0 0 1 ${right - radius} ${bottom}
        H ${left + radius}
        A ${radius} ${radius} 0 0 1 ${left} ${centerY}
        V ${shoulder} Q ${left} 0 ${left - shoulder} 0 Z`;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${bounds.width}" height="${bottom + 1}" viewBox="0 0 ${bounds.width} ${bottom + 1}"><path fill="black" d="${path}"/></svg>`;
      if (svg === previous) return;
      previous = svg;
      panel.style.setProperty(
        "--notch-cutout",
        `url("data:image/svg+xml,${encodeURIComponent(svg)}")`,
      );
      panel.style.setProperty("--notch-depth", `${bottom + 1}px`);
      panel.dataset.notchReady = "true";
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    observer.observe(tabs);
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={ref} className="ink-panel workspace-panel notched-panel">
      {children}
    </section>
  );
}
