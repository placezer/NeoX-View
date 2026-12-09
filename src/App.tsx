// NeoX View main window: Edit (작화·태그) and View (실행) in one program.
import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Project } from "./types.ts";
import { newProject, parseProject } from "./logic.ts";
import { edit, getStore, load, saved, useStore } from "./store.ts";
import { disconnect, inTauri } from "./hub.ts";
import { defaultProjectPath, readPath, readTextFile, writePath, writeTextFile } from "./files.ts";
import { Editor } from "./editor/Editor.tsx";
import { TagTable } from "./TagTable.tsx";
import { Runtime } from "./Runtime.tsx";
import { sampleProject } from "./sample.ts";
import { Dialog, Field, NumField, type DialogSpec } from "./ui.tsx";

type Mode = "draw" | "tags" | "run";
const FILTER = [{ name: "NeoX View 프로젝트", extensions: ["json"] }];

export default function App() {
  const { project, dirty, path } = useStore();
  const [mode, setMode] = useState<Mode>("draw");
  const [theme, setTheme] = useState(() => localStorage.getItem("theme") ?? "dark");
  const [dialog, setDialog] = useState<DialogSpec | null>(null);
  const [note, setNote] = useState("");
  const [ready, setReady] = useState(false);
  const [gen, setGen] = useState(0);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("theme", theme);
  }, [theme]);

  // Open the last project (or the default file) on start.
  useEffect(() => {
    (async () => {
      try {
        const last = localStorage.getItem("lastProject") || (await defaultProjectPath());
        const text = await readPath(last);
        if (text) load(parseProject(text), last);
        else load(sampleProject(), null);
      } catch (e) {
        setNote(`프로젝트를 열지 못해 예제로 시작함: ${(e as Error).message}`);
        load(sampleProject(), null);
      }
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (inTauri) getCurrentWindow().setTitle(`${dirty ? "● " : ""}${project.name} - NeoX View`).catch(() => {});
    else document.title = `${dirty ? "● " : ""}${project.name} - NeoX View`;
  }, [project.name, dirty]);

  const flash = (s: string) => { setNote(s); window.setTimeout(() => setNote((n) => (n === s ? "" : n)), 4000); };

  const saveTo = async (p: string) => {
    await writePath(p, JSON.stringify(getStore().project, null, 1));
    saved(p);
    localStorage.setItem("lastProject", p);
    flash(`저장함: ${p}`);
  };
  const doSave = async () => {
    // A project without a file yet (new, example) asks where to go, so it never
    // overwrites the project that was saved in the default file before.
    if (!getStore().path && inTauri) return doSaveAs();
    try {
      await saveTo(getStore().path ?? (await defaultProjectPath()));
    } catch (e) { flash(`저장 실패: ${(e as Error).message ?? e}`); }
  };
  const doSaveAs = async () => {
    try {
      const p = await writeTextFile(JSON.stringify(getStore().project, null, 1), `${project.name}.neoxv.json`, FILTER);
      if (p) { saved(p); localStorage.setItem("lastProject", p); flash(`저장함: ${p}`); }
    } catch (e) { flash(`저장 실패: ${(e as Error).message ?? e}`); }
  };
  /** Puts another project in the window: live link off, editor and runtime start from its first screen. */
  const replace = (p: Project, at: string | null) => {
    disconnect();
    load(p, at);
    setGen((g) => g + 1);
  };
  const ifSaved = (then: () => void) => {
    if (!getStore().dirty) { then(); return; }
    setDialog({ title: "저장하지 않은 변경", body: <p>지금 프로젝트에 저장하지 않은 변경이 있습니다. 버리고 계속할까요?</p>, ok: "버리고 계속", danger: true, onOk: then });
  };
  const doOpen = () => ifSaved(async () => {
    try {
      const f = await readTextFile(FILTER);
      if (!f) return;
      replace(parseProject(f.text), f.path);
      localStorage.setItem("lastProject", f.path);
      flash(`열었음: ${f.path}`);
    } catch (e) { flash(`열지 못함: ${(e as Error).message ?? e}`); }
  });
  const doNew = () => ifSaved(() => { replace(newProject(), null); setMode("draw"); });
  const doSample = () => ifSaved(() => { replace(sampleProject(), null); setMode("draw"); });

  // Closing the window with unsaved changes asks first.
  useEffect(() => {
    if (!inTauri) return;
    const w = getCurrentWindow();
    const un = w.onCloseRequested((e) => {
      if (!getStore().dirty) return;
      e.preventDefault();
      setDialog({ title: "저장하지 않은 변경", body: <p>저장하지 않은 변경이 있습니다. 저장하지 않고 닫을까요?</p>, ok: "저장 안 하고 닫기", danger: true, onOk: () => w.destroy() });
    });
    return () => { un.then((f) => f()); };
  }, []);

  const switchMode = (m: Mode) => {
    if (m !== "run" && mode === "run") disconnect();
    setMode(m);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (e.shiftKey) doSaveAs(); else doSave(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o") { e.preventDefault(); doOpen(); }
      if (e.key === "F5") { e.preventDefault(); switchMode(mode === "run" ? "draw" : "run"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const settings = () => setDialog({
    title: "프로젝트 설정",
    body: <Settings project={project} />,
    ok: "닫기",
    onOk: () => {},
  });

  if (!ready) return <div className="loading">NeoX View 여는 중…</div>;

  return (
    <div className="app">
      <header className="caption" data-tauri-drag-region>
        <span className="brand" data-tauri-drag-region>NeoX <b>View</b></span>
        <nav className="modes" role="tablist" aria-label="모드">
          <button role="tab" aria-selected={mode === "draw"} className={`mode ${mode === "draw" ? "on" : ""}`} onClick={() => switchMode("draw")}>✎ 작화</button>
          <button role="tab" aria-selected={mode === "tags"} className={`mode ${mode === "tags" ? "on" : ""}`} onClick={() => switchMode("tags")}># 태그</button>
          <button role="tab" aria-selected={mode === "run"} className={`mode run ${mode === "run" ? "on" : ""}`} onClick={() => switchMode("run")} title="F5">▶ 실행</button>
        </nav>
        <span className="proj" title={path ?? "아직 저장 안 함"} data-tauri-drag-region>{dirty ? "● " : ""}{project.name}</span>
        <span className="grow drag" data-tauri-drag-region />
        <div className="filebtns">
          <button className="btn sm" onClick={doNew}>새로</button>
          <button className="btn sm" onClick={doOpen} title="Ctrl+O">열기</button>
          <button className="btn sm" onClick={doSave} title="Ctrl+S">저장</button>
          <button className="btn sm" onClick={doSaveAs} title="Ctrl+Shift+S">다른 이름</button>
          <button className="btn sm" onClick={doSample} title="예제 수전설비 프로젝트">예제</button>
          <button className="btn sm" onClick={settings}>설정</button>
          <button className="btn sm" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label="밝기 바꾸기">{theme === "dark" ? "☀ 밝게" : "☾ 어둡게"}</button>
        </div>
        {/* Own caption buttons, as in NeoX NetHub (the window has no system title bar). Close goes through the unsaved-changes check. */}
        {inTauri && (
          <div className="winbtns">
            <button className="winbtn" title="최소화" aria-label="최소화" onClick={() => getCurrentWindow().minimize()}>
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 12h14" /></svg>
            </button>
            <button className="winbtn" title="최대화" aria-label="최대화" onClick={() => getCurrentWindow().toggleMaximize()}>
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="1.5" /></svg>
            </button>
            <button className="winbtn close" title="닫기" aria-label="닫기" onClick={() => getCurrentWindow().close()}>
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
        )}
      </header>

      <main className="content">
        {mode === "draw" && <Editor key={gen} openDialog={setDialog} />}
        {mode === "tags" && <TagTable key={gen} openDialog={setDialog} />}
        {mode === "run" && <Runtime key={gen} project={project} openDialog={setDialog} />}
      </main>

      <footer className="status">
        <span>{mode === "run" ? "실행" : "편집"} · 화면 {project.pages.length} · 태그 {project.tags.length}</span>
        <span className="grow" />
        <span className="note">{note}</span>
        <span className="sub">NetHub {project.server.host}:{project.server.port}</span>
      </footer>
      {dialog && <Dialog spec={dialog} close={() => setDialog(null)} />}
    </div>
  );
}

function Settings({ project }: { project: Project }) {
  const { project: live } = useStore();
  const p = live ?? project;
  const set = (patch: Partial<Project>, k: string) => edit((x) => ({ ...x, ...patch }), `set${k}`);
  return (
    <div className="settings">
      <Field label="프로젝트 이름"><input className="input" value={p.name} onChange={(e) => set({ name: e.target.value }, "name")} /></Field>
      <h4>NetHub 메모리 서버</h4>
      <div className="row3">
        <Field label="주소"><input className="input" value={p.server.host} onChange={(e) => set({ server: { ...p.server, host: e.target.value.trim() } }, "host")} /></Field>
        <NumField label="포트" value={p.server.port} min={1} max={65535} onChange={(v) => set({ server: { ...p.server, port: v } }, "port")} />
        <NumField label="갱신 주기(ms, 최소 50)" value={p.server.period_ms} min={50} max={60000} onChange={(v) => set({ server: { ...p.server, period_ms: v } }, "per")} />
      </div>
      <p className="sub small">같은 PC의 NetHub는 127.0.0.1:7400 입니다. 다른 PC는 NetHub 설정에서 bind·허용 IP를 열어야 합니다. 장치 쓰기는 NetHub의 “쓰기 허용”이 켜져 있을 때만 됩니다.</p>
    </div>
  );
}
