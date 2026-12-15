"use client";
import {
  type CSSProperties,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Product } from "@/lib/types";

const rowHeight = 80;
const overscan = 6;

export function WindowedProducts({
  items,
  children,
}: {
  items: Product[];
  children: (item: Product) => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [all, setAll] = useState(false);
  const [view, setView] = useState({ start: 0, rows: 14, columns: 1, gap: 7 });
  const windowed = items.length > 80 && !all;
  useEffect(() => {
    const node = box.current;
    if (!node || !windowed) return;
    let columns = 1,
      gap = 7,
      rows = 14;
    const update = () => {
      const start = Math.max(
        0,
        Math.floor(node.scrollTop / (rowHeight + gap)) - overscan,
      );
      setView((old) =>
        old.start === start &&
        old.rows === rows &&
        old.columns === columns &&
        old.gap === gap
          ? old
          : { start, rows, columns, gap },
      );
    };
    const measure = () => {
      const style = getComputedStyle(node);
      columns = style.display === "grid" ? 2 : 1;
      gap = parseFloat(style.rowGap) || 0;
      rows =
        Math.ceil(node.clientHeight / (rowHeight + gap)) + overscan * 2 + 1;
      update();
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    node.addEventListener("scroll", update, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", update);
    };
  }, [windowed]);
  const { start, rows, columns, gap } = view;
  const total = Math.ceil(items.length / columns);
  const first = Math.min(Math.max(0, total - rows), start);
  const last = Math.min(total, first + rows);
  const spacer = (size: number) =>
    size > 0 && (
      <div
        className="workspace-spacer"
        aria-hidden="true"
        style={{ height: size * (rowHeight + gap) - gap }}
      />
    );
  return (
    <div className="workspace-stock">
      {items.length > 80 && (
        <button
          type="button"
          className="small"
          aria-pressed={all}
          onClick={() => {
            box.current?.scrollTo({ top: 0 });
            setAll(!all);
          }}
        >
          {all
            ? "Gunakan tampilan ringkas"
            : "Tampilkan semua (" + items.length + ")"}
        </button>
      )}
      <div
        className="master-list"
        ref={box}
        data-windowed={windowed}
        style={
          windowed
            ? ({ "--stock-row": rowHeight + "px" } as CSSProperties)
            : undefined
        }
      >
        {windowed && spacer(first)}
        {(windowed ? items.slice(first * columns, last * columns) : items).map(
          children,
        )}
        {windowed && spacer(total - last)}
      </div>
    </div>
  );
}
