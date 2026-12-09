// Drawing canvas: select, move, resize, draw, marquee, zoom and pan. SVG in page units.
import { useEffect, useMemo, useRef, useState } from "react";
import type { Item, ItemType, Page, Tag, UserSymbol } from "../types.ts";
import { infoOf, type SymKind } from "../symbols.tsx";
import { bounds, newItem } from "../logic.ts";
import { edit } from "../store.ts";
import { renderItem, type RenderCtx } from "../render.tsx";

/** Cursor tools change what the mouse does on the page without drawing anything. */
export type ViewTool = "hand" | "zoomin" | "zoomout" | "zoombox";
export const VIEW_TOOLS: ViewTool[] = ["hand", "zoomin", "zoomout", "zoombox"];
export type Tool = "select" | ViewTool | ItemType | `sym:${SymKind}`;
export type ViewCmd = "fit" | "fitsel" | "100" | "in" | "out";

interface Props {
  page: Page;
  tags: Map<string, Tag>;
  syms: UserSymbol[];
  pageName: (id: string | null) => string;
  tool: Tool;
  setTool: (t: Tool) => void;
  sel: Set<string>;
  setSel: (s: Set<string>) => void;
  grid: number;
  snap: boolean;
  zoom: number;
  setZoom: (z: number) => void;
  fitSignal: number;
  /** one-shot view command from the toolbar, menu or keys */
  viewCmd: { id: number; cmd: ViewCmd };
  /** keep the drawing tool after placing an item */
  keepTool: boolean;
}

type Drag =
  | { kind: "move"; sx: number; sy: number; orig: Map<string, Item>; key: string; moved: boolean }
  | { kind: "resize"; handle: string; sx: number; sy: number; orig: Item; key: string }
  | { kind: "draw"; sx: number; sy: number; x: number; y: number; type: ItemType; sym?: SymKind }
  | { kind: "marquee"; sx: number; sy: number; x: number; y: number; add: boolean }
  | { kind: "pan"; cx: number; cy: number; px: number; py: number }
  | { kind: "zoom"; sx: number; sy: number; x: number; y: number; cx: number; cy: number; out: boolean };

const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
let dragSerial = 0;

export function updateItems(pageId: string, fn: (items: Item[]) => Item[], key = "") {
  edit((p) => ({ ...p, pages: p.pages.map((pg) => (pg.id === pageId ? { ...pg, items: fn(pg.items) } : pg)) }), key);
}

