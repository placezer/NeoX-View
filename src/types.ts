// NeoX View project model. Saved as JSON (`*.neoxv.json`).
import type { SymKind, SymStateKind } from "./symbolList.ts";

// Tags sit on top of NetHub communication memory: port + memory kind + index.

export type MemKind = "word" | "dword" | "float" | "double" | "int64" | "string";
export const MEM_KINDS: MemKind[] = ["word", "dword", "float", "double", "int64", "string"];

/** AI/AO: numeric in/out, DI/DO: contact (1/0) in/out. */
export type TagKind = "AI" | "AO" | "DI" | "DO";
export const TAG_KINDS: TagKind[] = ["AI", "AO", "DI", "DO"];

/** NetHub qualities plus `offline` (no link to NetHub) and `nodata` (never received). */
export type Quality = "init" | "good" | "bad" | "stale" | "deviceerror" | "null" | "offline" | "nodata";

export type ScaleMode = "raw" | "linear" | "expr";
export interface Scale {
  mode: ScaleMode;
  /** linear: raw x1~x2 → engineering y1~y2 */
  x1: number;
  x2: number;
  y1: number;
  y2: number;
  /** expr: formula of x (raw), e.g. (x - 100) * 0.1 */
  expr: string;
  /** expr: inverse formula of x (engineering value) used when writing AO */
  inverse: string;
}

export type WriteKind = "bit" | "word" | "dword" | "float" | "double" | "int64";
export interface TagWrite {
  /** device address in the port driver's notation, e.g. 40101 */
  address: string;
  station: number | null;
  kind: WriteKind;
  /** ask the operator again before writing (breaker close/open etc.) */
  confirm: boolean;
}

export interface Tag {
  id: string;
  name: string;
  desc: string;
  kind: TagKind;
  port: number;
  mem: MemKind;
  index: number;
  /** DI/DO taken from one bit of the value (0~31), null = whole value != 0 */
  bit: number | null;
  scale: Scale;
  unit: string;
  decimals: number;
  /** alarm limits for AI (engineering value) */
  hi: number | null;
  lo: number | null;
  onText: string;
  offText: string;
  /** DI/DO: show the contact reversed (1 → OFF, 0 → ON) */
  invert: boolean;
  /** DI: the ON state is abnormal (alarm) */
  alarmOn: boolean;
  write: TagWrite | null;
}

export type ItemType =
  | "rect" | "ellipse" | "line" | "text"
  | "value" | "lamp" | "breaker" | "bar" | "button" | "link" | "symbol";

export type ButtonAction = "on" | "off" | "toggle" | "input";

export interface Item {
  id: string;
  type: ItemType;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  fill: string;
  stroke: string;
  sw: number;
  text: string;
  fontSize: number;
  color: string;
  /** tag id for value/lamp/breaker/bar/button */
  tag: string | null;
  /** page id for link */
  target: string | null;
  action: ButtonAction;
  /** bar range */
  min: number;
  max: number;
  /** lamp/breaker ON and OFF colors ("" = theme default) */
  onColor: string;
  offColor: string;
  /** symbol: which single-line diagram symbol (symbolList.ts), or the id of a user symbol ("u_...") */
  sym: SymKind;
  locked: boolean;
}

/** One shape of a user symbol, in the symbol's own box (0,0 .. w,h). */
export interface UserShape {
  type: "rect" | "ellipse" | "line" | "text" | "symbol";
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  fill: string;
  stroke: string;
  sw: number;
  text: string;
  fontSize: number;
  color: string;
  /** library symbol, when type is "symbol" */
  sym: SymKind;
  /** shown always (""), only while the tag is 1 ("on") or only while it is 0 ("off") */
  when: "" | "on" | "off";
  /** takes the state color (closed/open, running/stopped, operated) */
  tint: boolean;
}

/** Symbol drawn by the user from basic shapes; kept in the project file. */
export interface UserSymbol {
  id: string;
  name: string;
  w: number;
  h: number;
  /** how a tag changes it ("" = drawing only) */
  state: SymStateKind | "";
  shapes: UserShape[];
}

export interface Page {
  id: string;
  name: string;
  width: number;
  height: number;
  bg: string;
  items: Item[];
}

export interface ServerCfg {
  host: string;
  port: number;
  period_ms: number;
}

export interface Project {
  format: "neox-view";
  version: 1;
  name: string;
  server: ServerCfg;
  tags: Tag[];
  pages: Page[];
  start: string;
  /** user symbols, made in the editor */
  symbols: UserSymbol[];
}

export interface Live {
  /** engineering value (AI/AO) or 0/1 (DI/DO); null = not received */
  value: number | string | null;
  raw: number | string | null;
  quality: Quality;
}
