// Property panel: page (nothing selected), one item, or several items.
import { useMemo, useState } from "react";
import type { ButtonAction, Item, Page, Project, Tag, TagKind } from "../types.ts";
import { align, canBeShape, ungroupUserSymbol, type Align } from "../logic.ts";
import { edit } from "../store.ts";
import { updateItems } from "./Canvas.tsx";
import { ColorField, Field, NumField } from "../ui.tsx";
import { CATS, SYMBOLS, infoOf, isUserSym, symTagKinds, type SymStateKind } from "../symbols.tsx";

const TYPE_NAME: Record<Item["type"], string> = {
  rect: "사각형", ellipse: "원", line: "선", text: "글씨", value: "값 표시", lamp: "램프",
  breaker: "차단기", bar: "막대 그래프", button: "버튼", link: "화면 이동", symbol: "전력 심볼",
};

/** Which tag kinds each item can show. */
const KINDS_FOR: Partial<Record<Item["type"], TagKind[]>> = {
  value: ["AI", "AO", "DI", "DO"],
  lamp: ["DI", "DO"],
  breaker: ["DI", "DO"],
  bar: ["AI", "AO"],
  button: ["DO", "AO"],
};

export function TagPicker({ tags, kinds, value, onChange }: { tags: Tag[]; kinds: TagKind[]; value: string | null; onChange: (id: string | null) => void }) {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return tags
      .filter((t) => kinds.includes(t.kind))
      .filter((t) => !ql || t.name.toLowerCase().includes(ql) || t.desc.toLowerCase().includes(ql))
      .slice(0, 500);
  }, [tags, kinds, q]);
  const cur = tags.find((t) => t.id === value);
  return (
    <div className="tagpick">
      <input className="input" placeholder={`태그 찾기 (${kinds.join("·")})`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="태그 찾기" />
      <select className="input" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} aria-label="연결할 태그" size={Math.min(8, list.length + 2)}>
        <option value="">(연결 안 함)</option>
        {cur && !list.includes(cur) && <option value={cur.id}>{cur.name} · {cur.kind}</option>}
        {list.map((t) => (
          <option key={t.id} value={t.id}>{t.name} · {t.kind}{t.desc ? ` · ${t.desc}` : ""}</option>
        ))}
      </select>
      {cur && <div className="sub small">포트 {cur.port} · {cur.mem} {cur.index}{cur.bit !== null ? `.${cur.bit}` : ""}{cur.unit ? ` · ${cur.unit}` : ""}</div>}
    </div>
  );
}

interface Props {
  project: Project;
  page: Page;
  sel: Set<string>;
  setSel: (s: Set<string>) => void;
  makeSymbol: () => void;
}

export function Inspector({ project, page, sel, setSel, makeSymbol }: Props) {
  const items = page.items.filter((i) => sel.has(i.id));
  if (items.length === 0) return <PageProps project={project} page={page} />;
  if (items.length > 1) return <MultiProps page={page} items={items} sel={sel} makeSymbol={makeSymbol} />;
  return <ItemProps project={project} page={page} it={items[0]} setSel={setSel} makeSymbol={makeSymbol} />;
}

function PageProps({ project, page }: { project: Project; page: Page }) {
  const set = (p: Partial<Page>, key: string) =>
    edit((pr) => ({ ...pr, pages: pr.pages.map((x) => (x.id === page.id ? { ...x, ...p } : x)) }), `pg${page.id}${key}`);
  return (
    <div className="insp">
      <h3>화면</h3>
      <Field label="이름"><input className="input" value={page.name} onChange={(e) => set({ name: e.target.value }, "name")} /></Field>
      <div className="row2">
        <NumField label="너비" value={page.width} min={200} max={20000} onChange={(v) => set({ width: v }, "w")} />
        <NumField label="높이" value={page.height} min={200} max={20000} onChange={(v) => set({ height: v }, "h")} />
      </div>
      <ColorField label="배경색" value={page.bg} onChange={(v) => set({ bg: v }, "bg")} placeholder="테마 기본" />
      <label className="check">
        <input type="checkbox" checked={project.start === page.id} onChange={() => edit((p) => ({ ...p, start: page.id }))} />
        실행하면 처음 보이는 화면
      </label>
      <p className="sub small">도구를 고르고 끌어서 그립니다. 빈 곳을 끌면 여러 개를 고릅니다. Ctrl+휠: 확대, Space+끌기: 이동.</p>
    </div>
  );
}

