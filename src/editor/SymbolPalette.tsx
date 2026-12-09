// Symbol picker (by standard, category and search) and the tool that turns
// drawn shapes into a user symbol.
import { useMemo, useState } from "react";
import type { Item, Project, UserShape, UserSymbol } from "../types.ts";
import { bounds, canBeShape, makeUserSymbol, newItem } from "../logic.ts";
import { edit } from "../store.ts";
import { Field, type DialogSpec } from "../ui.tsx";
import { drawUserSymbol } from "../render.tsx";
import {
  CATS, STDS, STD_NAME, drawSymbol, findSymbols, symInfo, userSymInfo,
  type Std, type SymCat, type SymInfo, type SymState, type SymStateKind,
} from "../symbols.tsx";

const STD_KEY = "neoxv.symstd";

export const STATE_NAME: Record<SymStateKind | "", string> = {
  "": "없음 (그림만)",
  sw: "개폐 — DI/DO 1 = 투입, 0 = 개방 (눌러서 조작)",
  run: "운전 — DI/DO 1 = 운전, 0 = 정지",
  trip: "동작 — DI 1 = 동작(경보), 0 = 정상",
  lamp: "표시등 — DI/DO 1 = 켜짐",
  sel: "절환 — DI/DO 1 = 1측, 0 = 2측",
  val: "값 — AI/AO 값을 아래에 표시",
};

function Icon({ s, user }: { s: SymInfo; user?: UserSymbol }) {
  return (
    <svg viewBox={`-6 -4 ${s.w + 12} ${s.h + 8}`} width="34" height="40" aria-hidden="true">
      {user ? drawUserSymbol(user, 0, 0, s.w, s.h, null) : drawSymbol(s.id, 0, 0, s.w, s.h, null, "")}
    </svg>
  );
}

interface Props {
  project: Project;
  tool: string;
  pick: (id: string) => void;
  /** items selected on the page, for "make a symbol" */
  selected: Item[];
  makeSymbol: () => void;
  openDialog: (d: DialogSpec) => void;
  close: () => void;
}

