// Draws one screen item as SVG. Shared by the editor (no live values) and the runtime.
// High-performance HMI rules: calm gray by default; color only for state/abnormal,
// always with a text or symbol so color is never the only cue.
import type { CSSProperties, ReactNode } from "react";
import type { Item, Live, Tag } from "./types.ts";
import { alarmOf, formatValue } from "./logic.ts";
import { drawSymbol, SYM_INFO } from "./symbols.tsx";

export interface RenderCtx {
  tags: Map<string, Tag>;
  pageName: (id: string | null) => string;
  /** live value of a tag; absent in the editor */
  live?: (tag: Tag | undefined) => Live;
  onAction?: (item: Item) => void;
}

const QTEXT: Record<string, string> = {
  bad: "통신 실패",
  stale: "통신 끊김",
  deviceerror: "장치 거부",
  offline: "NetHub 끊김",
  nodata: "값 없음",
  init: "읽는 중",
  null: "주소 없음",
};

function frame(it: Item, child: ReactNode, extra?: { className?: string; onClick?: () => void; title?: string }) {
  const cx = it.x + it.w / 2;
  const cy = it.y + it.h / 2;
  return (
    <g
      key={it.id}
      data-id={it.id}
      transform={it.rot ? `rotate(${it.rot} ${cx} ${cy})` : undefined}
      className={extra?.className}
      onClick={extra?.onClick}
      role={extra?.onClick ? "button" : undefined}
      tabIndex={extra?.onClick ? 0 : undefined}
      onKeyDown={extra?.onClick ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); extra.onClick!(); } } : undefined}
    >
      {extra?.title && <title>{extra.title}</title>}
      {child}
    </g>
  );
}

const txt = (it: Item, fallback = "var(--hmi-text)"): CSSProperties => ({ fill: it.color || fallback, fontSize: it.fontSize });