function MultiProps({ page, items, sel, makeSymbol }: { page: Page; items: Item[]; sel: Set<string>; makeSymbol: () => void }) {
  const doAlign = (a: Align) => updateItems(page.id, (list) => align(list, sel, a));
  const setAll = (p: Partial<Item>, key: string) => updateItems(page.id, (list) => list.map((i) => (sel.has(i.id) ? { ...i, ...p } : i)), `multi${key}`);
  const A: [Align, string][] = [["left", "왼쪽"], ["hcenter", "가로 가운데"], ["right", "오른쪽"], ["top", "위"], ["vcenter", "세로 가운데"], ["bottom", "아래"], ["hspace", "가로 간격 같게"], ["vspace", "세로 간격 같게"]];
  return (
    <div className="insp">
      <h3>{items.length}개 선택</h3>
      <div className="aligns">
        {A.map(([k, label]) => (
          <button key={k} className="btn sm" onClick={() => doAlign(k)} disabled={(k === "hspace" || k === "vspace") && items.length < 3}>{label}</button>
        ))}
      </div>
      <ColorField label="채움색" value="" onChange={(v) => setAll({ fill: v }, "fill")} placeholder="한꺼번에 바꾸기" />
      <ColorField label="선 색" value="" onChange={(v) => setAll({ stroke: v }, "stroke")} placeholder="한꺼번에 바꾸기" />
      <NumField label="글자 크기" value={items[0].fontSize} min={6} max={200} onChange={(v) => setAll({ fontSize: v }, "fs")} />
      <MakeSymbolButton items={items} makeSymbol={makeSymbol} />
    </div>
  );
}

/** Registers the selected drawing as a user symbol (the symbol maker). */
function MakeSymbolButton({ items, makeSymbol }: { items: Item[]; makeSymbol: () => void }) {
  const ok = items.every(canBeShape);
  return (
    <>
      <button className="btn sm" onClick={makeSymbol} disabled={!ok}>＋ 고른 그림으로 심볼 만들기…</button>
      {!ok && <p className="sub small">심볼로 만들 수 있는 것은 사각형·원·선·글씨·라이브러리 심볼입니다.</p>}
    </>
  );
}

const STATE_HINT: Record<SymStateKind, string> = {
  sw: "DI/DO 태그 1 = 투입, 0 = 개방. 쓰기 주소가 있으면 실행 화면에서 눌러 조작합니다(확인창).",
  trip: "DI 태그가 1이면 “동작”. 태그의 ON 경보를 켜면 경보로도 올라갑니다.",
  run: "DI/DO 태그 1 = 운전(빨강), 0 = 정지(초록).",
  lamp: "DI/DO 태그 1 = 켜짐. 태그의 ON/OFF 글씨가 아래에 나옵니다.",
  sel: "DI/DO 태그 1 = 왼쪽(1측), 0 = 오른쪽(2측). 태그의 ON/OFF 글씨(예: 상용/예비)가 나옵니다.",
  val: "AI/AO 태그 값을 심볼 아래에 단위와 함께 보여 줍니다.",
};

