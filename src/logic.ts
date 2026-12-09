// Pure functions (no React, no Tauri): scaling, formulas, memory ranges, formatting.
// Tested by `npm test` (src/logic.test.ts).

import type { Item, ItemType, MemKind, Page, Project, Scale, Tag, UserShape, UserSymbol, WriteKind } from "./types.ts";
import { isUserSym, type SymStateKind } from "./symbolList.ts";

let seq = 0;
export function uid(prefix: string): string {
  seq = (seq + 1) % 1e6;
  return `${prefix}${Date.now().toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

// ---------------------------------------------------------------- formulas
// A tiny safe parser: numbers, x, + - * / ^, parentheses, unary minus,
// and functions abs, sqrt, min, max, round, plus s16/s32 (signed), hib/lob
// (high/low byte) for converted device words. No eval().

type Tok = { t: "n"; v: number } | { t: "x" } | { t: "op"; v: string } | { t: "f"; v: string };
const FUNCS: Record<string, (...a: number[]) => number> = {
  abs: Math.abs,
  sqrt: Math.sqrt,
  min: Math.min,
  max: Math.max,
  round: Math.round,
  /** unsigned 16-bit word read as signed (-32768~32767) */
  s16: (v) => { const w = Math.trunc(v) & 0xffff; return w >= 0x8000 ? w - 0x10000 : w; },
  /** unsigned 32-bit word read as signed */
  s32: (v) => Math.trunc(v) | 0,
  /** high / low byte of a 16-bit word */
  hib: (v) => (Math.trunc(v) >> 8) & 0xff,
  lob: (v) => Math.trunc(v) & 0xff,
};

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const s = src.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-");
  while (i < s.length) {
    const c = s[i];
    if (c === " " || c === "\t") { i++; continue; }
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < s.length && /[0-9.eE]/.test(s[j])) {
        if ((s[j] === "e" || s[j] === "E") && /[+-]/.test(s[j + 1] ?? "")) j++;
        j++;
      }
      const v = Number(s.slice(i, j));
      if (!Number.isFinite(v)) throw new Error(`숫자가 아님: ${s.slice(i, j)}`);
      out.push({ t: "n", v });
      i = j;
      continue;
    }
    if (/[a-zA-Z]/.test(c)) {
      let j = i;
      while (j < s.length && /[a-zA-Z0-9]/.test(s[j])) j++;
      const w = s.slice(i, j).toLowerCase();
      if (w === "x") out.push({ t: "x" });
      else if (w in FUNCS) out.push({ t: "f", v: w });
      else throw new Error(`모르는 이름: ${w} (x와 abs, sqrt, min, max, round, s16, s32, hib, lob만 씀)`);
      i = j;
      continue;
    }
    if ("+-*/^(),".includes(c)) { out.push({ t: "op", v: c }); i++; continue; }
    throw new Error(`쓸 수 없는 글자: ${c}`);
  }
  return out;
}

export type Formula = (x: number) => number;

export function compile(src: string): Formula {
  const toks = lex(src);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => { const k = toks[p]; return k?.t === "op" && k.v === v; };
  const need = (v: string) => { if (!isOp(v)) throw new Error(`'${v}'가 필요함`); p++; };

  type Node = (x: number) => number;
  function expr(): Node {
    let a = term();
    while (isOp("+") || isOp("-")) {
      const op = (toks[p++] as { v: string }).v;
      const l = a, r = term();
      a = op === "+" ? (x) => l(x) + r(x) : (x) => l(x) - r(x);
    }
    return a;
  }
  function term(): Node {
    let a = unary();
    while (isOp("*") || isOp("/")) {
      const op = (toks[p++] as { v: string }).v;
      const l = a, r = unary();
      a = op === "*" ? (x) => l(x) * r(x) : (x) => l(x) / r(x);
    }
    return a;
  }
  function unary(): Node {
    if (isOp("-")) { p++; const a = unary(); return (x) => -a(x); }
    if (isOp("+")) { p++; return unary(); }
    return power();
  }
  function power(): Node {
    const a = atom();
    if (isOp("^")) { p++; const b = unary(); return (x) => Math.pow(a(x), b(x)); }
    return a;
  }
  function atom(): Node {
    const k = peek();
    if (!k) throw new Error("식이 끝나지 않음");
    if (k.t === "n") { p++; const v = k.v; return () => v; }
    if (k.t === "x") { p++; return (x) => x; }
    if (k.t === "f") {
      p++;
      need("(");
      const args: Node[] = [expr()];
      while (isOp(",")) { p++; args.push(expr()); }
      need(")");
      const f = FUNCS[k.v];
      return (x) => f(...args.map((g) => g(x)));
    }
    if (isOp("(")) { p++; const a = expr(); need(")"); return a; }
    throw new Error(`여기에 '${k.t === "op" ? k.v : "?"}'가 올 수 없음`);
  }
  if (toks.length === 0) throw new Error("식이 비어 있음");
  const root = expr();
  if (p < toks.length) throw new Error("식 뒤에 남은 글자가 있음");
  return root;
}

/** Checks a formula; returns an error message or null. */
export function checkFormula(src: string): string | null {
  try {
    const f = compile(src);
    f(1);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

const cache = new Map<string, Formula | Error>();
function cached(src: string): Formula | null {
  let f = cache.get(src);
  if (!f) {
    try { f = compile(src); } catch (e) { f = e as Error; }
    if (cache.size > 2000) cache.clear();
    cache.set(src, f);
  }
  return f instanceof Error ? null : f;
}

// ---------------------------------------------------------------- scaling

export function toEng(raw: number, s: Scale): number {
  switch (s.mode) {
    case "raw":
      return raw;
    case "linear": {
      if (s.x2 === s.x1) return NaN;
      return s.y1 + ((raw - s.x1) * (s.y2 - s.y1)) / (s.x2 - s.x1);
    }
    case "expr": {
      const f = cached(s.expr);
      return f ? f(raw) : NaN;
    }
  }
}

/** Engineering value → raw value for AO writes. Linear is inverted automatically. */
export function toRaw(eng: number, s: Scale): number {
  switch (s.mode) {
    case "raw":
      return eng;
    case "linear": {
      if (s.y2 === s.y1) return NaN;
      return s.x1 + ((eng - s.y1) * (s.x2 - s.x1)) / (s.y2 - s.y1);
    }
    case "expr": {
      if (!s.inverse.trim()) return NaN;
      const f = cached(s.inverse);
      return f ? f(eng) : NaN;
    }
  }
}

/** Value of a tag from the raw memory value. DI/DO give 0 or 1. */
export function tagValue(tag: Tag, raw: number | string | null): number | string | null {
  if (raw === null) return null;
  if (tag.mem === "string") return String(raw);
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) return null;
  if (tag.kind === "DI" || tag.kind === "DO") {
    // A bit that is not a whole number 0~63 (typo, bad CSV) falls back to "whole value".
    const bit = tag.bit !== null && Number.isInteger(tag.bit) && tag.bit >= 0 && tag.bit < 64 ? tag.bit : null;
    const b = bit !== null ? Number((BigInt(Math.trunc(n)) >> BigInt(bit)) & 1n) : n !== 0 ? 1 : 0;
    return tag.invert ? 1 - b : b;
  }
  return toEng(n, tag.scale);
}

export function formatValue(tag: Tag | undefined, v: number | string | null): string {
  if (v === null || v === undefined) return "---";
  if (!tag) return String(v);
  if (typeof v === "string") return v;
  if (tag.kind === "DI" || tag.kind === "DO") return v ? tag.onText || "ON" : tag.offText || "OFF";
  if (!Number.isFinite(v)) return "식 오류";
  // Out-of-range digits (bad CSV or file) would make toLocaleString throw.
  const d = Number.isFinite(tag.decimals) ? Math.max(0, Math.min(10, Math.trunc(tag.decimals))) : 1;
  return v.toLocaleString("ko-KR", { minimumFractionDigits: d, maximumFractionDigits: d });
}

export type AlarmLevel = "hi" | "lo" | "on" | null;
export function alarmOf(tag: Tag, v: number | string | null): AlarmLevel {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  if (tag.kind === "AI" || tag.kind === "AO") {
    if (tag.hi !== null && v > tag.hi) return "hi";
    if (tag.lo !== null && v < tag.lo) return "lo";
    return null;
  }
  if (tag.kind === "DI" && tag.alarmOn && v === 1) return "on";
  return null;
}

// ---------------------------------------------------------------- memory ranges

export interface MemRange {
  port: number;
  mem: MemKind;
  start: number;
  count: number;
}
export const memKey = (port: number, mem: MemKind, index: number) => `${port}:${mem}:${index}`;

/** Groups the addresses the tags use into few subscribe ranges (max 2000 values each). */
export function rangesFor(tags: Tag[], maxGap = 32, maxCount = 2000): MemRange[] {
  const by = new Map<string, number[]>();
  for (const t of tags) {
    if (t.index < 0 || !Number.isInteger(t.index)) continue;
    if (t.port < 0 || t.port > 65535 || !Number.isInteger(t.port)) continue;
    const k = `${t.port}:${t.mem}`;
    const a = by.get(k) ?? [];
    a.push(t.index);
    by.set(k, a);
  }
  const out: MemRange[] = [];
  for (const [k, idx] of by) {
    const [port, mem] = k.split(":");
    const sorted = [...new Set(idx)].sort((a, b) => a - b);
    let s = sorted[0];
    let e = s;
    const flush = () => out.push({ port: Number(port), mem: mem as MemKind, start: s, count: e - s + 1 });
    for (const i of sorted.slice(1)) {
      if (i - e <= maxGap && i - s + 1 <= maxCount) e = i;
      else { flush(); s = e = i; }
    }
    flush();
  }
  return out.sort((a, b) => a.port - b.port || a.mem.localeCompare(b.mem) || a.start - b.start);
}

/**
 * Ranges to subscribe, kept within the server's limit of subscriptions per client
 * (NetHub: 64) by joining ranges across wider gaps when the tags are scattered.
 */
export function subscribeRanges(tags: Tag[], limit = 64): MemRange[] {
  let gap = 32;
  let r = rangesFor(tags, gap);
  while (r.length > limit && gap < 2000) {
    gap *= 2;
    r = rangesFor(tags, gap);
  }
  return r;
}

// ---------------------------------------------------------------- defaults

export function newScale(): Scale {
  return { mode: "raw", x1: 0, x2: 4000, y1: 0, y2: 500, expr: "x", inverse: "x" };
}

export function newTag(n: number, base?: Partial<Tag>): Tag {
  return {
    id: uid("t"),
    name: `TAG_${String(n).padStart(4, "0")}`,
    desc: "",
    kind: "AI",
    port: 0,
    mem: "word",
    index: 0,
    bit: null,
    scale: newScale(),
    unit: "",
    decimals: 1,
    hi: null,
    lo: null,
    onText: "ON",
    offText: "OFF",
    invert: false,
    alarmOn: false,
    write: null,
    ...base,
  };
}

const ITEM_SIZE: Record<ItemType, [number, number]> = {
  rect: [120, 80], ellipse: [100, 100], line: [160, 0], text: [140, 32],
  value: [140, 40], lamp: [36, 36], breaker: [40, 56], bar: [32, 140],
  button: [110, 40], link: [140, 40], symbol: [60, 100],
};

export function newItem(type: ItemType, x: number, y: number): Item {
  const [w, h] = ITEM_SIZE[type];
  const label: Partial<Record<ItemType, string>> = { text: "글씨", button: "운전", link: "화면 이동" };
  return {
    id: uid("i"), type, x, y, w, h, rot: 0,
    fill: type === "rect" || type === "ellipse" ? "#5b6577" : "",
    stroke: type === "line" ? "#c7cfdc" : "",
    sw: type === "line" ? 3 : 1,
    text: label[type] ?? "",
    fontSize: type === "value" ? 20 : 16,
    color: "",
    tag: null, target: null, action: "toggle",
    min: 0, max: 100, onColor: "", offColor: "", sym: "tr", locked: false,
  };
}

export function newPage(n: number): Page {
  return { id: uid("p"), name: `화면 ${n}`, width: 1600, height: 900, bg: "", items: [] };
}

export function newProject(): Project {
  const p = newPage(1);
  p.name = "메인 단선도";
  return {
    format: "neox-view",
    version: 1,
    name: "새 프로젝트",
    server: { host: "127.0.0.1", port: 7400, period_ms: 200 },
    tags: [],
    pages: [p],
    start: p.id,
    symbols: [],
  };
}

/** Reads a project file, filling fields that older files lack. Throws with a Korean message. */
export function parseProject(text: string): Project {
  let j: unknown;
  try { j = JSON.parse(text); } catch { throw new Error("프로젝트 파일이 JSON 형식이 아님"); }
  const o = j as Partial<Project>;
  if (o.format !== "neox-view") throw new Error("NeoX View 프로젝트 파일이 아님");
  if (!Array.isArray(o.pages ?? []) || !Array.isArray(o.tags ?? [])) throw new Error("프로젝트 파일의 화면·태그 목록이 잘못됨");
  const base = newProject();
  // Items of a kind this version does not know (file from a newer version) are left out.
  const pages = (o.pages ?? []).map((pg, i) => ({
    ...newPage(i + 1), ...pg,
    items: (Array.isArray(pg.items) ? pg.items : []).filter((it) => it && it.type in ITEM_SIZE).map((it) => ({ ...newItem(it.type, 0, 0), ...it })),
  }));
  if (pages.length === 0) pages.push(base.pages[0]);
  return {
    ...base, ...o,
    server: { ...base.server, ...(o.server ?? {}) },
    tags: (o.tags ?? []).map((t, i) => ({ ...newTag(i), ...t, scale: { ...newScale(), ...(t.scale ?? {}) } })),
    pages,
    start: pages.some((p) => p.id === o.start) ? (o.start as string) : pages[0].id,
    symbols: (Array.isArray(o.symbols) ? o.symbols : [])
      .filter((u) => u && typeof u.id === "string" && isUserSym(u.id) && Array.isArray(u.shapes))
      .map((u) => ({
        id: u.id, name: String(u.name ?? "사용자 심볼"), w: Number(u.w) > 0 ? Number(u.w) : 60, h: Number(u.h) > 0 ? Number(u.h) : 60,
        state: u.state || "",
        shapes: u.shapes.filter((s) => s && SHAPE_TYPES.includes(s.type)).map((s) => ({ ...newShape(newItem(s.type, 0, 0)), ...s })),
      })),
  };
}

// ---------------------------------------------------------------- user symbols

const SHAPE_TYPES: ItemType[] = ["rect", "ellipse", "line", "text", "symbol"];

/** Items that can go into a user symbol: basic shapes and library symbols (not other user symbols). */
export function canBeShape(it: Item): boolean {
  return SHAPE_TYPES.includes(it.type) && !(it.type === "symbol" && isUserSym(it.sym));
}

function newShape(it: Item): UserShape {
  return {
    type: it.type as UserShape["type"], x: it.x, y: it.y, w: it.w, h: it.h, rot: it.rot,
    fill: it.fill, stroke: it.stroke, sw: it.sw, text: it.text, fontSize: it.fontSize, color: it.color,
    sym: it.sym, when: "", tint: false,
  };
}

/**
 * Makes a user symbol from drawn items: their bounding box becomes the symbol's box.
 * `opts[i]` says when item i is shown and whether it takes the state color.
 */
export function makeUserSymbol(items: Item[], name: string, state: SymStateKind | "", opts: { when: UserShape["when"]; tint: boolean }[] = []): UserSymbol {
  const b = bounds(items) ?? { x: 0, y: 0, w: 60, h: 60 };
  return {
    id: uid("u_"),
    name: name.trim(),
    w: Math.max(1, b.w),
    h: Math.max(1, b.h),
    state,
    shapes: items.map((it, i) => ({
      ...newShape(it), x: it.x - b.x, y: it.y - b.y,
      when: state ? opts[i]?.when ?? "" : "", tint: state ? opts[i]?.tint ?? false : false,
    })),
  };
}

/** Turns a placed user symbol back into separate items (to change it and save it again). */
export function ungroupUserSymbol(it: Item, def: UserSymbol): Item[] {
  const kx = it.w / def.w;
  const ky = it.h / def.h;
  return def.shapes.map((s) => ({
    ...newItem(s.type, 0, 0),
    x: it.x + s.x * kx, y: it.y + s.y * ky, w: s.w * kx, h: s.h * ky, rot: s.rot,
    fill: s.fill, stroke: s.stroke, sw: s.sw, text: s.text, fontSize: s.fontSize, color: s.color, sym: s.sym,
  }));
}

// ---------------------------------------------------------------- CSV (Excel compatible)

const CSV_COLS = ["이름", "설명", "종류", "포트", "메모리", "번지", "비트", "가공", "x1", "x2", "y1", "y2", "계산식", "역산식", "단위", "소수점", "상한", "하한", "ON글", "OFF글", "반전", "ON경보", "쓰기주소", "쓰기국번", "쓰기형식", "쓰기확인"];

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function tagsToCsv(tags: Tag[]): string {
  const rows = [CSV_COLS.join(",")];
  for (const t of tags) {
    rows.push([
      t.name, t.desc, t.kind, t.port, t.mem, t.index, t.bit ?? "", t.scale.mode,
      t.scale.x1, t.scale.x2, t.scale.y1, t.scale.y2, t.scale.expr, t.scale.inverse,
      t.unit, t.decimals, t.hi ?? "", t.lo ?? "", t.onText, t.offText, t.invert ? 1 : 0, t.alarmOn ? 1 : 0,
      t.write?.address ?? "", t.write?.station ?? "", t.write?.kind ?? "", t.write ? (t.write.confirm ? 1 : 0) : "",
    ].map(csvCell).join(","));
  }
  return "﻿" + rows.join("\r\n") + "\r\n";
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') {
        if (s[i + 1] === '"') { cell += '"'; i++; } else q = false;
      } else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x !== "")) rows.push(row);
  return rows;
}

/** Reads tags from CSV made by `tagsToCsv` (or Excel). Returns tags and per-line problems. */
export function tagsFromCsv(text: string): { tags: Tag[]; errors: string[] } {
  const rows = parseCsv(text);
  const errors: string[] = [];
  const tags: Tag[] = [];
  if (rows.length === 0) return { tags, errors: ["빈 파일"] };
  const head = rows[0].map((h) => h.trim());
  const col = (name: string) => head.indexOf(name);
  if (col("이름") < 0 || col("번지") < 0) return { tags, errors: ["첫 줄에 '이름'과 '번지' 칸이 있어야 함"] };
  const num = (v: string | undefined, d: number) => (v === undefined || v.trim() === "" ? d : Number(v));
  const opt = (v: string | undefined) => (v === undefined || v.trim() === "" ? null : Number(v));
  rows.slice(1).forEach((r, k) => {
    const g = (n: string) => { const i = col(n); return i < 0 ? undefined : r[i]?.trim(); };
    const line = k + 2;
    const kind = (g("종류") || "AI").toUpperCase();
    const mem = (g("메모리") || "word").toLowerCase();
    if (!["AI", "AO", "DI", "DO"].includes(kind)) { errors.push(`${line}줄: 종류 '${kind}'는 AI/AO/DI/DO가 아님`); return; }
    if (!["word", "dword", "float", "double", "int64", "string"].includes(mem)) { errors.push(`${line}줄: 메모리 '${mem}'를 모름`); return; }
    const t = newTag(tags.length, {
      name: g("이름") || `TAG_${line}`,
      desc: g("설명") ?? "",
      kind: kind as Tag["kind"],
      port: num(g("포트"), 0),
      mem: mem as MemKind,
      index: num(g("번지"), 0),
      bit: opt(g("비트")),
      unit: g("단위") ?? "",
      decimals: num(g("소수점"), 1),
      hi: opt(g("상한")),
      lo: opt(g("하한")),
      onText: g("ON글") || "ON",
      offText: g("OFF글") || "OFF",
      invert: g("반전") === "1",
      alarmOn: g("ON경보") === "1",
    });
    t.scale = {
      mode: (["raw", "linear", "expr"].includes(g("가공") ?? "") ? g("가공") : "raw") as Scale["mode"],
      x1: num(g("x1"), 0), x2: num(g("x2"), 4000), y1: num(g("y1"), 0), y2: num(g("y2"), 500),
      expr: g("계산식") || "x", inverse: g("역산식") || "x",
    };
    const wa = g("쓰기주소");
    if (wa) {
      t.write = {
        address: wa,
        station: opt(g("쓰기국번")),
        kind: (g("쓰기형식") || (kind === "DO" ? "bit" : "word")) as WriteKind,
        confirm: g("쓰기확인") !== "0",
      };
    }
    if (![t.port, t.index, t.decimals].every(Number.isFinite)) { errors.push(`${line}줄: 포트·번지·소수점은 숫자`); return; }
    if (t.scale.mode === "expr") {
      const e = checkFormula(t.scale.expr);
      if (e) { errors.push(`${line}줄: 계산식 오류 - ${e}`); return; }
    }
    tags.push(t);
  });
  return { tags, errors };
}

/** Checks a tag list; returns problems by tag id. */
export function validateTags(tags: Tag[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (id: string, m: string) => out.set(id, [...(out.get(id) ?? []), m]);
  const names = new Map<string, number>();
  for (const t of tags) names.set(t.name, (names.get(t.name) ?? 0) + 1);
  for (const t of tags) {
    if (!t.name.trim()) add(t.id, "이름이 비어 있음");
    else if ((names.get(t.name) ?? 0) > 1) add(t.id, "같은 이름이 있음");
    if (!Number.isInteger(t.index) || t.index < 0) add(t.id, "번지는 0 이상 정수");
    if (!Number.isInteger(t.port) || t.port < 0 || t.port > 255) add(t.id, "포트는 0~255");
    if (t.bit !== null && (t.bit < 0 || t.bit > 31)) add(t.id, "비트는 0~31");
    if (t.scale.mode === "linear" && t.scale.x1 === t.scale.x2) add(t.id, "비례식 x1과 x2가 같음");
    if (t.scale.mode === "expr") {
      const e = checkFormula(t.scale.expr);
      if (e) add(t.id, `계산식: ${e}`);
      if (t.kind === "AO" && t.write) {
        const e2 = checkFormula(t.scale.inverse);
        if (e2) add(t.id, `역산식: ${e2}`);
      }
    }
    if ((t.kind === "AO" || t.kind === "DO") && !t.write?.address) add(t.id, "출력 태그에 쓰기 주소가 없음");
  }
  return out;
}

/** Bounding box of items. */
export function bounds(items: Item[]): { x: number; y: number; w: number; h: number } | null {
  if (items.length === 0) return null;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const it of items) {
    x1 = Math.min(x1, it.x, it.x + it.w);
    y1 = Math.min(y1, it.y, it.y + it.h);
    x2 = Math.max(x2, it.x, it.x + it.w);
    y2 = Math.max(y2, it.y, it.y + it.h);
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

export type Align = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom" | "hspace" | "vspace";

/** Aligns or spaces the selected items. Returns new items (same order). */
export function align(items: Item[], sel: Set<string>, how: Align): Item[] {
  const picked = items.filter((i) => sel.has(i.id) && !i.locked);
  const b = bounds(picked);
  if (!b || picked.length < 2) return items;
  const moved = new Map<string, Partial<Item>>();
  if (how === "hspace" || how === "vspace") {
    const h = how === "hspace";
    const sorted = [...picked].sort((a, c) => (h ? a.x - c.x : a.y - c.y));
    const total = sorted.reduce((s, i) => s + Math.abs(h ? i.w : i.h), 0);
    const gap = ((h ? b.w : b.h) - total) / (sorted.length - 1);
    let pos = h ? b.x : b.y;
    for (const it of sorted) {
      moved.set(it.id, h ? { x: pos } : { y: pos });
      pos += Math.abs(h ? it.w : it.h) + gap;
    }
  } else {
    for (const it of picked) {
      const p: Partial<Item> = {};
      if (how === "left") p.x = b.x;
      if (how === "right") p.x = b.x + b.w - it.w;
      if (how === "hcenter") p.x = b.x + b.w / 2 - it.w / 2;
      if (how === "top") p.y = b.y;
      if (how === "bottom") p.y = b.y + b.h - it.h;
      if (how === "vcenter") p.y = b.y + b.h / 2 - it.h / 2;
      moved.set(it.id, p);
    }
  }
  return items.map((i) => (moved.has(i.id) ? { ...i, ...moved.get(i.id) } : i));
}