export function renderItem(it: Item, ctx: RenderCtx): ReactNode {
  const tag = it.tag ? ctx.tags.get(it.tag) : undefined;
  const lv = ctx.live?.(tag);
  const run = !!ctx.live;
  const bad = run && lv && lv.quality !== "good";
  const qMark = bad ? QTEXT[lv!.quality] ?? lv!.quality : "";
  const { x, y, w, h } = it;
  const cx = x + w / 2;
  const cy = y + h / 2;

  switch (it.type) {
    case "rect":
      return frame(it, <rect x={x} y={y} width={w} height={h} rx={2} style={{ fill: it.fill || "none", stroke: it.stroke || "none", strokeWidth: it.sw }} />);
    case "ellipse":
      return frame(it, <ellipse cx={cx} cy={cy} rx={Math.abs(w / 2)} ry={Math.abs(h / 2)} style={{ fill: it.fill || "none", stroke: it.stroke || "none", strokeWidth: it.sw }} />);
    case "line":
      return frame(it, <line x1={x} y1={y} x2={x + w} y2={y + h} style={{ stroke: it.stroke || "var(--hmi-line)", strokeWidth: it.sw, strokeLinecap: "round" }} />);
    case "text":
      return frame(it, <text x={x + 4} y={cy} dominantBaseline="central" style={txt(it)}>{it.text}</text>);

    case "value": {
      const al = run && tag && lv ? alarmOf(tag, lv.value) : null;
      const shown = !run ? (tag ? tag.name : "태그 선택") : formatValue(tag, lv?.value ?? null);
      const cls = `hv ${al ? "hv-alarm" : ""} ${bad ? "hv-bad" : ""}`;
      return frame(
        it,
        <>
          <rect x={x} y={y} width={w} height={h} rx={3} className="hv-box" style={it.fill ? { fill: it.fill } : undefined} />
          {al && <text x={x + 6} y={cy} dominantBaseline="central" className="hv-sym" style={{ fontSize: it.fontSize * 0.75 }}>{al === "hi" ? "▲" : al === "lo" ? "▼" : "!"}</text>}
          <text x={x + w - 6 - (tag?.unit ? it.fontSize * 0.6 * Math.max(2, tag.unit.length) : 0)} y={cy} textAnchor="end" dominantBaseline="central" className="hv-num" style={txt(it)}>
            {bad && lv?.value !== null ? "? " : ""}{shown}
          </text>
          {tag?.unit && <text x={x + w - 6} y={cy} textAnchor="end" dominantBaseline="central" className="hv-unit" style={{ fontSize: it.fontSize * 0.6 }}>{tag.unit}</text>}
          {bad && <text x={x + 2} y={y + h + 12} className="hv-q">⚠ {qMark}</text>}
        </>,
        { className: cls, title: tag ? `${tag.name} ${tag.desc}`.trim() + (qMark ? ` · ${qMark}` : "") : undefined },
      );
    }

    case "lamp": {
      const on = run ? lv?.value === 1 : false;
      const al = run && tag && lv ? alarmOf(tag, lv.value) : null;
      const color = on ? it.onColor || "var(--hmi-on)" : it.offColor || "var(--hmi-off)";
      const r = Math.min(Math.abs(w), Math.abs(h)) / 2;
      const label = it.text || (tag ? (on ? tag.onText : tag.offText) : "");
      return frame(
        it,
        <>
          <circle cx={cx} cy={cy} r={r} style={{ fill: bad ? "var(--hmi-off)" : color }} className={`lamp ${bad ? "q-bad" : ""} ${al ? "lamp-alarm" : ""}`} />
          {bad && <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central" className="lamp-q">?</text>}
          {run && !bad && <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central" className="lamp-mark">{on ? "●" : "○"}</text>}
          {label && <text x={cx} y={y + h + 14} textAnchor="middle" className="item-cap">{run ? (on ? tag?.onText : tag?.offText) || label : label}</text>}
        </>,
        { title: tag ? tag.name + (qMark ? ` · ${qMark}` : "") : undefined },
      );
    }

    case "breaker": {
      // Korean power convention: closed (투입) red filled, open (개방) green outline.
      const closed = run ? lv?.value === 1 : true;
      const c = closed ? it.onColor || "var(--hmi-closed)" : it.offColor || "var(--hmi-open)";
      const label = run ? (bad ? "?" : closed ? "투입" : "개방") : "CB";
      return frame(
        it,
        <>
          <rect x={x} y={y} width={w} height={h} rx={3} style={{ fill: bad ? "none" : closed ? c : "none", stroke: bad ? "var(--hmi-off)" : c, strokeWidth: 3, strokeDasharray: bad ? "5 4" : undefined }} />
          <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central" className="brk-text" style={{ fill: closed && !bad ? "#fff" : "var(--hmi-text)" }}>{label}</text>
          {it.text && <text x={cx} y={y + h + 14} textAnchor="middle" className="item-cap">{it.text}</text>}
        </>,
        {
          className: ctx.onAction && tag?.write ? "clickable" : undefined,
          onClick: ctx.onAction && tag?.write ? () => ctx.onAction!(it) : undefined,
          title: tag ? `${tag.name}${tag.write ? " · 눌러서 투입/개방" : ""}${qMark ? ` · ${qMark}` : ""}` : undefined,
        },
      );
    }

    case "symbol": {
      const info = SYM_INFO[it.sym] ?? SYM_INFO.tr;
      const st = run && info.state && tag
        ? { on: lv?.value === 1 ? true : lv?.value === 0 ? false : null, bad: !!bad, alarm: !!(lv && alarmOf(tag, lv.value)) }
        : null;
      const canAct = !!(ctx.onAction && info.state && it.sym === "ds" && tag?.write);
      return frame(
        it,
        <>
          <rect x={x} y={y} width={w} height={h} className="sym-hit" />
          {drawSymbol(info.id, x, y, w, h, st, it.text)}
          {it.sym !== "relay" && it.text && <text x={x + w + 4} y={y + 12} className="item-cap">{it.text}</text>}
        </>,
        {
          className: canAct ? "clickable" : undefined,
          onClick: canAct ? () => ctx.onAction!(it) : undefined,
          title: `${info.name}${tag ? ` · ${tag.name}` : ""}${canAct ? " · 눌러서 투입/개방" : ""}${tag && qMark ? ` · ${qMark}` : ""}`,
        },
      );
    }

    case "bar": {
      const v = run && typeof lv?.value === "number" ? lv.value : (it.min + it.max) / 2;
      const span = it.max - it.min || 1;
      const ratio = Math.max(0, Math.min(1, (v - it.min) / span));
      const al = run && tag && lv ? alarmOf(tag, lv.value) : null;
      const fh = (h - 4) * ratio;
      return frame(
        it,
        <>
          <rect x={x} y={y} width={w} height={h} rx={2} className="bar-frame" />
          <rect x={x + 2} y={y + h - 2 - fh} width={Math.max(0, w - 4)} height={fh} className={`bar-fill ${al ? "bar-alarm" : ""} ${bad ? "q-bad" : ""}`} />
          {tag?.hi !== null && tag?.hi !== undefined && <line x1={x - 4} x2={x + w + 4} y1={y + h - 2 - (h - 4) * Math.max(0, Math.min(1, (tag.hi - it.min) / span))} y2={y + h - 2 - (h - 4) * Math.max(0, Math.min(1, (tag.hi - it.min) / span))} className="bar-limit" />}
          <text x={cx} y={y + h + 14} textAnchor="middle" className="item-cap">{run ? formatValue(tag, lv?.value ?? null) : it.text || tag?.name || "막대"}</text>
        </>,
      );
    }

    case "button": {
      const can = !!ctx.onAction;
      return frame(
        it,
        <>
          <rect x={x} y={y} width={w} height={h} rx={6} className="btn-shape" style={it.fill ? { fill: it.fill } : undefined} />
          <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central" style={txt(it)} className="btn-label">{it.text}</text>
        </>,
        { className: can ? "clickable" : undefined, onClick: can ? () => ctx.onAction!(it) : undefined, title: tag ? `${tag.name} 출력` : "태그를 연결하세요" },
      );
    }

    case "link": {
      const can = !!ctx.onAction;
      return frame(
        it,
        <>
          <rect x={x} y={y} width={w} height={h} rx={6} className="link-shape" style={it.fill ? { fill: it.fill } : undefined} />
          <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central" style={txt(it, "var(--hmi-link)")}>{it.text || ctx.pageName(it.target)} →</text>
        </>,
        { className: can ? "clickable" : undefined, onClick: can ? () => ctx.onAction!(it) : undefined, title: `화면 이동: ${ctx.pageName(it.target)}` },
      );
    }
  }
}
