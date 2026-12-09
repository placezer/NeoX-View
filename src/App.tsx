// NeoX View main window: Edit (작화·태그) and View (실행) in one program.
import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Project } from "./types.ts";
import { newProject, parseProject } from "./logic.ts";
import { edit, getStore, load, redo, saved, undo, useHint, useStore } from "./store.ts";
import { disconnect, getLink, inTauri, useLiveVersion } from "./hub.ts";
import { defaultProjectPath, readPath, readTextFile, writePath, writeTextFile } from "./files.ts";
import { Editor } from "./editor/Editor.tsx";
import { TagTable } from "./TagTable.tsx";
import { Runtime } from "./Runtime.tsx";
import { sampleProject } from "./sample.ts";
import { Dialog, Field, NumField, type DialogSpec } from "./ui.tsx";
import { Menubar, sendEditor, type EditorCmd, type Menu } from "./Menubar.tsx";

import pkg from "../package.json";

const APP_VERSION = pkg.version;
type Mode = "draw" | "tags" | "run";
const FILTER = [{ name: "NeoX View 프로젝트", extensions: ["json"] }];

export default function App() {
  const { project, dirty, path, past, future } = useStore();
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

  const drawing = mode === "draw";
  const editing = mode !== "run";
  const ed = (c: EditorCmd) => (drawing ? () => sendEditor(c) : undefined);
  const menus: Menu[] = [
    {
      label: "파일",
      items: [
        { label: "새 프로젝트", run: doNew },
        { label: "열기…", key: "Ctrl+O", run: doOpen },
        { label: "저장", key: "Ctrl+S", run: doSave },
        { label: "다른 이름으로 저장…", key: "Ctrl+Shift+S", run: doSaveAs },
        null,
        { label: "예제 프로젝트 열기", run: doSample },
        { label: "프로젝트 설정…", run: settings },
        null,
        { label: "끝내기", key: "Alt+F4", run: inTauri ? () => void getCurrentWindow().close() : undefined },
      ],
    },
    {
      label: "편집",
      items: [
        { label: "되돌리기", key: "Ctrl+Z", run: editing && past.length > 0 ? undo : undefined },
        { label: "다시 하기", key: "Ctrl+Y", run: editing && future.length > 0 ? redo : undefined },
        null,
        { label: "잘라내기", key: "Ctrl+X", run: ed("cut") },
        { label: "복사", key: "Ctrl+C", run: ed("copy") },
        { label: "붙여넣기", key: "Ctrl+V", run: ed("paste") },
        { label: "복제", key: "Ctrl+D", run: ed("dup") },
        { label: "지우기", key: "Delete", run: ed("del") },
        { label: "모두 고르기", key: "Ctrl+A", run: ed("selall") },
        null,
        { label: "맨 앞으로", key: "Ctrl+]", run: ed("front") },
        { label: "맨 뒤로", key: "Ctrl+[", run: ed("back") },
      ],
    },
    {
      label: "보기",
      items: [
        { label: "작화", checked: mode === "draw", run: () => switchMode("draw") },
        { label: "태그", checked: mode === "tags", run: () => switchMode("tags") },
        { label: "실행", key: "F5", checked: mode === "run", run: () => switchMode("run") },
        null,
        { label: "확대", key: "+", run: ed("zoomin") },
        { label: "축소", key: "-", run: ed("zoomout") },
        { label: "실제 크기 100%", key: "0", run: ed("zoom100") },
        { label: "화면 전체 보기", key: "F", run: ed("fit") },
        { label: "고른 그림에 맞춰 보기", key: "Shift+F", run: ed("fitsel") },
        null,
        { label: "밝은 화면", checked: theme === "light", run: () => setTheme("light") },
        { label: "어두운 화면", checked: theme === "dark", run: () => setTheme("dark") },
      ],
    },
    {
      label: "심볼",
      items: [
        { label: "심볼 고르기…", key: "7", run: ed("symbols") },
        { label: "고른 그림으로 심볼 만들기…", run: ed("makesym") },
      ],
    },
    {
      label: "도움말",
      items: [
        { label: "단축키…", run: () => setDialog({ title: "단축키", wide: true, body: <Shortcuts />, ok: "닫기", onOk: () => {} }) },
        { label: "NeoX View 정보…", run: () => setDialog({ title: "NeoX View", body: <p>버전 {APP_VERSION}<br /><span className="sub small">NeoX 감시 프로그램: 작화·태그·실행. NetHub 메모리 서버(TCP 7400)에 연결합니다.</span></p>, ok: "닫기", onOk: () => {} }) },
      ],
    },
  ];

  return (
    <div className="app">
      {/* Own caption, as in NeoX NetHub (the window has no system title bar). Close goes through the unsaved-changes check. */}
      <header className="caption" data-tauri-drag-region>
        <span className="brand" data-tauri-drag-region>NeoX <b>View</b></span>
        <span className="ver" data-tauri-drag-region>v{APP_VERSION}</span>
        <span className="proj" title={path ?? "아직 저장 안 함"} data-tauri-drag-region>{dirty ? "● " : ""}{project.name}</span>
        <span className="grow drag" data-tauri-drag-region />
        <div className="seg" role="group" aria-label="화면 밝기">
          <button className={theme === "light" ? "on" : ""} onClick={() => setTheme("light")}>☀ 밝게</button>
          <button className={theme === "dark" ? "on" : ""} onClick={() => setTheme("dark")}>☾ 어둡게</button>
        </div>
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

      <div className="menurow">
        <Menubar menus={menus} />
        <span className="msep" />
        <nav className="modes" role="tablist" aria-label="모드">
          <button role="tab" aria-selected={mode === "draw"} className={`mode ${mode === "draw" ? "on" : ""}`} onClick={() => switchMode("draw")}>✎ 작화</button>
          <button role="tab" aria-selected={mode === "tags"} className={`mode ${mode === "tags" ? "on" : ""}`} onClick={() => switchMode("tags")}># 태그</button>
          <button role="tab" aria-selected={mode === "run"} className={`mode run ${mode === "run" ? "on" : ""}`} onClick={() => switchMode("run")} title="F5">▶ 실행</button>
        </nav>
        <span className="grow" />
        <div className="filebtns">
          <button className="btn sm" onClick={doOpen} title="열기 (Ctrl+O)">열기</button>
          <button className="btn sm" onClick={doSave} title="저장 (Ctrl+S)">{dirty ? "● 저장" : "저장"}</button>
          <button className="btn sm" onClick={settings}>설정</button>
        </div>
      </div>

      <main className="content">
        {mode === "draw" && <Editor key={gen} openDialog={setDialog} />}
        {mode === "tags" && <TagTable key={gen} openDialog={setDialog} />}
        {mode === "run" && <Runtime key={gen} project={project} openDialog={setDialog} />}
      </main>

      <footer className="status" role="status">
        <span className={`st-mode ${mode === "run" ? "run" : ""}`}>{mode === "draw" ? "작화" : mode === "tags" ? "태그" : "실행"}</span>
        <StatusHint />
        <span className="note">{note}</span>
        <span className="grow" />
        <span className="st-cell" title={path ?? "아직 파일로 저장하지 않았습니다"}>{dirty ? "● 저장 안 됨" : "저장됨"} · {path ? path.split(/[\\/]/).pop() : "새 파일"}</span>
        <span className="st-cell">화면 {project.pages.length} · 태그 {project.tags.length} · 사용자 심볼 {project.symbols.length}</span>
        <LinkStatus project={project} running={mode === "run"} />
      </footer>
      {dialog && <Dialog spec={dialog} close={() => setDialog(null)} />}
    </div>
  );
}