function ItemProps({ project, page, it, setSel, makeSymbol }: { project: Project; page: Page; it: Item; setSel: (s: Set<string>) => void; makeSymbol: () => void }) {
  const info = it.type === "symbol" ? infoOf(it.sym, project.symbols) : null;
  const userDef = it.type === "symbol" && isUserSym(it.sym) ? project.symbols.find((u) => u.id === it.sym) : undefined;
  const ungroup = () => {
    if (!userDef) return;
    const parts = ungroupUserSymbol(it, userDef);
    updateItems(page.id, (list) => list.flatMap((i) => (i.id === it.id ? parts : [i])));
    setSel(new Set(parts.map((p) => p.id)));
  };
  const set = (p: Partial<Item>, key: string) => updateItems(page.id, (list) => list.map((i) => (i.id === it.id ? { ...i, ...p } : i)), `it${it.id}${key}`);
  const kinds: TagKind[] | undefined = info ? symTagKinds(info) : KINDS_FOR[it.type];
  const tag = project.tags.find((t) => t.id === it.tag);
  return (
    <div className="insp">
      <h3>{info ? info.name : TYPE_NAME[it.type]}</h3>
      {info && (
        <Field label="심볼">
          <select className="input" value={it.sym} onChange={(e) => {
            const s = infoOf(e.target.value, project.symbols);
            // Keep the tag only when the new symbol can show that kind of tag.
            const keep = tag && symTagKinds(s)?.includes(tag.kind);
            set({ sym: s.id, ...(keep ? {} : { tag: null }) }, "sym");
          }}>
            {project.symbols.length > 0 && (
              <optgroup label="사용자">
                {project.symbols.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </optgroup>
            )}
            {userDef === undefined && isUserSym(it.sym) && <option value={it.sym}>{info.name}</option>}
            {CATS.map((c) => (
              <optgroup key={c.id} label={c.name}>
                {SYMBOLS.filter((s) => s.cat === c.id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </optgroup>
            ))}
          </select>
          {info.std.length > 0 && <p className="sub small">표준: {info.std.join(" · ")}</p>}
          <p className="sub small">{info.state ? STATE_HINT[info.state] : "그림만 있는 심볼입니다. 차단기·개폐기·계전기·계기·전동기 같은 심볼은 태그를 연결하면 상태가 바뀝니다."}</p>
          {userDef && <button className="btn sm" onClick={ungroup} title="이 심볼을 도형으로 되돌려 고칠 수 있게 합니다">도형으로 풀기</button>}
        </Field>
      )}
      {!info && canBeShape(it) && <MakeSymbolButton items={[it]} makeSymbol={makeSymbol} />}
      <div className="row2">
        <NumField label="X" value={it.x} onChange={(v) => set({ x: v }, "x")} />
        <NumField label="Y" value={it.y} onChange={(v) => set({ y: v }, "y")} />
        <NumField label={it.type === "line" ? "가로 길이" : "너비"} value={it.w} onChange={(v) => set({ w: v }, "w")} />
        <NumField label={it.type === "line" ? "세로 길이" : "높이"} value={it.h} onChange={(v) => set({ h: v }, "h")} />
        <NumField label="회전(도)" value={it.rot} min={-360} max={360} onChange={(v) => set({ rot: v }, "rot")} />
        {it.type !== "line" && <NumField label="글자 크기" value={it.fontSize} min={6} max={200} onChange={(v) => set({ fontSize: v }, "fs")} />}
      </div>

      {kinds && (
        <Field label="연결 태그">
          <TagPicker tags={project.tags} kinds={kinds} value={it.tag} onChange={(id) => set({ tag: id }, "tag")} />
        </Field>
      )}

      {(it.type === "text" || it.type === "button" || it.type === "link" || it.type === "lamp" || it.type === "breaker" || it.type === "bar" || it.type === "symbol") && (
        <Field label={it.type === "text" ? "글씨" : it.type === "button" ? "버튼 글씨" : info?.inner ? "안쪽 글씨 (예: 51, OCGR, 52)" : "이름표"}>
          <input className="input" value={it.text} onChange={(e) => set({ text: e.target.value }, "text")} />
        </Field>
      )}

      {it.type === "button" && (
        <Field label="누르면">
          <select className="input" value={it.action} onChange={(e) => set({ action: e.target.value as ButtonAction }, "act")}>
            <option value="toggle">DO 반전 (켜짐↔꺼짐)</option>
            <option value="on">DO 켜기 (1)</option>
            <option value="off">DO 끄기 (0)</option>
            <option value="input">AO 값 입력</option>
          </select>
          {tag && !tag.write && <p className="warn small">⚠ 이 태그에 쓰기 주소가 없어 실행 화면에서 누를 수 없습니다.</p>}
        </Field>
      )}

      {it.type === "link" && (
        <Field label="이동할 화면">
          <select className="input" value={it.target ?? ""} onChange={(e) => set({ target: e.target.value || null }, "target")}>
            <option value="">(고르세요)</option>
            {project.pages.filter((p) => p.id !== page.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
      )}

      {it.type === "bar" && (
        <div className="row2">
          <NumField label="최소" value={it.min} onChange={(v) => set({ min: v }, "min")} />
          <NumField label="최대" value={it.max} onChange={(v) => set({ max: v }, "max")} />
        </div>
      )}

      {(it.type === "lamp" || it.type === "breaker") && (
        <>
          <ColorField label={it.type === "breaker" ? "투입 색" : "ON 색"} value={it.onColor} onChange={(v) => set({ onColor: v }, "on")} placeholder={it.type === "breaker" ? "기본 빨강" : "기본"} />
          <ColorField label={it.type === "breaker" ? "개방 색" : "OFF 색"} value={it.offColor} onChange={(v) => set({ offColor: v }, "off")} placeholder={it.type === "breaker" ? "기본 초록" : "기본 회색"} />
        </>
      )}

      {(it.type === "rect" || it.type === "ellipse" || it.type === "value" || it.type === "button" || it.type === "link") && (
        <ColorField label="채움색" value={it.fill} onChange={(v) => set({ fill: v }, "fill")} placeholder="없음/기본" />
      )}
      {(it.type === "rect" || it.type === "ellipse" || it.type === "line") && (
        <>
          <ColorField label="선 색" value={it.stroke} onChange={(v) => set({ stroke: v }, "stroke")} placeholder="없음/기본" />
          <NumField label="선 두께" value={it.sw} min={0} max={50} onChange={(v) => set({ sw: v }, "sw")} />
        </>
      )}
      {(it.type === "text" || it.type === "value" || it.type === "button" || it.type === "link") && (
        <ColorField label="글자 색" value={it.color} onChange={(v) => set({ color: v }, "color")} placeholder="테마 기본" />
      )}
      <label className="check">
        <input type="checkbox" checked={it.locked} onChange={(e) => set({ locked: e.target.checked }, "lock")} />
        잠금 (움직이지 않음)
      </label>
    </div>
  );
}
