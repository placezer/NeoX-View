// Power single-line diagram symbols, drawn in the item's box. The catalogue
// (names, standards, tag behaviour) is in symbolList.ts; this file only draws.
// Symbols are vertical with their connection points at the top and bottom centre,
// so they snap onto bus lines; rotate the item for horizontal runs.
// Plain strokes in the line color: they stay calm, and only state-bearing symbols
// change with a tag, always with a word beside the color.
import type { ReactNode } from "react";
import { symInfo, type SymKind } from "./symbolList.ts";

export * from "./symbolList.ts";

export interface SymState {
  /** sw: closed / open; trip: operated; run: running; lamp: lit; sel: first source. null = no value */
  on: boolean | null;
  /** value not trustworthy (comm failure etc.) */
  bad: boolean;
  alarm: boolean;
  /** the tag's ON and OFF words, shown by sel and lamp symbols */
  words?: [string, string];
}

const CLOSED = "var(--hmi-closed)";
const OPEN = "var(--hmi-open)";

/** Rough text width in units of the font size (Hangul and CJK are wide). */
function textLen(s: string): number {
  let n = 0;
  for (const ch of s) n += ch.charCodeAt(0) > 0x2e80 ? 1 : 0.62;
  return n;
}

/** Shape of a symbol in the box (x, y, w, h). `st` is null in the editor and for symbols without a tag. */
export function drawSymbol(sym: SymKind, x: number, y: number, w: number, h: number, st: SymState | null, label: string): ReactNode {
  const info = symInfo(sym);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const b = y + h;

  const on = st?.on === true;
  const known = !!st && !st.bad && st.on !== null;
  const badCls = st?.bad ? " sym-bad" : "";
  /** closed/running red, open/stopped green (Korean power convention); undefined = line color */
  const stCol = known ? (on ? CLOSED : OPEN) : undefined;
  const stStyle = stCol ? { stroke: stCol } : undefined;
  const text = label || info.label;

  const L = (x1: number, y1: number, x2: number, y2: number, cls = "sym") => <line x1={x1} y1={y1} x2={x2} y2={y2} className={cls} />;
  const lead = (y1: number, y2: number) => L(cx, y1, cx, y2);
  const P = (d: string, cls = "sym") => <path d={d} className={cls} />;
  const C = (px: number, py: number, r: number, cls = "sym") => <circle cx={px} cy={py} r={r} className={cls} />;
  /** text centred at (px, py), shrunk to fit `room` pixels */
  const T = (s: string, px: number, py: number, room: number, fill?: string) => (
    <text x={px} y={py} textAnchor="middle" dominantBaseline="central" className="sym-text"
      style={{ fontSize: Math.max(7, Math.min(15, room / Math.max(1.3, textLen(s)))), fill }}>{s}</text>
  );
  /** state word to the right of the symbol (runtime only) */
  const cap = (onWord: string, offWord: string) =>
    st && <text x={x + w + 4} y={cy} dominantBaseline="central" className="item-cap">{st.bad || st.on === null ? "?" : on ? onWord : offWord}</text>;
  const swCap = () => cap("투입", "개방");
  const runCap = () => cap("운전", "정지");
  const tri = (px: number, py: number, s: number, down: boolean, cls = "sym sym-fill") =>
    P(`M${px - s / 2} ${py} L${px + s / 2} ${py} L${px} ${py + (down ? s : -s)} Z`, cls);
  const hcoil = (xc: number, yc: number, cw: number, n: number, down: boolean) => {
    const r = cw / (2 * n);
    return P(`M${xc - cw / 2} ${yc}` + ` a${r} ${r} 0 0 ${down ? 0 : 1} ${2 * r} 0`.repeat(n));
  };
  const vcoil = (xc: number, y0: number, len: number, n: number) => {
    const r = len / (2 * n);
    return P(`M${xc} ${y0}` + ` a${r} ${r} 0 0 1 0 ${2 * r}`.repeat(n));
  };
  const zig = (y0: number, y1: number, amp: number, n: number) => {
    const step = (y1 - y0) / n;
    let d = `M${cx} ${y0}`;
    for (let i = 0; i < n; i++) d += ` L${cx + (i % 2 ? -amp : amp)} ${y0 + (i + 0.5) * step}`;
    return P(`${d} L${cx} ${y1}`);
  };
  const sine = (px: number, py: number, sw: number) => P(`M${px - sw} ${py} q${sw / 2} ${-sw * 0.9} ${sw} 0 t${sw} 0`);
  const dcMark = (px: number, py: number, sw: number) => <>{L(px - sw, py - 2.5, px + sw, py - 2.5)}{L(px - sw, py + 2.5, px + sw, py + 2.5)}</>;
  const plates = (yc: number, pw: number, g: number) => (
    <>{L(cx - pw / 2, yc - g / 2, cx + pw / 2, yc - g / 2, "sym sym-thick")}{L(cx - pw / 2, yc + g / 2, cx + pw / 2, yc + g / 2, "sym sym-thick")}</>
  );
  const chev = (yc: number, up: boolean) => {
    const s = Math.min(w * 0.2, 6);
    return P(`M${cx - s} ${yc + (up ? s : -s)} L${cx} ${yc} L${cx + s} ${yc + (up ? s : -s)}`);
  };

  /** Switch with a blade hinged at the bottom contact. Drawn open without a tag (the usual way to draw a switch). */
  const blade = (deco: "ds" | "cb" | "lbs" | "mc" | "sw" | "cos", o: { top?: number; bot?: number; ground?: boolean } = {}) => {
    const top = o.top ?? y + h * 0.25;
    const bot = o.bot ?? y + h * 0.75;
    const len = bot - top;
    const s = Math.min(w * 0.16, 6);
    const fw = Math.min(w * 0.24, 9);
    const bar = deco === "ds" || deco === "lbs";
    return (
      <>
        {lead(y, top)}
        {bar && L(cx - w * 0.3, top, cx + w * 0.3, top)}
        {deco === "cb" && P(`M${cx - s} ${top - s} L${cx + s} ${top + s} M${cx + s} ${top - s} L${cx - s} ${top + s}`)}
        {deco === "lbs" && C(cx, top + s * 0.7, s * 0.7)}
        {deco === "mc" && P(`M${cx} ${top - 2 * s} A${s} ${s} 0 0 0 ${cx} ${top}`)}
        <g transform={`rotate(${st && on ? 0 : 30} ${cx} ${bot})`}>
          <line x1={cx} y1={bot} x2={cx} y2={top + (deco === "lbs" ? s * 1.4 : 0)} className={`sym sym-blade${badCls}`} style={stStyle} />
          {deco === "cos" && <rect x={cx - fw / 2} y={top + len * 0.2} width={fw} height={len * 0.55} className="sym sym-box" style={stStyle} />}
        </g>
        <circle cx={cx} cy={bot} r={2.5} className="sym-dot" />
        {o.ground ? gnd(cx, bot, Math.min(w * 0.8, 26), b) : lead(bot, b)}
        {swCap()}
      </>
    );
  };

  /** Breaker drawn as a square with its number or letter inside: filled when closed. */
  const boxBreaker = (drawOut: boolean) => {
    const side = Math.min(w * 0.8, h * (drawOut ? 0.4 : 0.5));
    const t = cy - side / 2;
    const fill = known ? (on ? CLOSED : "none") : "var(--hmi-box)";
    return (
      <>
        {lead(y, t)}
        {drawOut && <>{chev(y + h * 0.1, true)}{chev(y + h * 0.1 + 5, true)}{chev(b - h * 0.1, false)}{chev(b - h * 0.1 - 5, false)}</>}
        <rect x={cx - side / 2} y={t} width={side} height={side} rx={2} className={`sym sym-blade${badCls}`} style={{ fill, stroke: stCol }} />
        {T(text, cx, cy, side - 4, known && on ? "#fff" : undefined)}
        {lead(t + side, b)}
        {swCap()}
      </>
    );
  };

  /** ANSI low-voltage breaker: an arc between the contacts. */
  const arcBreaker = (drawOut: boolean) => {
    const t = y + h * (drawOut ? 0.3 : 0.25);
    const bt = b - (t - y);
    return (
      <>
        {lead(y, t)}
        {drawOut && <>{chev(y + h * 0.08, true)}{chev(y + h * 0.08 + 5, true)}{chev(b - h * 0.08, false)}{chev(b - h * 0.08 - 5, false)}</>}
        <g transform={`rotate(${st && on ? 0 : 22} ${cx} ${bt})`}>
          <path d={`M${cx} ${t} Q${cx + w * 0.5} ${cy} ${cx} ${bt}`} className={`sym sym-blade${badCls}`} style={stStyle} />
        </g>
        {lead(bt, b)}
        {swCap()}
      </>
    );
  };

  const twoCircles = (r: number) => (
    <>{lead(y, cy - r * 1.6)}{C(cx, cy - r * 0.6, r)}{C(cx, cy + r * 0.6, r)}{lead(cy + r * 1.6, b)}</>
  );
  const delta = (px: number, py: number, q: number, open = false) =>
    P(`M${px - q} ${py + q * 0.7} L${px} ${py - q} L${px + q} ${py + q * 0.7} ${open ? `L${px - q * 0.3} ${py + q * 0.7}` : "Z"}`);
  const wye = (px: number, py: number, q: number) =>
    P(`M${px} ${py} L${px} ${py + q} M${px} ${py} L${px - q * 0.85} ${py - q * 0.6} M${px} ${py} L${px + q * 0.85} ${py - q * 0.6}`);

  const d = info.draw;
  switch (d) {
    // ------------------------------------------------ transformers, reactors, resistors
    case "tr":
      return twoCircles(Math.min(w / 2, h / 3.2));
    case "trdy": {
      const r = Math.min(w / 2, h / 3.2);
      return <>{twoCircles(r)}{delta(cx, cy - r * 0.75, r * 0.38)}{wye(cx, cy + r * 0.75, r * 0.4)}</>;
    }
    case "troltc": {
      const r = Math.min(w / 2, h / 3.2);
      const k = r * 1.35;
      return (
        <>
          {twoCircles(r)}
          {L(cx - k, cy + k, cx + k, cy - k)}
          {P(`M${cx + k} ${cy - k} l${-r * 0.42} ${r * 0.1} l${r * 0.32} ${r * 0.32} Z`, "sym sym-fill")}
        </>
      );
    }
    case "tr3": {
      const r = Math.min(w / 3.2, h / 3.4);
      return (
        <>
          {lead(y, cy - r * 1.6)}
          {C(cx, cy - r * 0.6, r)}
          {C(cx - r * 0.55, cy + r * 0.45, r)}
          {C(cx + r * 0.55, cy + r * 0.45, r)}
          {L(cx - r * 0.55, cy + r * 1.45, cx - r * 0.55, b)}
          {L(cx + r * 0.55, cy + r * 1.45, cx + r * 0.55, b)}
        </>
      );
    }
    case "trw": {
      const cw = Math.min(w * 0.85, 52);
      const r = cw / 8;
      const y1 = cy - 2.5 - r;
      const y2 = cy + 2.5 + r;
      return <>{lead(y, y1)}{hcoil(cx, y1, cw, 4, true)}{hcoil(cx, y2, cw, 4, false)}{lead(y2, b)}</>;
    }
    case "trauto": {
      const r = Math.min(w / 2.4, h / 3.4);
      return (
        <>
          {lead(y, cy - r * 0.2)}
          {C(cx, cy, r)}
          {P(`M${cx} ${cy - r * 0.2} A${r * 0.9} ${r * 0.9} 0 0 1 ${cx + r} ${cy + r * 0.45}`)}
          {L(cx + r, cy + r * 0.45, x + w, cy + r * 0.45)}
          {lead(cy + r, b)}
        </>
      );
    }
    case "gtr": {
      const r = Math.min(w / 2.4, h / 3.6);
      const c1 = y + h * 0.42;
      const q = r * 0.45;
      return (
        <>
          {lead(y, c1 - r)}
          {C(cx, c1, r)}
          {P(`M${cx - q} ${c1 - q} L${cx + q} ${c1 - q} L${cx - q} ${c1 + q} L${cx + q} ${c1 + q}`)}
          {gnd(cx, c1 + r, Math.min(w * 0.7, 26), b)}
        </>
      );
    }
    case "react":
      return <>{lead(y, y + h * 0.2)}{vcoil(cx, y + h * 0.2, h * 0.6, 4)}{lead(y + h * 0.8, b)}</>;
    case "reactc": {
      const r = Math.min(w * 0.42, h * 0.3);
      return <>{lead(y, cy)}{L(cx, cy, cx - r, cy)}{P(`M${cx - r} ${cy} A${r} ${r} 0 1 0 ${cx} ${cy - r}`)}{lead(cy + r, b)}</>;
    }
    case "res": {
      const fw = Math.min(w * 0.6, 16);
      return <>{lead(y, y + h * 0.25)}<rect x={cx - fw / 2} y={y + h * 0.25} width={fw} height={h * 0.5} className="sym" />{lead(y + h * 0.75, b)}</>;
    }
    case "resz":
      return <>{lead(y, y + h * 0.2)}{zig(y + h * 0.2, y + h * 0.8, Math.min(w * 0.4, 9), 6)}{lead(y + h * 0.8, b)}</>;
    case "ngr": {
      const fw = Math.min(w * 0.5, 16);
      return (
        <>
          {lead(y, y + h * 0.15)}
          <rect x={cx - fw / 2} y={y + h * 0.15} width={fw} height={h * 0.42} className="sym" />
          {gnd(cx, y + h * 0.57, Math.min(w * 0.8, 26), b)}
        </>
      );
    }
    case "ngrz":
      return <>{lead(y, y + h * 0.12)}{zig(y + h * 0.12, y + h * 0.57, Math.min(w * 0.35, 9), 6)}{gnd(cx, y + h * 0.57, Math.min(w * 0.8, 26), b)}</>;

    // ------------------------------------------------ instrument transformers
    case "ct": {
      // line passes through a ring; a short lead to the meter on the right
      const r = Math.min(w / 2.6, h / 4);
      return <>{lead(y, b)}{C(cx, cy, r)}{L(cx + r, cy, x + w, cy)}</>;
    }
    case "ct2": {
      const r = Math.min(w / 2.6, h / 6);
      return (
        <>
          {lead(y, b)}
          {C(cx, cy - r * 1.15, r)}{L(cx + r, cy - r * 1.15, x + w, cy - r * 1.15)}
          {C(cx, cy + r * 1.15, r)}{L(cx + r, cy + r * 1.15, x + w, cy + r * 1.15)}
        </>
      );
    }
    case "ctw": {
      const len = Math.min(h * 0.5, 28);
      const xc = cx + 5;
      return (
        <>
          {lead(y, b)}
          {vcoil(xc, cy - len / 2, len, 2)}
          {L(xc, cy - len / 2, x + w, cy - len / 2)}
          {L(xc, cy + len / 2, x + w, cy + len / 2)}
        </>
      );
    }
    case "zct": {
      const rx = w * 0.36;
      const ry = Math.min(h * 0.15, 9);
      const sy = y + h * 0.22;
      return (
        <>
          {lead(y, b)}
          <ellipse cx={cx} cy={cy + ry} rx={rx} ry={ry} className="sym" />
          {[-5, 0, 5].map((o) => <line key={o} x1={cx - 5} y1={sy + o + 4} x2={cx + 5} y2={sy + o - 4} className="sym" />)}
          {L(cx + rx, cy + ry, x + w, cy + ry)}
        </>
      );
    }
    case "pt": {
      const r = Math.min(w / 3.4, h / 5.5);
      const c1 = y + h * 0.42;
      return <>{lead(y, c1 - r)}{C(cx, c1, r)}{C(cx, c1 + r * 1.2, r)}{gnd(cx, c1 + r * 2.2, Math.min(w * 0.7, r * 2.2), b)}</>;
    }
    case "ptw": {
      const cw = Math.min(w * 0.75, 40);
      const r = cw / 8;
      const y1 = y + h * 0.32;
      const y2 = y1 + 2 * r + 5;
      return <>{lead(y, y1)}{hcoil(cx, y1, cw, 4, true)}{hcoil(cx, y2, cw, 4, false)}{gnd(cx, y2, Math.min(w * 0.6, 22), b)}</>;
    }
    case "gpt": {
      // primary star earthed, secondary star, tertiary open delta
      const r = Math.min(w / 3.6, h / 3.8);
      const c1 = y + h * 0.4;
      const c2 = c1 + r * 1.05;
      const gx = x + w * 0.1;
      return (
        <>
          {lead(y, c1 - r)}
          {C(cx, c1, r)}{wye(cx, c1, r * 0.42)}
          {C(cx - r * 0.55, c2, r)}{wye(cx - r * 0.75, c2 + r * 0.2, r * 0.36)}
          {C(cx + r * 0.55, c2, r)}{delta(cx + r * 0.8, c2 + r * 0.25, r * 0.34, true)}
          {L(cx - r, c1, gx, c1)}
          {gnd(gx, c1, w * 0.18, c1 + r * 1.2)}
        </>
      );
    }
    case "cvt": {
      const g = Math.max(4, h * 0.06);
      const pw = w * 0.4;
      const c1 = y + h * 0.25;
      const c2 = y + h * 0.55;
      const ym = (c1 + c2) / 2;
      const r = w * 0.1;
      return (
        <>
          {lead(y, c1 - g / 2)}{plates(c1, pw, g)}{lead(c1 + g / 2, c2 - g / 2)}{plates(c2, pw, g)}
          {gnd(cx, c2 + g / 2, w * 0.4, b)}
          {L(cx, ym, cx + w * 0.2, ym)}
          {C(cx + w * 0.2 + r, ym, r)}{C(cx + w * 0.2 + r * 2.2, ym, r)}
        </>
      );
    }
    case "tbox": {
      const t = y + h * 0.2;
      return (
        <>
          {lead(y, t)}
          <rect x={x} y={t} width={w} height={h * 0.6} rx={2} className={`sym sym-box${badCls}`} style={stStyle} />
          {T(text, cx, cy, w - 8)}
          {lead(t + h * 0.6, b)}
          {info.state === "run" && runCap()}
        </>
      );
    }

    // ------------------------------------------------ breakers and switches
    case "ds": return blade("ds");
    case "cb": return blade("cb");
    case "lbs": return blade("lbs");
    case "mc": return blade("mc");
    case "sw": return blade("sw");
    case "cos": return blade("cos");
    case "es": return blade("ds", { ground: true });
    case "elb": {
      const bot = y + h * 0.7;
      return <>{blade("cb", { top: y + h * 0.22, bot })}<ellipse cx={cx} cy={(bot + b) / 2 + 1} rx={w * 0.24} ry={Math.min((b - bot) * 0.28, 5)} className="sym" /></>;
    }
    case "lbsf": {
      const fw = Math.min(w * 0.5, 14);
      return (
        <>
          <rect x={cx - fw / 2} y={y + h * 0.66} width={fw} height={h * 0.24} className="sym sym-box" />
          {blade("lbs", { top: y + h * 0.18, bot: y + h * 0.56 })}
        </>
      );
    }
    case "cbbox": return boxBreaker(false);
    case "cbdraw": return boxBreaker(true);
    case "arc": return arcBreaker(false);
    case "arcdraw": return arcBreaker(true);
    case "sel": {
      // Changeover: two sources on top, load at the bottom.
      const xa = x + w * 0.22;
      const xb = x + w * 0.78;
      const top = y + h * 0.3;
      const bot = y + h * 0.75;
      const unknown = !!st && (st.bad || st.on === null);
      const tx = unknown ? cx : !st || on ? xa : xb;
      return (
        <>
          {L(xa, y, xa, top)}{L(xb, y, xb, top)}
          <circle cx={xa} cy={top} r={2.5} className="sym-dot" /><circle cx={xb} cy={top} r={2.5} className="sym-dot" />
          <line x1={cx} y1={bot} x2={tx} y2={unknown ? top + 6 : top} className={`sym sym-blade${badCls}`} />
          <circle cx={cx} cy={bot} r={2.5} className="sym-dot" />
          {lead(bot, b)}
          {cap(st?.words?.[0] || "1측", st?.words?.[1] || "2측")}
        </>
      );
    }

    // ------------------------------------------------ fuses, arresters, earthing
    case "fuse": {
      const fw = Math.min(w * 0.6, 16);
      return <><rect x={cx - fw / 2} y={y + h * 0.25} width={fw} height={h * 0.5} className="sym sym-box" />{lead(y, b)}</>;
    }
    case "fusez": {
      const t = y + h * 0.22;
      const half = h * 0.28;
      const a = Math.min(w * 0.7, 16);
      return <>{lead(y, t)}{P(`M${cx} ${t} q${a} ${half / 2} 0 ${half} q${-a} ${half / 2} 0 ${half}`)}{lead(t + half * 2, b)}</>;
    }
    case "la": {
      const bw = Math.min(w * 0.55, 18);
      const t = y + h * 0.18;
      const bh = h * 0.42;
      return (
        <>
          {lead(y, t)}
          <rect x={cx - bw / 2} y={t} width={bw} height={bh} className="sym sym-box" />
          {P(`M${cx} ${t + bh * 0.2} L${cx} ${t + bh * 0.75} M${cx - bw * 0.22} ${t + bh * 0.55} L${cx} ${t + bh * 0.78} L${cx + bw * 0.22} ${t + bh * 0.55}`)}
          {gnd(cx, t + bh, Math.min(w * 0.8, 26), b)}
        </>
      );
    }
    case "lagap": {
      const a = Math.min(w * 0.3, 9);
      const t = y + h * 0.2;
      const g = Math.max(3, h * 0.06);
      return (
        <>
          {lead(y, t)}
          {tri(cx, t, a, true)}
          {tri(cx, t + a * 2 + g, a, false)}
          {gnd(cx, t + a * 2 + g, Math.min(w * 0.8, 26), b)}
        </>
      );
    }
    case "gnd":
      return gnd(cx, y, w * 0.9, b);
    case "gndf": {
      const gw = w * 0.8;
      const s = Math.max(5, h * 0.25);
      const y0 = b - s;
      return (
        <>
          {lead(y, y0)}
          {L(cx - gw / 2, y0, cx + gw / 2, y0)}
          {[-1, 0, 1].map((k) => <line key={k} x1={cx + k * gw * 0.4} y1={y0} x2={cx + k * gw * 0.4 - s * 0.6} y2={b} className="sym" />)}
        </>
      );
    }

    // ------------------------------------------------ relays, meters, lamps
    case "relay":
      return (
        <>
          <rect x={x} y={y} width={w} height={h} rx={2}
            className={`sym sym-box${badCls} ${st?.alarm ? "sym-alarm" : ""}`}
            style={on && !st?.bad ? { fill: "var(--hmi-alarm-bg)" } : undefined} />
          {T(text, cx, cy, w - 8)}
          {info.state === "trip" && st && <text x={cx} y={y + h + 14} textAnchor="middle" className="item-cap">{st.bad ? "?" : on ? "동작" : "정상"}</text>}
        </>
      );
    case "circ": {
      const r = Math.min(w, h) / 2;
      return (
        <>
          <circle cx={cx} cy={cy} r={r}
            className={`sym sym-box${badCls} ${st?.alarm ? "sym-alarm" : ""}`}
            style={info.state === "trip" && on && !st?.bad ? { fill: "var(--hmi-alarm-bg)" } : undefined} />
          {T(text, cx, cy, r * 1.7)}
          {info.state === "trip" && st && <text x={cx} y={cy + r + 14} textAnchor="middle" className="item-cap">{st.bad ? "?" : on ? "동작" : "정상"}</text>}
        </>
      );
    }
    case "whm":
      return (
        <>
          <rect x={x} y={y} width={w} height={h} rx={2} className={`sym sym-box${badCls}`} />
          {L(x, y + h * 0.24, x + w, y + h * 0.24)}
          {T(text, cx, y + h * 0.62, w - 8)}
        </>
      );
    case "lampx": {
      const r = Math.min(w, h) / 2;
      const k = r * 0.707;
      const lit = known && on;
      return (
        <>
          <circle cx={cx} cy={cy} r={r} className={`sym sym-box${badCls}`} style={lit ? { fill: "var(--hmi-on)" } : undefined} />
          <path d={`M${cx - k} ${cy - k} L${cx + k} ${cy + k} M${cx + k} ${cy - k} L${cx - k} ${cy + k}`} className="sym" style={lit ? { stroke: "#1c2534" } : undefined} />
          {st && <text x={cx} y={cy + r + 14} textAnchor="middle" className="item-cap">{st.bad || st.on === null ? "?" : on ? st.words?.[0] || "ON" : st.words?.[1] || "OFF"}</text>}
        </>
      );
    }

    // ------------------------------------------------ machines and sources
    case "mach": {
      const r = Math.min(w / 2, h / 3);
      const three = info.mark.endsWith("3~");
      const letter = three ? info.mark.slice(0, -2) : info.mark;
      const wave = three || info.mark === "G";
      return (
        <>
          {lead(y, cy - r)}
          <circle cx={cx} cy={cy} r={r} className={`sym${badCls}`} style={stStyle} />
          {T(letter, cx, cy - (wave ? r * 0.15 : 0), r * 1.5)}
          {wave && P(`M${cx - r * 0.45} ${cy + r * 0.55} q${r * 0.22} ${-r * 0.25} ${r * 0.45} 0 t${r * 0.45} 0`)}
          {three && T("3", cx - r * 0.62, cy + r * 0.5, r * 0.45)}
          {runCap()}
        </>
      );
    }
    case "wt": {
      const r = Math.min(w / 2, h / 3);
      return (
        <>
          {lead(y, cy - r)}
          <circle cx={cx} cy={cy} r={r} className={`sym${badCls}`} style={stStyle} />
          {[-90, 30, 150].map((a) => <line key={a} x1={cx} y1={cy} x2={cx + r * 0.78 * Math.cos((a * Math.PI) / 180)} y2={cy + r * 0.78 * Math.sin((a * Math.PI) / 180)} className="sym sym-thick" />)}
          <circle cx={cx} cy={cy} r={2.5} className="sym-dot" />
          {runCap()}
        </>
      );
    }
    case "conv": {
      const t = y + h * 0.15;
      const bh = h * 0.7;
      const sw = Math.min(w * 0.16, 9);
      const m = (kind: string, px: number, py: number) => (kind === "~" ? sine(px, py, sw) : dcMark(px, py, sw));
      return (
        <>
          {lead(y, t)}
          <rect x={x} y={t} width={w} height={bh} rx={2} className={`sym sym-box${badCls}`} style={stStyle} />
          {L(x, t + bh, x + w, t)}
          {m(info.mark[0], x + w * 0.28, t + bh * 0.25)}
          {m(info.mark[1], x + w * 0.72, t + bh * 0.75)}
          {lead(t + bh, b)}
          {runCap()}
        </>
      );
    }
    case "pv": {
      const t = y + h * 0.25;
      const bh = h * 0.6;
      return (
        <>
          {lead(y, t)}
          <rect x={x} y={t} width={w} height={bh} className="sym sym-box" />
          {P(`M${x} ${t} L${cx} ${t + bh * 0.42} L${x + w} ${t}`)}
        </>
      );
    }
    case "bat": {
      const g = h * 0.1;
      const p1 = cy - g * 1.5;
      const pw = w * 0.8;
      return (
        <>
          {lead(y, p1)}
          {[0, 1, 2, 3].map((i) => (i % 2
            ? <line key={i} x1={cx - pw / 4} y1={p1 + g * i} x2={cx + pw / 4} y2={p1 + g * i} className="sym sym-thick" />
            : <line key={i} x1={cx - pw / 2} y1={p1 + g * i} x2={cx + pw / 2} y2={p1 + g * i} className="sym" />))}
          {lead(p1 + g * 3, b)}
        </>
      );
    }
    case "acsrc": {
      const r = Math.min(w / 2 - 1, h * 0.36);
      return <>{C(cx, y + r + 1, r)}{sine(cx, y + r + 1, r * 0.45)}{lead(y + 2 * r + 1, b)}</>;
    }
    case "infeed": {
      const aw = Math.min(w * 0.7, 20);
      return <>{tri(cx, y, aw, true)}{lead(y + aw, b)}</>;
    }

    // ------------------------------------------------ loads
    case "cap": {
      const g = Math.max(4, h * 0.1);
      return <>{lead(y, cy - g / 2)}{plates(cy, w * 0.8, g)}{lead(cy + g / 2, b)}</>;
    }
    case "filter": {
      const g = Math.max(4, h * 0.06);
      const c = y + h * 0.6;
      return (
        <>
          {lead(y, y + h * 0.1)}{vcoil(cx, y + h * 0.1, h * 0.36, 3)}{lead(y + h * 0.46, c - g / 2)}
          {plates(c, w * 0.7, g)}
          {gnd(cx, c + g / 2, Math.min(w * 0.8, 26), b)}
        </>
      );
    }
    case "load": {
      const aw = Math.min(w * 0.7, 20);
      return <>{lead(y, b - aw)}{tri(cx, b - aw, aw, true)}</>;
    }
    case "feeder": {
      const a = Math.min(w * 0.35, 10);
      return <>{lead(y, b)}{P(`M${cx - a} ${b - a * 1.3} L${cx} ${b} L${cx + a} ${b - a * 1.3}`)}</>;
    }

    // ------------------------------------------------ buses and cables
    case "bus":
      return L(x, cy, x + w, cy, "sym sym-bus");
    case "busduct":
      return <rect x={x} y={y + h * 0.15} width={w} height={h * 0.7} className="sym" />;
    case "ch": {
      const a = Math.min(w * 0.4, 9);
      const t = cy - a * 0.8;
      return <>{lead(y, t)}{P(`M${cx - a} ${t} L${cx + a} ${t} L${cx} ${t + a * 1.6} Z`)}{lead(t + a * 1.6, b)}</>;
    }
    case "cable": {
      const a = Math.min(w * 0.4, 9);
      const t = y + h * 0.1;
      const bb = b - h * 0.1;
      return (
        <>
          {lead(y, t)}
          {P(`M${cx - a} ${t} L${cx + a} ${t} L${cx} ${t + a * 1.6} Z`)}
          {lead(t + a * 1.6, bb - a * 1.6)}
          {P(`M${cx - a} ${bb} L${cx + a} ${bb} L${cx} ${bb - a * 1.6} Z`)}
          {lead(bb, b)}
        </>
      );
    }
    case "node":
      return <circle cx={cx} cy={cy} r={Math.min(w, h) * 0.4} className="sym-dot" />;
    case "term":
      return C(cx, cy, Math.min(w, h) * 0.4, "sym sym-box");
    case "w3":
      return <>{lead(y, b)}{[-6, 0, 6].map((o) => <line key={o} x1={cx - 7} y1={cy + o + 5} x2={cx + 7} y2={cy + o - 5} className="sym" />)}</>;
    case "hop": {
      const r = Math.min(w * 0.3, h * 0.25);
      return <>{lead(y, cy - r)}{P(`M${cx} ${cy - r} A${r} ${r} 0 0 1 ${cx} ${cy + r}`)}{lead(cy + r, b)}</>;
    }
    case "plug":
      return <>{lead(y, cy - 4)}{chev(cy - 4, true)}{chev(cy + 3, true)}{lead(cy + 3, b)}</>;
    default: {
      const never: never = d;
      return never;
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
