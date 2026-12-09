// Project state with undo/redo. Every change goes through `edit`.
import { useSyncExternalStore } from "react";
import type { Project } from "./types.ts";
import { newProject } from "./logic.ts";

export interface Store {
  project: Project;
  past: Project[];
  future: Project[];
  dirty: boolean;
  path: string | null;
}

let s: Store = { project: newProject(), past: [], future: [], dirty: false, path: null };
const subs = new Set<() => void>();
let lastKey = "";
let lastAt = 0;
const LIMIT = 200;

function set(n: Store) {
  s = n;
  subs.forEach((f) => f());
}

export function useStore(): Store {
  return useSyncExternalStore(
    (f) => { subs.add(f); return () => subs.delete(f); },
    () => s,
  );
}
export const getStore = () => s;

/**
 * Applies a change. Changes with the same `key` within 1 s become one undo step
 * (typing in a field, dragging with arrow keys).
 */
export function edit(fn: (p: Project) => Project, key = "") {
  const next = fn(s.project);
  if (next === s.project) return;
  const now = Date.now();
  const merge = key !== "" && key === lastKey && now - lastAt < 1000;
  lastKey = key;
  lastAt = now;
  set({
    ...s,
    project: next,
    past: merge ? s.past : [...s.past.slice(-LIMIT + 1), s.project],
    future: [],
    dirty: true,
  });
}

export function undo() {
  if (s.past.length === 0) return;
  lastKey = "";
  set({ ...s, project: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.project, ...s.future], dirty: true });
}

export function redo() {
  if (s.future.length === 0) return;
  lastKey = "";
  set({ ...s, project: s.future[0], past: [...s.past, s.project], future: s.future.slice(1), dirty: true });
}

export function load(project: Project, path: string | null) {
  lastKey = "";
  set({ project, past: [], future: [], dirty: false, path });
}

// Short line the current screen puts in the status bar (page, selection, zoom).
let hint = "";
const hintSubs = new Set<() => void>();
export function setHint(text: string) {
  if (text === hint) return;
  hint = text;
  hintSubs.forEach((f) => f());
}
export function useHint(): string {
  return useSyncExternalStore(
    (f) => { hintSubs.add(f); return () => hintSubs.delete(f); },
    () => hint,
  );
}

export function saved(path: string) {
  set({ ...s, dirty: false, path });
}