export function SymbolPalette({ project, tool, pick, selected, makeSymbol, openDialog, close }: Props) {
  const [std, setStdRaw] = useState<Std | "">(() => {
    const v = localStorage.getItem(STD_KEY) as Std | null;
    return v && STDS.includes(v) ? v : "";
  });
  const [cat, setCat] = useState<SymCat | "">("");
  const [q, setQ] = useState("");
  const setStd = (v: Std | "") => { setStdRaw(v); localStorage.setItem(STD_KEY, v); };

  const users = project.symbols;
  const lib = useMemo(() => (cat === "user" ? [] : findSymbols(std, cat, q)), [std, cat, q]);
  const mine = useMemo(() => {
    if (cat && cat !== "user") return [];
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return users.filter((u) => words.every((w) => u.name.toLowerCase().includes(w)));
  }, [users, cat, q]);

  const canMake = selected.length > 0 && selected.every(canBeShape);
  const del = (u: UserSymbol) => {
    const used = project.pages.reduce((n, p) => n + p.items.filter((i) => i.type === "symbol" && i.sym === u.id).length, 0);
    openDialog({
      title: "사용자 심볼 지우기",
      body: <p>“{u.name}” 심볼을 목록에서 지웁니다.{used > 0 ? ` 화면에 놓인 ${used}개는 빈 상자(?)로 남습니다.` : ""} 되돌리기(Ctrl+Z)로 되살릴 수 있습니다.</p>,
      ok: "지우기",
      danger: true,
      onOk: () => edit((p) => ({ ...p, symbols: p.symbols.filter((s) => s.id !== u.id) })),
    });
  };

  return (
    <div className="sympalette" role="dialog" aria-label="전력 심볼 고르기" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } }}>
      <div className="symfind">
        <input className="input" autoFocus placeholder="찾기: VCB, 51G, OCGR, 변압기, ct …" value={q} onChange={(e) => setQ(e.target.value)} aria-label="심볼 찾기"
          onKeyDown={(e) => { if (e.key === "Enter") { const first = mine[0]?.id ?? lib[0]?.id; if (first) pick(first); } }} />
        <div className="chips" role="group" aria-label="표준">
          <button className={`chip ${std === "" ? "on" : ""}`} onClick={() => setStd("")} aria-pressed={std === ""}>모든 표준</button>
          {STDS.map((s) => <button key={s} className={`chip ${std === s ? "on" : ""}`} onClick={() => setStd(s)} aria-pressed={std === s} title={STD_NAME[s]}>{s}</button>)}
        </div>
      </div>
      <div className="chips" role="group" aria-label="분류">
        <button className={`chip ${cat === "" ? "on" : ""}`} onClick={() => setCat("")} aria-pressed={cat === ""}>전체</button>
        <button className={`chip ${cat === "user" ? "on" : ""}`} onClick={() => setCat("user")} aria-pressed={cat === "user"}>사용자 {users.length}</button>
        {CATS.map((c) => <button key={c.id} className={`chip ${cat === c.id ? "on" : ""}`} onClick={() => setCat(c.id)} aria-pressed={cat === c.id}>{c.name}</button>)}
      </div>
      <div className="symgrid">
        {mine.map((u) => (
          <div key={u.id} className={`symbtn ${tool === `sym:${u.id}` ? "on" : ""}`}>
            <button className="symgo" onClick={() => pick(u.id)} title={`${u.name} — 화면을 눌러 놓기`}>
              <Icon s={userSymInfo(u)} user={u} />
              <span className="symname">{u.name}<small>사용자</small></span>
            </button>
            <button className="symdel" onClick={() => del(u)} title="이 사용자 심볼 지우기" aria-label={`${u.name} 지우기`}>×</button>
          </div>
        ))}
        {lib.map((s) => (
          <div key={s.id} className={`symbtn ${tool === `sym:${s.id}` ? "on" : ""}`}>
            <button className="symgo" onClick={() => pick(s.id)} title={`${s.name} — 화면을 눌러 놓기`}>
              <Icon s={s} />
              <span className="symname">{s.name}<small>{s.std.join(" · ")}{s.state ? " · 태그" : ""}</small></span>
            </button>
          </div>
        ))}
        {mine.length + lib.length === 0 && (
          <p className="sub small symnone">
            {cat === "user" && !q ? "아직 만든 심볼이 없습니다. 도형·선·글씨·심볼로 그린 뒤 모두 고르고 아래 “심볼 만들기”를 누르세요." : "맞는 심볼이 없습니다. 없는 심볼은 직접 그려서 “심볼 만들기”로 등록할 수 있습니다."}
          </p>
        )}
      </div>
      <div className="symfoot">
        <span className="sub small">{mine.length + lib.length}개</span>
        <span className="grow" />
        <button className="btn sm" onClick={makeSymbol} disabled={!canMake}
          title={canMake ? "고른 그림을 사용자 심볼로 등록" : "먼저 화면에서 도형·선·글씨·심볼을 그리고 고르세요"}>
          ＋ 고른 그림 {selected.length}개로 심볼 만들기
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- symbol maker

interface Draft { name: string; state: SymStateKind | ""; opts: { when: UserShape["when"]; tint: boolean }[]; replace: boolean }

const SHAPE_NAME: Record<UserShape["type"], string> = { rect: "사각형", ellipse: "원", line: "선", text: "글씨", symbol: "심볼" };
const MAKER_STATES: (SymStateKind | "")[] = ["", "sw", "run", "trip", "lamp"];

