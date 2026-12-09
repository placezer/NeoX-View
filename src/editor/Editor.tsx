// NeoX Edit: drawing screen. Pages on the left, tools on top, properties on the right.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Item, Project } from "../types.ts";
import { canBeShape, newPage, uid } from "../logic.ts";
import { edit, redo, setHint, undo, useStore } from "../store.ts";
import type { EditorCmd } from "../Menubar.tsx";
import { Canvas, isTyping, updateItems, type Tool, type ViewCmd } from "./Canvas.tsx";
import { Inspector } from "./Inspector.tsx";
import type { DialogSpec } from "../ui.tsx";
import { infoOf } from "../symbols.tsx";
import { SymbolPalette, symbolMakerDialog } from "./SymbolPalette.tsx";

const TOOLS: { id: Tool; label: string; key: string; icon: string }[] = [
  { id: "select", label: "선택", key: "V", icon: "↖" },
  { id: "rect", label: "사각형", key: "R", icon: "▭" },
  { id: "ellipse", label: "원", key: "O", icon: "◯" },
  { id: "line", label: "선", key: "L", icon: "╱" },
  { id: "text", label: "글씨", key: "T", icon: "A" },
  { id: "value", label: "값 표시", key: "1", icon: "12.3" },
  { id: "lamp", label: "램프", key: "2", icon: "●" },
  { id: "breaker", label: "차단기", key: "3", icon: "▣" },
  { id: "bar", label: "막대", key: "4", icon: "▮" },
  { id: "button", label: "버튼", key: "5", icon: "⏻" },
  { id: "link", label: "화면 이동", key: "6", icon: "→" },
];

