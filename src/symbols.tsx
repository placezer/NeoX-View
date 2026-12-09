// Power single-line diagram symbols (IEC 60617 style), drawn in the item's box.
// Every symbol is vertical with its connection points at the top and bottom
// centre, so it snaps onto bus lines; rotate the item for horizontal runs.
// Plain strokes in the line color: they stay calm and only state-bearing
// symbols (disconnector, relay) change with a tag.
import type { ReactNode } from "react";

export type SymKind =
  | "tr" | "tr3" | "ct" | "pt" | "ds" | "fuse" | "la"
  | "gnd" | "relay" | "motor" | "gen" | "cap" | "load";

export interface SymInfo { id: SymKind; name: string; w: number; h: number; state?: boolean }

export const SYMBOLS: SymInfo[] = [
  { id: "tr", name: "변압기", w: 60, h: 100 },
  { id: "tr3", name: "3권선 변압기", w: 80, h: 100 },
  { id: "ct", name: "계기용 변류기 CT", w: 40, h: 60 },
  { id: "pt", name: "계기용 변압기 PT", w: 50, h: 80 },
  { id: "ds", name: "단로기 DS", w: 40, h: 70, state: true },
  { id: "fuse", name: "퓨즈 (PF)", w: 30, h: 70 },
  { id: "la", name: "피뢰기 LA", w: 40, h: 80 },
  { id: "gnd", name: "접지", w: 40, h: 40 },
  { id: "relay", name: "보호 계전기", w: 50, h: 40, state: true },
  { id: "motor", name: "전동기", w: 50, h: 70 },
  { id: "gen", name: "발전기", w: 50, h: 70 },
  { id: "cap", name: "진상 콘덴서 SC", w: 40, h: 60 },
  { id: "load", name: "부하", w: 40, h: 60 },
];
export const SYM_INFO = Object.fromEntries(SYMBOLS.map((s) => [s.id, s])) as Record<SymKind, SymInfo>;

export interface SymState {
  /** ds: closed (true) / open (false); relay: operated (true) */
  on: boolean | null;
  /** value not trustworthy (comm failure etc.) */
  bad: boolean;
  alarm: boolean;
}

