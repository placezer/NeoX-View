// Draws one screen item as SVG. Shared by the editor (no live values) and the runtime.
// High-performance HMI rules: calm gray by default; color only for state/abnormal,
// always with a text or symbol so color is never the only cue.
import type { CSSProperties, ReactNode } from "react";
import type { Item, Live, Tag, UserShape, UserSymbol } from "./types.ts";
import { alarmOf, formatValue } from "./logic.ts";
import { drawSymbol, infoOf, isUserSym, type SymState, type SymStateKind } from "./symbols.tsx";

export interface RenderCtx {
  tags: Map<string, Tag>;
  pageName: (id: string | null) => string;
  /** user symbols of the project */
  syms?: UserSymbol[];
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
      const info = infoOf(it.sym, ctx.syms);
      const kind = info.state;
      const val = kind === "val";
      const st: SymState | null = run && kind && !val && tag
        ? {
            on: lv?.value === 1 ? true : lv?.value === 0 ? false : null, bad: !!bad,
            alarm: !!(lv && alarmOf(tag, lv.value)), words: [tag.onText, tag.offText],
          }
        : null;
      const canAct = !!(ctx.onAction && kind === "sw" && tag?.write);
      const user = isUserSym(it.sym);
      const def = user ? ctx.syms?.find((u) => u.id === it.sym) : undefined;
      const al = val && run && tag && lv ? alarmOf(tag, lv.value) : null;
      return frame(
        it,
        <>
          <rect x={x} y={y} width={w} height={h} className="sym-hit" />
          {user ? drawUserSymbol(def, x, y, w, h, st) : drawSymbol(info.id, x, y, w, h, st, it.text)}
          {!info.inner && it.text && <text x={x + w + 4} y={y + 12} className="item-cap">{it.text}</text>}
          {val && run && tag && (
            <text x={cx} y={y + h + 14} textAnchor="middle" className={`item-cap sym-val ${al ? "sym-val-alarm" : ""}`}>
              {bad ? "? " : ""}{al ? (al === "hi" ? "▲ " : al === "lo" ? "▼ " : "! ") : ""}{formatValue(tag, lv?.value ?? null)}{tag.unit ? ` ${tag.unit}` : ""}
            </text>
          )}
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

const STATE_WORDS: Partial<Record<SymStateKind, [string, string]>> = {
  sw: ["투입", "개방"], run: ["운전", "정지"], trip: ["동작", "정상"],
};

/** Color a tinted shape takes for the state; undefined = its own color. */
function tintOf(kind: SymStateKind | "", st: SymState | null): string | undefined {
  if (!st || st.bad || st.on === null) return undefined;
  if (kind === "sw" || kind === "run") return st.on ? "var(--hmi-closed)" : "var(--hmi-open)";
  if (kind === "trip") return st.on ? "var(--hmi-alarm)" : undefined;
  if (kind === "lamp") return st.on ? "var(--hmi-on)" : "var(--hmi-off)";
  return undefined;
}

function shapeEl(s: UserShape, key: number, tint: string | undefined, st: SymState | null): ReactNode {
  const cx = s.x + s.w / 2;
  const cy = s.y + s.h / 2;
  const tf = s.rot ? `rotate(${s.rot} ${cx} ${cy})` : undefined;
  const fill = tint && s.fill ? tint : s.fill || "none";
  const stroke = tint && (s.stroke || !s.fill) ? tint : s.stroke || "none";
  switch (s.type) {
    case "rect":
      return <rect key={key} transform={tf} x={s.x} y={s.y} width={s.w} height={s.h} rx={2} style={{ fill, stroke, strokeWidth: s.sw }} />;
    case "ellipse":
      return <ellipse key={key} transform={tf} cx={cx} cy={cy} rx={Math.abs(s.w / 2)} ry={Math.abs(s.h / 2)} style={{ fill, stroke, strokeWidth: s.sw }} />;
    case "line":
      return <line key={key} transform={tf} x1={s.x} y1={s.y} x2={s.x + s.w} y2={s.y + s.h} style={{ stroke: tint || s.stroke || "var(--hmi-line)", strokeWidth: s.sw, strokeLinecap: "round" }} />;
    case "text":
      return <text key={key} transform={tf} x={s.x + 4} y={cy} dominantBaseline="central" style={{ fill: tint || s.color || "var(--hmi-text)", fontSize: s.fontSize }}>{s.text}</text>;
    case "symbol":
      // A library symbol inside follows the state only when it is marked to.
      return <g key={key} transform={tf}>{drawSymbol(s.sym, s.x, s.y, s.w, s.h, s.tint && st ? { ...st, words: undefined } : null, s.text)}</g>;
  }
}

/** A user symbol stretched into the box. Without a live state the "0" drawing is shown. */
export function drawUserSymbol(def: UserSymbol | undefined, x: number, y: number, w: number, h: number, st: SymState | null): ReactNode {
  if (!def) {
    return <><rect x={x} y={y} width={w} height={h} className="sym sym-bad" /><text x={x + w / 2} y={y + h / 2} textAnchor="middle" dominantBaseline="central" className="item-cap">?</text></>;
  }
  const on = st?.on === true;
  const tint = tintOf(def.state, st);
  // A library symbol inside that follows the state already writes the state word.
  const inner = def.shapes.some((s) => s.type === "symbol" && s.tint);
  const words = def.state === "lamp" || def.state === "sel" ? st?.words : def.state ? STATE_WORDS[def.state] : undefined;
  return (
    <>
      <g transform={`translate(${x} ${y}) scale(${w / def.w} ${h / def.h})`} className={st?.bad ? "usym-bad" : undefined}>
        {def.shapes.filter((s) => !s.when || (s.when === "on") === on).map((s, i) => shapeEl(s, i, s.tint ? tint : undefined, st))}
      </g>
      {st && words && !inner && <text x={x + w / 2} y={y + h + 14} textAnchor="middle" className="item-cap">{st.bad || st.on === null ? "?" : on ? words[0] || "ON" : words[1] || "OFF"}</text>}
    </>
  );
}