/** Cursor tools (left strip): what the mouse does on the page. Icons are 24×24 stroke paths. */
const CURSORS: { id: Tool; label: string; key: string; tip: string; d: string }[] = [
  { id: "select", label: "선택", key: "V", tip: "눌러서 고르고 끌어서 옮기기 · 빈 곳을 끌면 여러 개 고르기", d: "M5 3l13 8-6 1.5L9.5 19z" },
  { id: "hand", label: "손 (화면 이동)", key: "H", tip: "끌어서 화면 옮기기 · 다른 도구에서도 Space나 휠 버튼을 누른 채 끌면 됩니다", d: "M8 12V5.5a1.5 1.5 0 013 0V11m0-6.5a1.5 1.5 0 013 0V11m0-5a1.5 1.5 0 013 0v8.5a6.5 6.5 0 01-6.5 6.5c-2.6 0-4-1-5.3-3L5 14.5c-.9-1.5 1-2.9 2.200-1.600L8 14" },
  { id: "zoomin", label: "확대", key: "Z", tip: "누른 곳을 확대 · 끌면 그 영역을 화면 가득 · Alt나 오른쪽 버튼은 축소", d: "M10.5 17a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM15.500 15.500L21 21M10.5 7.5v6M7.5 10.5h6" },
  { id: "zoomout", label: "축소", key: "X", tip: "누른 곳을 축소 · Alt나 오른쪽 버튼은 확대", d: "M10.5 17a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM15.500 15.500L21 21M7.5 10.5h6" },
  { id: "zoombox", label: "영역 확대", key: "W", tip: "끌어서 그린 영역을 화면 가득 보기", d: "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 9h6v6H9z" },
];
const VIEWS: { cmd: ViewCmd; label: string; key: string; d: string }[] = [
  { cmd: "in", label: "한 단계 확대", key: "+", d: "M12 5v14M5 12h14" },
  { cmd: "out", label: "한 단계 축소", key: "-", d: "M5 12h14" },
  { cmd: "fit", label: "화면 전체 보기", key: "F", d: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" },
  { cmd: "fitsel", label: "고른 그림에 맞춰 보기 (고른 것이 없으면 그림 전체)", key: "Shift+F", d: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M9 9h6v6H9z" },
];

let clipboard: Item[] = [];

export function Editor({ openDialog }: { openDialog: (d: DialogSpec) => void }) {
  const { project, past, future } = useStore();
  const [pageId, setPageId] = useState(project.start);
  const page = project.pages.find((p) => p.id === pageId) ?? project.pages[0];
  const [tool, setTool] = useState<Tool>("select");
  const [symOpen, setSymOpen] = useState(false);
  const curSym = tool.startsWith("sym:") ? infoOf(tool.slice(4), project.symbols) : null;
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [grid, setGrid] = useState(10);
  const [snap, setSnap] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [fit] = useState(0);
  const [viewCmd, setViewCmd] = useState<{ id: number; cmd: ViewCmd }>({ id: 0, cmd: "fit" });
  const view = (cmd: ViewCmd) => setViewCmd((v) => ({ id: v.id + 1, cmd }));
  const [keepTool, setKeepTool] = useState(false);

  const tags = useMemo(() => new Map(project.tags.map((t) => [t.id, t])), [project.tags]);
  const pageName = useCallback((id: string | null) => project.pages.find((p) => p.id === id)?.name ?? "(화면 없음)", [project.pages]);

  useEffect(() => { setSel(new Set()); }, [page.id]);

  // Drop selection of items that no longer exist (undo, delete).
  useEffect(() => {
    const ids = new Set(page.items.map((i) => i.id));
    if ([...sel].some((id) => !ids.has(id))) setSel(new Set([...sel].filter((id) => ids.has(id))));
  }, [page.items, sel]);

  const delSel = () => {
    if (sel.size === 0) return;
    updateItems(page.id, (items) => items.filter((i) => !sel.has(i.id) || i.locked));
    setSel(new Set());
  };
  const paste = (items: Item[], dx: number) => {
    const copies = items.map((i) => ({ ...i, id: uid("i"), x: i.x + dx, y: i.y + dx, locked: false }));
    updateItems(page.id, (list) => [...list, ...copies]);
    setSel(new Set(copies.map((c) => c.id)));
  };
  const order = (how: "front" | "back" | "up" | "down") => {
    updateItems(page.id, (items) => {
      const picked = items.filter((i) => sel.has(i.id));
      const rest = items.filter((i) => !sel.has(i.id));
      if (how === "front") return [...rest, ...picked];
      if (how === "back") return [...picked, ...rest];
      const a = [...items];
      const idx = a.map((i, k) => (sel.has(i.id) ? k : -1)).filter((k) => k >= 0);
      if (how === "up") for (const k of idx.reverse()) { if (k < a.length - 1 && !sel.has(a[k + 1].id)) [a[k], a[k + 1]] = [a[k + 1], a[k]]; }
      else for (const k of idx) { if (k > 0 && !sel.has(a[k - 1].id)) [a[k], a[k - 1]] = [a[k - 1], a[k]]; }
      return a;
    });
  };
  const nudge = (dx: number, dy: number) =>
    updateItems(page.id, (items) => items.map((i) => (sel.has(i.id) && !i.locked ? { ...i, x: i.x + dx, y: i.y + dy } : i)), "nudge");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping() || document.querySelector(".modal-back")) return;
      const k = e.key;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && k.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (ctrl && k.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
      if (ctrl && k.toLowerCase() === "a") { e.preventDefault(); setSel(new Set(page.items.map((i) => i.id))); return; }
      if (ctrl && k.toLowerCase() === "c") { clipboard = page.items.filter((i) => sel.has(i.id)); return; }
      if (ctrl && k.toLowerCase() === "x") { clipboard = page.items.filter((i) => sel.has(i.id)); delSel(); return; }
      if (ctrl && k.toLowerCase() === "v") { e.preventDefault(); if (clipboard.length) paste(clipboard, 20); return; }
      if (ctrl && k.toLowerCase() === "d") { e.preventDefault(); paste(page.items.filter((i) => sel.has(i.id)), 20); return; }
      if (ctrl && k === "]") { order("front"); return; }
      if (ctrl && k === "[") { order("back"); return; }
      if (ctrl) return;
      if (k === "Delete" || k === "Backspace") { delSel(); return; }
      if (k === "Escape") { setSel(new Set()); setTool("select"); setSymOpen(false); return; }
      if (k === "7") { e.preventDefault(); setSymOpen((o) => !o); return; }
      if (k.startsWith("Arrow") && sel.size) {
        e.preventDefault();
        const s = e.shiftKey ? 10 : 1;
        nudge(k === "ArrowLeft" ? -s : k === "ArrowRight" ? s : 0, k === "ArrowUp" ? -s : k === "ArrowDown" ? s : 0);
        return;
      }
      if (k.toLowerCase() === "f") { view(e.shiftKey ? "fitsel" : "fit"); return; }
      if (k === "+" || k === "=") { view("in"); return; }
      if (k === "-" || k === "_") { view("out"); return; }
      if (k === "0") { view("100"); return; }
      const c = CURSORS.find((x) => x.key.toLowerCase() === k.toLowerCase());
      if (c) { setTool(c.id); return; }
      const t = TOOLS.find((x) => x.key.toLowerCase() === k.toLowerCase());
      if (t) setTool(t.id);
    };
    // The same commands from the menu bar.
    const onCmd = (e: Event) => {
      const picked = page.items.filter((i) => sel.has(i.id));
      switch ((e as CustomEvent<EditorCmd>).detail) {
        case "copy": clipboard = picked; break;
        case "cut": clipboard = picked; delSel(); break;
        case "paste": if (clipboard.length) paste(clipboard, 20); break;
        case "dup": if (picked.length) paste(picked, 20); break;
        case "del": delSel(); break;
        case "selall": setSel(new Set(page.items.map((i) => i.id))); break;
        case "front": order("front"); break;
        case "back": order("back"); break;
        case "fit": view("fit"); break;
        case "fitsel": view("fitsel"); break;
        case "zoomin": view("in"); break;
        case "zoomout": view("out"); break;
        case "zoom100": view("100"); break;
        case "symbols": setSymOpen(true); break;
        case "makesym":
          if (picked.length === 0) openDialog({ title: "심볼 만들기", body: <p>먼저 화면에서 도형·선·글씨·심볼을 그리고 모두 고른 뒤 다시 누르세요.</p>, ok: "확인", onOk: () => {} });
          else if (!picked.every(canBeShape)) openDialog({ title: "심볼 만들기", body: <p>심볼로 만들 수 있는 것은 사각형·원·선·글씨·라이브러리 심볼입니다. 값 표시·버튼 같은 것은 빼고 고르세요.</p>, ok: "확인", onOk: () => {} });
          else makeSymbol();
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("neox-cmd", onCmd);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("neox-cmd", onCmd); };
  });

  // Status bar: where we are and what is picked.
  useEffect(() => {
    const toolName = curSym ? curSym.name : (CURSORS.find((t) => t.id === tool) ?? TOOLS.find((t) => t.id === tool))?.label ?? "";
    setHint(`${page.name} ${Math.round(page.width)}×${Math.round(page.height)} · 그림 ${page.items.length} · 선택 ${sel.size} · 도구 ${toolName} · ${Math.round(zoom * 100)}%`);
  });
  useEffect(() => () => setHint(""), []);

  const makeSymbol = () => {
    const items = page.items.filter((i) => sel.has(i.id));
    if (items.length === 0) return;
    setSymOpen(false);
    openDialog(symbolMakerDialog(page.id, items, (placed) => { if (placed) setSel(new Set([placed])); }));
  };

  const addPage = () => {
    const p = newPage(project.pages.length + 1);
    edit((pr) => ({ ...pr, pages: [...pr.pages, p] }));
    setPageId(p.id);
  };
  const dupPage = () => {
    const p = { ...page, id: uid("p"), name: `${page.name} 복사`, items: page.items.map((i) => ({ ...i, id: uid("i") })) };
    edit((pr) => ({ ...pr, pages: [...pr.pages, p] }));
    setPageId(p.id);
  };
  const delPage = () => {
    if (project.pages.length <= 1) return;
    openDialog({
      title: "화면 지우기",
      body: <p>“{page.name}” 화면과 그 위의 그림 {page.items.length}개를 지웁니다. 되돌리기(Ctrl+Z)로 되살릴 수 있습니다.</p>,
      ok: "지우기",
      danger: true,
      onOk: () => {
        const rest = project.pages.filter((p) => p.id !== page.id);
        edit((pr: Project) => ({
          ...pr,
          pages: rest.map((p) => ({ ...p, items: p.items.map((i) => (i.target === page.id ? { ...i, target: null } : i)) })),
          start: pr.start === page.id ? rest[0].id : pr.start,
        }));
        setPageId(rest[0].id);
      },
    });
  };

  return (
    <div className="editor">
      <aside className="pages" aria-label="화면 목록">
        <div className="side-h"><span>화면 {project.pages.length}</span>
          <span className="gap4">
            <button className="btn sm" onClick={addPage} title="새 화면">＋</button>
            <button className="btn sm" onClick={dupPage} title="이 화면 복사">⧉</button>
            <button className="btn sm" onClick={delPage} disabled={project.pages.length <= 1} title="이 화면 지우기">🗑</button>
          </span>
        </div>
        {project.pages.map((p) => (
          <button key={p.id} className={`pageitem ${p.id === page.id ? "sel" : ""}`} onClick={() => setPageId(p.id)}>
            <span className="name">{p.name}</span>
            <span className="sub small">{p.id === project.start ? "★ 시작 · " : ""}{p.items.length}개</span>
          </button>
        ))}
      </aside>

      <section className="work">
        <div className="toolbar" role="toolbar" aria-label="그리기 도구">
          {TOOLS.map((t) => (
            <button key={t.id} className={`tool ${tool === t.id ? "on" : ""}`} onClick={() => setTool(t.id)} title={`${t.label} (${t.key})`} aria-pressed={tool === t.id}>
              <span className="ti">{t.icon}</span><span className="tl">{t.label}</span>
            </button>
          ))}
          <span className="sympick">
            <button className={`tool ${curSym ? "on" : ""}`} onClick={() => setSymOpen((o) => !o)} title="전력 심볼 (7)" aria-expanded={symOpen} aria-haspopup="true">
              <span className="ti">⏚</span><span className="tl">{curSym ? curSym.name.split(" ").slice(0, 2).join(" ") : "심볼"} ▾</span>
            </button>
            {symOpen && (
              <SymbolPalette project={project} tool={tool} openDialog={openDialog} close={() => setSymOpen(false)}
                pick={(id) => { setTool(`sym:${id}`); setSymOpen(false); }}
                selected={page.items.filter((i) => sel.has(i.id))} makeSymbol={makeSymbol} />
            )}
          </span>
          <span className="tsep" />
          <button className="btn sm" onClick={undo} disabled={past.length === 0} title="되돌리기 (Ctrl+Z)">↶ 되돌리기</button>
          <button className="btn sm" onClick={redo} disabled={future.length === 0} title="다시 하기 (Ctrl+Y)">↷</button>
          <span className="tsep" />
          <button className="btn sm" onClick={() => order("front")} disabled={!sel.size} title="맨 앞으로 (Ctrl+])">맨 앞</button>
          <button className="btn sm" onClick={() => order("back")} disabled={!sel.size} title="맨 뒤로 (Ctrl+[)">맨 뒤</button>
          <button className="btn sm" onClick={() => paste(page.items.filter((i) => sel.has(i.id)), 20)} disabled={!sel.size} title="복제 (Ctrl+D)">복제</button>
          <button className="btn sm" onClick={delSel} disabled={!sel.size} title="지우기 (Delete)">지우기</button>
          <span className="grow" />
          <label className="check sm"><input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} /> 격자 맞춤</label>
          <select className="input sm" value={grid} onChange={(e) => setGrid(Number(e.target.value))} aria-label="격자 간격">
            {[0, 5, 10, 20, 40].map((g) => <option key={g} value={g}>{g ? `${g}px` : "격자 없음"}</option>)}
          </select>
          <label className="check sm" title="그림을 놓은 뒤에도 같은 도구로 계속 그립니다 (Esc로 끝)"><input type="checkbox" checked={keepTool} onChange={(e) => setKeepTool(e.target.checked)} /> 연속 그리기</label>
        </div>
        <div className="canvas-area">
          <div className="cursorbar" role="toolbar" aria-label="커서 도구" aria-orientation="vertical">
            {CURSORS.map((c) => (
              <button key={c.id} className={`cbtn ${tool === c.id ? "on" : ""}`} onClick={() => setTool(c.id)} aria-pressed={tool === c.id} aria-label={c.label} title={`${c.label} (${c.key}) — ${c.tip}`}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d={c.d} /></svg>
              </button>
            ))}
            <div className="csep" />
            {VIEWS.map((v) => (
              <button key={v.cmd} className="cbtn" onClick={() => view(v.cmd)} aria-label={v.label} title={`${v.label} (${v.key})`}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d={v.d} /></svg>
              </button>
            ))}
            <button className="cbtn" onClick={() => view("100")} aria-label="실제 크기 100%" title={`지금 ${Math.round(zoom * 100)}% — 누르면 실제 크기 100% (0)`}>
              <span className="zt">{Math.round(zoom * 100)}</span>
            </button>
          </div>
        <Canvas page={page} tags={tags} syms={project.symbols} pageName={pageName} tool={tool} setTool={setTool} sel={sel} setSel={setSel}
          grid={grid} snap={snap} zoom={zoom} setZoom={setZoom} fitSignal={fit} viewCmd={viewCmd} keepTool={keepTool} />
        </div>
      </section>

      <aside className="inspector" aria-label="속성">
        <Inspector project={project} page={page} sel={sel} setSel={setSel} makeSymbol={makeSymbol} />
      </aside>
    </div>
  );
}