/** Shape of a symbol in the box (x, y, w, h). `st` is null in the editor. */
export function drawSymbol(sym: SymKind, x: number, y: number, w: number, h: number, st: SymState | null, label: string): ReactNode {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const b = y + h;
  const S = { className: "sym" };
  const lead = (y1: number, y2: number) => <line x1={cx} y1={y1} x2={cx} y2={y2} {...S} />;
  switch (sym) {
    case "tr": {
      const r = Math.min(w / 2, h / 3.2);
      return <>{lead(y, cy - r * 1.6)}<circle cx={cx} cy={cy - r * 0.6} r={r} {...S} /><circle cx={cx} cy={cy + r * 0.6} r={r} {...S} />{lead(cy + r * 1.6, b)}</>;
    }
    case "tr3": {
      const r = Math.min(w / 3.2, h / 3.4);
      return (
        <>
          {lead(y, cy - r * 1.6)}
          <circle cx={cx} cy={cy - r * 0.6} r={r} {...S} />
          <circle cx={cx - r * 0.55} cy={cy + r * 0.45} r={r} {...S} />
          <circle cx={cx + r * 0.55} cy={cy + r * 0.45} r={r} {...S} />
          <line x1={cx - r * 0.55} y1={cy + r * 1.45} x2={cx - r * 0.55} y2={b} {...S} />
          <line x1={cx + r * 0.55} y1={cy + r * 1.45} x2={cx + r * 0.55} y2={b} {...S} />
        </>
      );
    }
    case "ct": {
      // line passes through a ring; a short lead to the meter on the right
      const r = Math.min(w / 2.6, h / 4);
      return <>{lead(y, b)}<circle cx={cx} cy={cy} r={r} {...S} /><line x1={cx + r} y1={cy} x2={x + w} y2={cy} {...S} /></>;
    }
    case "pt": {
      const r = Math.min(w / 3.4, h / 5.5);
      const c1 = y + h * 0.42;
      return (
        <>
          {lead(y, c1 - r)}
          <circle cx={cx} cy={c1} r={r} {...S} />
          <circle cx={cx} cy={c1 + r * 1.2} r={r} {...S} />
          {gnd(cx, c1 + r * 2.2, Math.min(w * 0.7, r * 2.2), b)}
        </>
      );
    }
    case "ds": {
      // Disconnector: blade from the bottom contact; closed = straight, open = swung out.
      const top = y + h * 0.25;
      const bot = y + h * 0.75;
      const closed = st ? st.on === true : true;
      const len = bot - top;
      const ang = closed ? 0 : -32;
      const ex = cx + len * Math.sin((-ang * Math.PI) / 180);
      const ey = bot - len * Math.cos((ang * Math.PI) / 180);
      const col = st && !st.bad && st.on !== null ? (closed ? "var(--hmi-closed)" : "var(--hmi-open)") : undefined;
      return (
        <>
          {lead(y, top)}
          <line x1={cx - w * 0.3} y1={top} x2={cx + w * 0.3} y2={top} {...S} />
          <line x1={cx} y1={bot} x2={ex} y2={ey} className={`sym sym-blade ${st?.bad ? "sym-bad" : ""}`} style={col ? { stroke: col } : undefined} />
          <circle cx={cx} cy={bot} r={2.5} className="sym-dot" />
          {lead(bot, b)}
          {st && <text x={x + w + 4} y={cy} dominantBaseline="central" className="item-cap">{st.bad ? "?" : closed ? "투입" : "개방"}</text>}
        </>
      );
    }
    case "fuse": {
      const fw = Math.min(w * 0.6, 16);
      return <>{lead(y, b)}<rect x={cx - fw / 2} y={y + h * 0.25} width={fw} height={h * 0.5} className="sym sym-box" /></>;
    }
    case "la": {
      const bw = Math.min(w * 0.55, 18);
      const t = y + h * 0.18;
      const bh = h * 0.42;
      return (
        <>
          {lead(y, t)}
          <rect x={cx - bw / 2} y={t} width={bw} height={bh} className="sym sym-box" />
          <path d={`M${cx} ${t + bh * 0.2} L${cx} ${t + bh * 0.75} M${cx - bw * 0.22} ${t + bh * 0.55} L${cx} ${t + bh * 0.78} L${cx + bw * 0.22} ${t + bh * 0.55}`} {...S} />
          {gnd(cx, t + bh, Math.min(w * 0.8, 26), b)}
        </>
      );
    }
    case "gnd":
      return gnd(cx, y, w * 0.9, b);
    case "relay": {
      const on = st?.on === true;
      return (
        <>
          <rect x={x} y={y} width={w} height={h} rx={2}
            className={`sym sym-box ${st?.bad ? "sym-bad" : ""} ${st?.alarm ? "sym-alarm" : ""}`}
            style={on && !st?.bad ? { fill: "var(--hmi-alarm-bg)" } : undefined} />
          <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central" className="sym-text">{label || "OCR"}</text>
          {st && <text x={cx} y={y + h + 14} textAnchor="middle" className="item-cap">{st.bad ? "?" : on ? "동작" : "정상"}</text>}
        </>
      );
    }
    case "motor":
    case "gen": {
      const r = Math.min(w / 2, h / 3);
      return (
        <>
          {lead(y, cy - r)}
          <circle cx={cx} cy={cy} r={r} {...S} />
          <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central" className="sym-text">{sym === "motor" ? "M" : "G"}</text>
          {sym === "gen" && <path d={`M${cx - r * 0.45} ${cy + r * 0.55} q${r * 0.22} ${-r * 0.25} ${r * 0.45} 0 t${r * 0.45} 0`} {...S} />}
        </>
      );
    }
    case "cap": {
      const pw = w * 0.8;
      const g = Math.max(4, h * 0.1);
      return (
        <>
          {lead(y, cy - g / 2)}
          <line x1={cx - pw / 2} y1={cy - g / 2} x2={cx + pw / 2} y2={cy - g / 2} className="sym sym-thick" />
          <line x1={cx - pw / 2} y1={cy + g / 2} x2={cx + pw / 2} y2={cy + g / 2} className="sym sym-thick" />
          {lead(cy + g / 2, b)}
        </>
      );
    }
    case "load": {
      const aw = Math.min(w * 0.7, 20);
      return <>{lead(y, b - aw)}<path d={`M${cx - aw / 2} ${b - aw} L${cx + aw / 2} ${b - aw} L${cx} ${b} Z`} className="sym sym-fill" /></>;
    }
  }
}

function gnd(cx: number, top: number, gw: number, b: number): ReactNode {
  const s = Math.max(4, (b - top) * 0.18);
  const y0 = b - s * 2.2;
  return (
    <>
      <line x1={cx} y1={top} x2={cx} y2={y0} className="sym" />
      <line x1={cx - gw / 2} y1={y0} x2={cx + gw / 2} y2={y0} className="sym" />
      <line x1={cx - gw / 3.2} y1={y0 + s} x2={cx + gw / 3.2} y2={y0 + s} className="sym" />
      <line x1={cx - gw / 8} y1={y0 + s * 2} x2={cx + gw / 8} y2={y0 + s * 2} className="sym" />
    </>
  );
}
