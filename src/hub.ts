// Live values: NetHub memory server (through the Rust backend) or the built-in simulation.
import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { Live, MemKind, Project, Quality, Tag } from "./types.ts";
import { memKey, subscribeRanges, tagValue, toRaw } from "./logic.ts";

/** NetHub allows 64 subscriptions per client. */
const MAX_SUBS = 64;

export const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export type LinkState = "idle" | "connecting" | "online" | "offline" | "sim";
export interface Link {
  state: LinkState;
  message: string;
  server: string;
  warnings: string[];
}

interface Cell { v: number | string; q: Quality; at: number }
const mem = new Map<string, Cell>();
let link: Link = { state: "idle", message: "연결 안 함", server: "", warnings: [] };
let version = 0;
const subs = new Set<() => void>();
let raf = 0;

function notify() {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    version++;
    subs.forEach((f) => f());
  });
}
function subscribe(f: () => void) {
  subs.add(f);
  return () => subs.delete(f);
}

/** Re-renders the caller whenever live values or the link change (at most once per frame). */
export function useLiveVersion(): number {
  return useSyncExternalStore(subscribe, () => version);
}
export function getLink(): Link {
  return link;
}
function setLink(p: Partial<Link>) {
  link = { ...link, ...p };
  notify();
}

export function liveOf(tag: Tag | undefined): Live {
  if (!tag) return { value: null, raw: null, quality: "nodata" };
  const c = mem.get(memKey(tag.port, tag.mem, tag.index));
  const up = link.state === "online" || link.state === "sim";
  if (!c) return { value: null, raw: null, quality: up ? "nodata" : "offline" };
  return { value: tagValue(tag, c.v), raw: c.v, quality: up ? c.q : "offline" };
}

// ---------------------------------------------------------------- NetHub

let unlisten: UnlistenFn[] = [];
let simTimer: number | null = null;

interface MemEvent { port: number; mem: MemKind; start: number; values: (number | string)[]; quality?: (Quality | null)[] }

async function stopAll() {
  unlisten.forEach((u) => u());
  unlisten = [];
  if (simTimer !== null) { clearInterval(simTimer); simTimer = null; }
  if (inTauri) await invoke("hub_disconnect").catch(() => {});
}

export async function connectHub(p: Project) {
  await stopAll();
  mem.clear();
  const all = subscribeRanges(p.tags, MAX_SUBS);
  const ranges = all.slice(0, MAX_SUBS);
  const warnings = all.length > MAX_SUBS ? [`태그 번지가 너무 흩어져 있어 구독 범위 ${all.length}개 중 ${MAX_SUBS}개만 받음 (NetHub 한도)`] : [];
  const server = `${p.server.host}:${p.server.port}`;
  if (!inTauri) {
    setLink({ state: "offline", message: "브라우저 미리보기에서는 NetHub에 연결할 수 없음 (시뮬레이션을 쓰세요)", server, warnings: [] });
    return;
  }
  setLink({ state: "connecting", message: `${server}에 연결 중`, server, warnings });
  unlisten.push(
    await listen<MemEvent>("mem", (e) => {
      const m = e.payload;
      const now = Date.now();
      m.values.forEach((v, i) => {
        // null quality = no READ block fills this address (NetHub sends null).
        const q: Quality = m.quality ? m.quality[i] ?? "null" : "good";
        mem.set(memKey(m.port, m.mem, m.start + i), { v, q, at: now });
      });
      notify();
    }),
    await listen<{ state: string; message: string }>("hub", (e) => {
      const s = e.payload.state;
      const state: LinkState = s === "online" ? "online" : s === "connecting" ? "connecting" : s === "stopped" ? "idle" : "offline";
      setLink({ state, message: e.payload.message });
    }),
    await listen<{ range: { port: number; mem: string; start: number; count: number } | null; error: string }>("hub_warn", (e) => {
      const r = e.payload.range;
      const w = r ? `포트 ${r.port} ${r.mem} ${r.start}~${r.start + r.count - 1}: ${e.payload.error}` : e.payload.error;
      setLink({ warnings: [...link.warnings.slice(-9), w] });
    }),
  );
  try {
    await invoke("hub_connect", {
      target: { host: p.server.host, port: Math.round(p.server.port), period_ms: Math.round(p.server.period_ms) },
      ranges,
    });
  } catch (e) {
    // Wrong settings (e.g. port out of range): say so instead of staying on "connecting".
    await stopAll();
    setLink({ state: "offline", message: `연결을 시작하지 못함 (프로젝트 설정의 주소·포트 확인): ${String(e)}` });
  }
}