function StatusHint() {
  const hint = useHint();
  return hint ? <span className="st-cell">{hint}</span> : null;
}

/** NetHub link in the status bar; on its own so live updates redraw only this. */
function LinkStatus({ project, running }: { project: Project; running: boolean }) {
  useLiveVersion();
  const link = getLink();
  const at = `${project.server.host}:${project.server.port}`;
  const [cls, word] = !running ? ["", "대기"] : ({
    idle: ["", "연결 안 함"], connecting: ["warn", "◌ 연결 중"], online: ["good", "● 연결됨"], offline: ["bad", "✕ 끊김"], sim: ["sim", "◆ 시뮬레이션"],
  } as const)[link.state];
  return <span className={`st-cell st-link ${cls}`} title={link.message || "값을 받아 오는 NetHub 메모리 서버의 주소와 연결 상태"}>메모리 서버 {at} · {word}</span>;
}

function Shortcuts() {
  const rows: [string, string][] = [
    ["F5", "편집 ↔ 실행"], ["Ctrl+S / Ctrl+Shift+S", "저장 / 다른 이름으로 저장"], ["Ctrl+O", "열기"],
    ["Ctrl+Z / Ctrl+Y", "되돌리기 / 다시 하기"], ["Ctrl+C / X / V / D", "복사 / 잘라내기 / 붙여넣기 / 복제"],
    ["Delete", "지우기"], ["Ctrl+A", "모두 고르기"], ["화살표 (Shift = 10)", "미세 이동"],
    ["Ctrl+] / Ctrl+[", "맨 앞 / 맨 뒤"], ["V R O L T", "선택 · 사각형 · 원 · 선 · 글씨"], ["H / Z / X / W", "손(화면 이동) · 확대 · 축소 · 영역 확대"], ["+ / - / 0", "한 단계 확대 · 축소 · 100%"],
    ["1 ~ 6", "값 표시 · 램프 · 차단기 · 막대 · 버튼 · 화면 이동"], ["7", "심볼 고르기"],
    ["F / Shift+F", "화면 전체 보기 / 고른 그림에 맞춰 보기"], ["Ctrl+휠 / Space·휠 버튼 끌기", "확대 / 이동"], ["PageUp / PageDown", "실행 화면 넘기기"], ["Esc", "선택 풀기 · 창 닫기"],
  ];
  return (
    <table className="keytable">
      <tbody>{rows.map(([k, v]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{v}</td></tr>)}</tbody>
    </table>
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
