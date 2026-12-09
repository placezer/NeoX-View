// File access: Windows file dialogs in the app, browser fallbacks in `npm run dev`.
import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { inTauri } from "./hub.ts";

export interface Filter { name: string; extensions: string[] }

export async function readTextFile(filters: Filter[]): Promise<{ path: string; text: string } | null> {
  if (!inTauri) {
    return new Promise((resolve) => {
      const i = document.createElement("input");
      i.type = "file";
      i.accept = filters.flatMap((f) => f.extensions.map((e) => `.${e}`)).join(",");
      i.onchange = async () => {
        const f = i.files?.[0];
        resolve(f ? { path: f.name, text: await f.text() } : null);
      };
      i.click();
    });
  }
  const path = await open({ multiple: false, directory: false, filters });
  if (!path || Array.isArray(path)) return null;
  const text = await readPath(path);
  return text === null ? null : { path, text };
}

/** Asks for a file and returns its bytes (for files that may not be UTF-8). */
export async function readBytesFile(filters: Filter[]): Promise<{ path: string; bytes: Uint8Array } | null> {
  if (!inTauri) {
    return new Promise((resolve) => {
      const i = document.createElement("input");
      i.type = "file";
      i.accept = filters.flatMap((f) => f.extensions.map((e) => `.${e}`)).join(",");
      i.onchange = async () => {
        const f = i.files?.[0];
        resolve(f ? { path: f.name, bytes: new Uint8Array(await f.arrayBuffer()) } : null);
      };
      i.click();
    });
  }
  const path = await open({ multiple: false, directory: false, filters });
  if (!path || Array.isArray(path)) return null;
  const bytes = await invoke<number[]>("file_read_bytes", { path });
  return { path, bytes: new Uint8Array(bytes) };
}

/** Asks where to save, then writes. Returns the path, or null if cancelled. */
export async function writeTextFile(text: string, defaultName: string, filters: Filter[]): Promise<string | null> {
  if (!inTauri) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    a.download = defaultName;
    a.click();
    return defaultName;
  }
  const path = await save({ defaultPath: defaultName, filters });
  if (!path) return null;
  await writePath(path, text);
  return path;
}

export async function readPath(path: string): Promise<string | null> {
  if (!inTauri) return localStorage.getItem(`file:${path}`);
  return invoke<string | null>("project_read", { path });
}

export async function writePath(path: string, text: string): Promise<void> {
  if (!inTauri) { localStorage.setItem(`file:${path}`, text); return; }
  await invoke("project_write", { path, text });
}

export async function defaultProjectPath(): Promise<string> {
  if (!inTauri) return "browser-project.neoxv.json";
  return invoke<string>("project_default_path");
}