// ---------------------------------------------------------------- simulation

/** Fills the memory the tags use with moving values, so screens can be tried without devices. */
export async function startSim(p: Project) {
  await stopAll();
  mem.clear();
  setLink({ state: "sim", message: "시뮬레이션 (장비와 통신하지 않음)", server: "", warnings: [] });
  const t0 = Date.now();
  const seen = new Set<string>();
  const tick = () => {
    const t = (Date.now() - t0) / 1000;
    for (const tag of p.tags) {
      const k = memKey(tag.port, tag.mem, tag.index);
      const old = mem.get(k);
      if (tag.kind === "AO" || tag.kind === "DO") {
        if (!old) mem.set(k, { v: 0, q: "good", at: Date.now() });
        continue;
      }
      if (tag.kind === "DI") {
        let v = typeof old?.v === "number" ? old.v : 0;
        if (!seen.has(tag.id)) {
          // Start normal: breakers closed (1), alarm contacts off (0).
          seen.add(tag.id);
          const on = tag.alarmOn ? 0 : 1;
          v = tag.bit !== null ? (on ? v | (1 << tag.bit) : v & ~(1 << tag.bit)) : on;
        } else if (Math.random() < (tag.alarmOn ? 0.01 : 0.004)) {
          v = tag.bit !== null ? v ^ (1 << tag.bit) : v ? 0 : 1;
        }
        mem.set(k, { v, q: "good", at: Date.now() });
        continue;
      }
      if (tag.mem === "string") { mem.set(k, { v: "SIM", q: "good", at: Date.now() }); continue; }
      // AI: raw value moving around the middle of the scale.
      const s = tag.scale;
      const [lo, hi] = s.mode === "linear" ? [Math.min(s.x1, s.x2), Math.max(s.x1, s.x2)] : [0, 1000];
      const mid = (lo + hi) / 2;
      const amp = (hi - lo) * 0.35;
      const phase = (tag.index % 17) * 0.7 + tag.port;
      let v = mid + amp * Math.sin(t / 6 + phase) + amp * 0.08 * (Math.random() - 0.5);
      if (tag.mem === "word" || tag.mem === "dword" || tag.mem === "int64") v = Math.max(0, Math.round(v));
      mem.set(k, { v, q: "good", at: Date.now() });
    }
    notify();
  };
  tick();
  simTimer = window.setInterval(tick, 500);
}

export async function disconnect() {
  await stopAll();
  setLink({ state: "idle", message: "연결 안 함", warnings: [] });
}

// ---------------------------------------------------------------- writes

/** Writes an engineering value (AO) or 0/1 (DO) to the device. Call only after the operator confirmed. */
export async function writeTag(tag: Tag, value: number): Promise<string> {
  if (!tag.write?.address) throw new Error("이 태그에는 쓰기 주소가 없음 (Edit의 태그 표에서 지정)");
  // DO: `value` is the state as shown (1 = ON). A reversed contact is written reversed,
  // so the screen shows what the operator asked for.
  const raw = tag.kind === "AO" ? toRaw(value, tag.scale) : (tag.invert ? !value : !!value) ? 1 : 0;
  if (!Number.isFinite(raw)) throw new Error("원시값으로 바꾸지 못함 (역산식을 확인)");
  if (link.state === "sim") {
    const k = memKey(tag.port, tag.mem, tag.index);
    let v = raw;
    if (tag.kind === "DO" && tag.bit !== null) {
      const old = Number(mem.get(k)?.v ?? 0);
      v = raw ? old | (1 << tag.bit) : old & ~(1 << tag.bit);
    }
    mem.set(k, { v, q: "good", at: Date.now() });
    notify();
    return "시뮬레이션 메모리에 썼음";
  }
  if (link.state !== "online") throw new Error("NetHub에 연결되어 있지 않음");
  const body: Record<string, unknown> = {
    op: "write_device",
    port: tag.port,
    address: tag.write.address,
    kind: tag.write.kind,
    value: tag.write.kind === "bit" ? (raw ? 1 : 0) : raw,
  };
  if (tag.write.station !== null) body.station = tag.write.station;
  await invoke("hub_request", { body });
  return "장치에 썼음";
}