function Maker({ items, draft }: { items: Item[]; draft: Draft }) {
  const [, bump] = useState(0);
  const set = (f: (d: Draft) => void) => { f(draft); bump((n) => n + 1); };
  const def = makeUserSymbol(items, draft.name, draft.state, draft.opts);
  const fake = (on: boolean): SymState => ({ on, bad: false, alarm: false, words: ["ON", "OFF"] });
  const view = (st: SymState | null, cap: string) => (
    <figure className="makerview">
      <svg viewBox={`-8 -8 ${def.w + 16} ${def.h + 30}`} width="150" height="130">{drawUserSymbol(def, 0, 0, def.w, def.h, st)}</svg>
      <figcaption className="sub small">{cap}</figcaption>
    </figure>
  );
  return (
    <div className="maker">
      <Field label="심볼 이름">
        <input className="input" autoFocus value={draft.name} placeholder="예: 우리 회사 VCB" onChange={(e) => set((d) => { d.name = e.target.value; })} />
      </Field>
      <Field label="태그 상태">
        <select className="input" value={draft.state} onChange={(e) => set((d) => { d.state = e.target.value as Draft["state"]; })}>
          {MAKER_STATES.map((s) => <option key={s} value={s}>{STATE_NAME[s]}</option>)}
        </select>
      </Field>
      <div className="makerviews">
        {draft.state ? <>{view(fake(false), "태그 0일 때")}{view(fake(true), "태그 1일 때")}</> : view(null, `미리 보기 · ${Math.round(def.w)} × ${Math.round(def.h)}`)}
      </div>
      {draft.state && (
        <>
          <p className="sub small">도형마다 언제 보일지와 상태 색을 입힐지 정합니다. 예: 닫힌 날은 “1일 때만”, 열린 날은 “0일 때만”.</p>
          <table className="makertable">
            <thead><tr><th>도형</th><th>보이기</th><th>상태 색</th></tr></thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={it.id}>
                  <td>{i + 1}. {SHAPE_NAME[it.type as UserShape["type"]]}{it.type === "text" ? ` “${it.text}”` : it.type === "symbol" ? ` ${symInfo(it.sym).name}` : ""}</td>
                  <td>
                    <select className="input sm" value={draft.opts[i].when} aria-label={`도형 ${i + 1} 보이기`} onChange={(e) => set((d) => { d.opts[i].when = e.target.value as UserShape["when"]; })}>
                      <option value="">항상</option>
                      <option value="on">1일 때만</option>
                      <option value="off">0일 때만</option>
                    </select>
                  </td>
                  <td><input type="checkbox" checked={draft.opts[i].tint} aria-label={`도형 ${i + 1} 상태 색`} onChange={(e) => set((d) => { d.opts[i].tint = e.target.checked; })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <label className="check">
        <input type="checkbox" checked={draft.replace} onChange={(e) => set((d) => { d.replace = e.target.checked; })} />
        고른 그림을 이 심볼 하나로 바꾸기
      </label>
      <p className="sub small">심볼은 프로젝트 파일에 함께 저장되고, 심볼 목록의 “사용자”에 나타납니다. 고치려면 놓은 심볼을 “도형으로 풀기” 한 뒤 다시 만드세요.</p>
    </div>
  );
}

/** Dialog that registers the selected items of a page as a user symbol. */
export function symbolMakerDialog(pageId: string, items: Item[], done: (placedId: string | null) => void): DialogSpec {
  const draft: Draft = { name: "", state: "", opts: items.map(() => ({ when: "", tint: false })), replace: true };
  return {
    title: "사용자 심볼 만들기",
    wide: true,
    body: <Maker items={items} draft={draft} />,
    ok: "심볼 등록",
    onOk: () => {
      if (!draft.name.trim()) throw new Error("심볼 이름을 넣으세요");
      const def = makeUserSymbol(items, draft.name, draft.state, draft.opts);
      const b = bounds(items)!;
      const placed: Item | null = draft.replace ? { ...newItem("symbol", b.x, b.y), sym: def.id, w: def.w, h: def.h } : null;
      const ids = new Set(items.map((i) => i.id));
      edit((p) => ({
        ...p,
        symbols: [...p.symbols, def],
        pages: placed ? p.pages.map((pg) => (pg.id === pageId ? { ...pg, items: [...pg.items.filter((i) => !ids.has(i.id)), placed] } : pg)) : p.pages,
      }));
      done(placed?.id ?? null);
    },
  };
}