export function Canvas(props: Props) {
  const { page, tool, sel, setSel, grid, snap, zoom, setZoom } = props;
  const wrap = useRef<HTMLDivElement>(null);
  const [pan, setPan] = useState({ x: 40, y: 40 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [space, setSpace] = useState(false);

  // Fit the page into the view when asked (F key, page change).
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    fitRect({ x: 0, y: 0, w: page.width, h: page.height }, 4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.fitSignal, page.id]);

  /** Shows a rectangle of the page as large as the view allows. */
  function fitRect(b: { x: number; y: number; w: number; h: number }, maxZoom = 8) {
    const r = wrap.current!.getBoundingClientRect();
    const z = Math.max(0.1, Math.min(maxZoom, Math.min((r.width - 60) / Math.max(1, b.w), (r.height - 60) / Math.max(1, b.h))));
    setZoom(z);
    setPan({ x: (r.width - b.w * z) / 2 - b.x * z, y: (r.height - b.h * z) / 2 - b.y * z });
  }
  /** Zooms keeping the view point (mx, my) where it is; without a point, the centre of the view. */
  function zoomAt(nz: number, mx?: number, my?: number) {
    const r = wrap.current!.getBoundingClientRect();
    const ax = mx ?? r.width / 2;
    const ay = my ?? r.height / 2;
    const z = Math.max(0.1, Math.min(8, nz));
    setPan({ x: ax - ((ax - pan.x) * z) / zoom, y: ay - ((ay - pan.y) * z) / zoom });
    setZoom(z);
  }

  useEffect(() => {
    if (!wrap.current || props.viewCmd.id === 0) return;
    const c = props.viewCmd.cmd;
    if (c === "fit") fitRect({ x: 0, y: 0, w: page.width, h: page.height }, 4);
    else if (c === "fitsel") {
      const b = bounds(page.items.filter((i) => sel.has(i.id))) ?? bounds(page.items);
      if (b) fitRect({ x: b.x - 20, y: b.y - 20, w: b.w + 40, h: b.h + 40 });
    } else if (c === "100") zoomAt(1);
    else zoomAt(zoom * (c === "in" ? 1.25 : 0.8));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.viewCmd.id]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (e.code === "Space" && !isTyping()) { setSpace(true); } };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") setSpace(false); };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, []);

  const toPage = (e: { clientX: number; clientY: number }) => {
    const r = wrap.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left - pan.x) / zoom, y: (e.clientY - r.top - pan.y) / zoom };
  };
  const sn = (v: number, alt: boolean) => (snap && !alt && grid > 0 ? Math.round(v / grid) * grid : Math.round(v));

  const onWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey) {
      const r = wrap.current!.getBoundingClientRect();
      zoomAt(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - r.left, e.clientY - r.top);
    } else {
      setPan({ x: pan.x - (e.shiftKey ? e.deltaY : e.deltaX), y: pan.y - (e.shiftKey ? 0 : e.deltaY) });
    }
  };

  const itemAt = (target: EventTarget | null): Item | undefined => {
    let el = target as Element | null;
    while (el && el !== wrap.current) {
      const id = el.getAttribute?.("data-id");
      if (id) return page.items.find((i) => i.id === id);
      el = el.parentElement;
    }
    return undefined;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    wrap.current?.focus();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    if (e.button === 1 || space || (tool === "hand" && e.button === 0)) {
      setDrag({ kind: "pan", cx: e.clientX, cy: e.clientY, px: pan.x, py: pan.y });
      return;
    }
    const p = toPage(e);
    if (tool === "zoomin" || tool === "zoomout" || tool === "zoombox") {
      // Left button does what the tool says; Alt or the right button does the opposite.
      if (e.button !== 0 && e.button !== 2) return;
      const r = wrap.current!.getBoundingClientRect();
      const out = (tool === "zoomout") !== (e.altKey || e.button === 2);
      setDrag({ kind: "zoom", sx: p.x, sy: p.y, x: p.x, y: p.y, cx: e.clientX - r.left, cy: e.clientY - r.top, out });
      return;
    }
    if (e.button !== 0) return;
    const handle = (e.target as Element).getAttribute?.("data-handle");
    if (handle && sel.size === 1) {
      const it = page.items.find((i) => sel.has(i.id));
      if (it && !it.locked) setDrag({ kind: "resize", handle, sx: p.x, sy: p.y, orig: it, key: `rs${++dragSerial}` });
      return;
    }
    if (tool !== "select") {
      const x = sn(p.x, e.altKey);
      const y = sn(p.y, e.altKey);
      if (tool.startsWith("sym:")) setDrag({ kind: "draw", sx: x, sy: y, x, y, type: "symbol", sym: tool.slice(4) as SymKind });
      else setDrag({ kind: "draw", sx: x, sy: y, x, y, type: tool as ItemType });
      return;
    }
    const hit = itemAt(e.target);
    if (hit) {
      let next = sel;
      if (e.shiftKey || e.ctrlKey) {
        next = new Set(sel);
        if (next.has(hit.id)) next.delete(hit.id); else next.add(hit.id);
        setSel(next);
      } else if (!sel.has(hit.id)) {
        next = new Set([hit.id]);
        setSel(next);
      }
      const orig = new Map(page.items.filter((i) => next.has(i.id) && !i.locked).map((i) => [i.id, i]));
      setDrag({ kind: "move", sx: p.x, sy: p.y, orig, key: `mv${++dragSerial}`, moved: false });
    } else {
      if (!e.shiftKey) setSel(new Set());
      setDrag({ kind: "marquee", sx: p.x, sy: p.y, x: p.x, y: p.y, add: e.shiftKey });
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag) return;
    if (drag.kind === "pan") {
      setPan({ x: drag.px + e.clientX - drag.cx, y: drag.py + e.clientY - drag.cy });
      return;
    }
    const p = toPage(e);
    if (drag.kind === "zoom") { setDrag({ ...drag, x: p.x, y: p.y }); return; }
    if (drag.kind === "move") {
      if (drag.orig.size === 0) return;
      const first = drag.orig.values().next().value as Item;
      const dx = sn(first.x + p.x - drag.sx, e.altKey) - first.x;
      const dy = sn(first.y + p.y - drag.sy, e.altKey) - first.y;
      if (!drag.moved && Math.abs(p.x - drag.sx) * zoom < 3 && Math.abs(p.y - drag.sy) * zoom < 3) return;
      if (!drag.moved) setDrag({ ...drag, moved: true });
      updateItems(page.id, (items) => items.map((i) => {
        const o = drag.orig.get(i.id);
        return o ? { ...i, x: o.x + dx, y: o.y + dy } : i;
      }), drag.key);
    } else if (drag.kind === "resize") {
      const o = drag.orig;
      let { x, y, w, h } = o;
      const px = sn(p.x, e.altKey);
      const py = sn(p.y, e.altKey);
      const hd = drag.handle;
      if (o.type === "line") {
        // Line: the two ends are the nw and se handles.
        if (hd === "nw") { x = px; y = py; w = o.x + o.w - px; h = o.y + o.h - py; }
        else { w = px - o.x; h = py - o.y; }
      } else {
        if (hd.includes("e")) w = Math.max(4, px - o.x);
        if (hd.includes("s")) h = Math.max(4, py - o.y);
        if (hd.includes("w")) { const r = o.x + o.w; x = Math.min(px, r - 4); w = r - x; }
        if (hd.includes("n")) { const b = o.y + o.h; y = Math.min(py, b - 4); h = b - y; }
        if (e.shiftKey && o.w && o.h) {
          const ratio = o.w / o.h;
          if (hd === "n" || hd === "s") w = h * ratio; else h = w / ratio;
        }
      }
      updateItems(page.id, (items) => items.map((i) => (i.id === o.id ? { ...i, x, y, w, h } : i)), drag.key);
    } else if (drag.kind === "draw") {
      let x = sn(p.x, e.altKey);
      let y = sn(p.y, e.altKey);
      if (e.shiftKey && drag.type === "line") {
        if (Math.abs(x - drag.sx) > Math.abs(y - drag.sy)) y = drag.sy; else x = drag.sx;
      }
      setDrag({ ...drag, x, y });
    } else if (drag.kind === "marquee") {
      setDrag({ ...drag, x: p.x, y: p.y });
    }
  };

  const onPointerUp = () => {
    if (!drag) return;
    if (drag.kind === "draw") {
      let base = newItem(drag.type, drag.sx, drag.sy);
      if (drag.sym) {
        const si = infoOf(drag.sym, props.syms);
        base = { ...base, sym: drag.sym, w: si.w, h: si.h, x: drag.sx - si.w / 2, y: drag.sy - si.h / 2, text: si.label };
      }
      const dw = drag.x - drag.sx;
      const dh = drag.y - drag.sy;
      let it: Item;
      if (drag.type === "line") {
        it = Math.abs(dw) + Math.abs(dh) < 4 ? base : { ...base, w: dw, h: dh };
      } else if (Math.abs(dw) < 4 || Math.abs(dh) < 4) {
        it = base; // a click places the default size
      } else {
        it = { ...base, x: Math.min(drag.sx, drag.x), y: Math.min(drag.sy, drag.y), w: Math.abs(dw), h: Math.abs(dh) };
      }
      updateItems(page.id, (items) => [...items, it]);
      setSel(new Set([it.id]));
      if (!props.keepTool) props.setTool("select");
    } else if (drag.kind === "zoom") {
      const w = Math.abs(drag.x - drag.sx);
      const h = Math.abs(drag.y - drag.sy);
      // A dragged box is shown full view; a click zooms one step at the pointer.
      if (!drag.out && w * zoom > 8 && h * zoom > 8) fitRect({ x: Math.min(drag.sx, drag.x), y: Math.min(drag.sy, drag.y), w, h });
      else zoomAt(zoom * (drag.out ? 1 / 1.5 : 1.5), drag.cx, drag.cy);
    } else if (drag.kind === "marquee") {
      const x1 = Math.min(drag.sx, drag.x), x2 = Math.max(drag.sx, drag.x);
      const y1 = Math.min(drag.sy, drag.y), y2 = Math.max(drag.sy, drag.y);
      if (x2 - x1 > 2 || y2 - y1 > 2) {
        const next = new Set(drag.add ? sel : []);
        for (const it of page.items) {
          const b = bounds([it])!;
          if (b.x >= x1 && b.y >= y1 && b.x + b.w <= x2 && b.y + b.h <= y2) next.add(it.id);
        }
        setSel(next);
      }
    }
    setDrag(null);
  };

  const ctx: RenderCtx = useMemo(() => ({ tags: props.tags, pageName: props.pageName, syms: props.syms }), [props.tags, props.pageName, props.syms]);
  const selected = page.items.filter((i) => sel.has(i.id));
  const one = selected.length === 1 ? selected[0] : null;
  const sb = bounds(selected);
  const hs = 8 / zoom;

  const gridId = `grid-${grid}`;
  return (
    <div
      ref={wrap}
      className={`canvas ${drag?.kind === "pan" ? "grabbing" : space || tool === "hand" ? "panning" : tool === "select" ? "selecting" : tool === "zoomin" ? "zoomin" : tool === "zoomout" ? "zoomout" : "drawing"}`}
      tabIndex={0}
      aria-label="작화 영역"
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onContextMenu={(e) => e.preventDefault()}
    >
      <svg width="100%" height="100%">
        <defs>
          <pattern id={gridId} width={grid} height={grid} patternUnits="userSpaceOnUse">
            <circle cx={0} cy={0} r={0.9 / zoom} className="grid-dot" />
          </pattern>
        </defs>
        <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
          <rect x={0} y={0} width={page.width} height={page.height} className="page-bg" style={page.bg ? { fill: page.bg } : undefined} />
          {grid > 0 && zoom * grid >= 5 && <rect x={0} y={0} width={page.width} height={page.height} fill={`url(#${gridId})`} pointerEvents="none" />}
          <g className="items">{page.items.map((it) => renderItem(it, ctx))}</g>
          {/* selection */}
          <g className="sel-layer">
            {selected.map((it) => {
              const b = bounds([it])!;
              return <rect key={it.id} x={b.x - 2 / zoom} y={b.y - 2 / zoom} width={b.w + 4 / zoom} height={b.h + 4 / zoom} className={`sel-box ${it.locked ? "locked" : ""}`} style={{ strokeWidth: 1.2 / zoom }} />;
            })}
            {selected.length > 1 && sb && <rect x={sb.x - 5 / zoom} y={sb.y - 5 / zoom} width={sb.w + 10 / zoom} height={sb.h + 10 / zoom} className="sel-group" style={{ strokeWidth: 1 / zoom }} />}
            {one && !one.locked && (one.type === "line"
              ? [["nw", one.x, one.y], ["se", one.x + one.w, one.y + one.h]].map(([k, hx, hy]) => (
                  <rect key={k as string} data-handle={k as string} x={(hx as number) - hs / 2} y={(hy as number) - hs / 2} width={hs} height={hs} className="handle" style={{ strokeWidth: 1 / zoom }} />
                ))
              : HANDLES.map((k) => {
                  const hx = one.x + (k.includes("w") ? 0 : k.includes("e") ? one.w : one.w / 2);
                  const hy = one.y + (k.includes("n") ? 0 : k.includes("s") ? one.h : one.h / 2);
                  return <rect key={k} data-handle={k} x={hx - hs / 2} y={hy - hs / 2} width={hs} height={hs} className={`handle h-${k}`} style={{ strokeWidth: 1 / zoom }} />;
                }))}
            {drag?.kind === "draw" && (drag.type === "line"
              ? <line x1={drag.sx} y1={drag.sy} x2={drag.x} y2={drag.y} className="draw-preview" style={{ strokeWidth: 1.5 / zoom }} />
              : <rect x={Math.min(drag.sx, drag.x)} y={Math.min(drag.sy, drag.y)} width={Math.abs(drag.x - drag.sx)} height={Math.abs(drag.y - drag.sy)} className="draw-preview" style={{ strokeWidth: 1.5 / zoom }} />)}
            {drag?.kind === "zoom" && !drag.out && <rect x={Math.min(drag.sx, drag.x)} y={Math.min(drag.sy, drag.y)} width={Math.abs(drag.x - drag.sx)} height={Math.abs(drag.y - drag.sy)} className="zoombox" style={{ strokeWidth: 1.5 / zoom }} />}
            {drag?.kind === "marquee" && <rect x={Math.min(drag.sx, drag.x)} y={Math.min(drag.sy, drag.y)} width={Math.abs(drag.x - drag.sx)} height={Math.abs(drag.y - drag.sy)} className="marquee" style={{ strokeWidth: 1 / zoom }} />}
          </g>
        </g>
      </svg>
    </div>
  );
}

export function isTyping(): boolean {
  const a = document.activeElement as HTMLElement | null;
  if (!a) return false;
  return a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable;
}
