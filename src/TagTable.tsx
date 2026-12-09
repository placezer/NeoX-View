// NeoX Edit: tag registration. Tags are places in NetHub memory plus processing.
import { useMemo, useState } from "react";
import type { MemKind, Scale, Tag, TagKind, WriteKind } from "./types.ts";
import { MEM_KINDS, TAG_KINDS } from "./types.ts";
import { checkFormula, formatValue, newTag, tagsFromCsv, tagsToCsv, toEng, uid, validateTags } from "./logic.ts";
import { edit, useStore } from "./store.ts";
import { liveOf, useLiveVersion } from "./hub.ts";
import { Field, NumField, type DialogSpec } from "./ui.tsx";
import { readBytesFile, writeTextFile } from "./files.ts";
import { decodeText, tagsFromAnyView } from "./anyview.ts";

const KIND_TEXT: Record<TagKind, string> = { AI: "수치 입력", AO: "수치 출력", DI: "접점 입력", DO: "접점 출력" };

function setTags(fn: (t: Tag[]) => Tag[], key = "") {
  edit((p) => ({ ...p, tags: fn(p.tags) }), key);
}
function setTag(id: string, patch: Partial<Tag>, key: string) {
  setTags((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)), `tag${id}${key}`);
}

export function TagTable({ openDialog }: { openDialog: (d: DialogSpec) => void }) {
  const { project } = useStore();
  useLiveVersion();
  const [q, setQ] = useState("");
  const [kindF, setKindF] = useState<TagKind | "">("");
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [cur, setCur] = useState<string | null>(null);
  const [bulk, setBulk] = useState(false);
  const problems = useMemo(() => validateTags(project.tags), [project.tags]);
  const used = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of project.pages) for (const i of p.items) if (i.tag) m.set(i.tag, (m.get(i.tag) ?? 0) + 1);
    return m;
  }, [project.pages]);

  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return project.tags.filter((t) => (!kindF || t.kind === kindF) && (!ql || t.name.toLowerCase().includes(ql) || t.desc.toLowerCase().includes(ql) || t.unit.toLowerCase().includes(ql)));
  }, [project.tags, q, kindF]);
  const curTag = project.tags.find((t) => t.id === cur) ?? null;

  const add = () => {
    const last = project.tags[project.tags.length - 1];
    const t = newTag(project.tags.length, last ? { kind: last.kind, port: last.port, mem: last.mem, index: last.index + 1, unit: last.unit, decimals: last.decimals, scale: { ...last.scale } } : {});
    setTags((ts) => [...ts, t]);
    setCur(t.id);
  };
  const remove = () => {
    const ids = checked.size ? checked : cur ? new Set([cur]) : new Set<string>();
    if (!ids.size) return;
    const inUse = [...ids].reduce((s, id) => s + (used.get(id) ?? 0), 0);
    openDialog({
      title: "태그 지우기",
      body: <p>태그 {ids.size}개를 지웁니다.{inUse ? ` 화면에서 ${inUse}곳이 이 태그를 쓰고 있어 연결이 끊깁니다.` : ""} 되돌리기(Ctrl+Z)로 되살릴 수 있습니다.</p>,
      ok: "지우기",
      danger: true,
      onOk: () => {
        edit((p) => ({
          ...p,
          tags: p.tags.filter((t) => !ids.has(t.id)),
          pages: p.pages.map((pg) => ({ ...pg, items: pg.items.map((i) => (i.tag && ids.has(i.tag) ? { ...i, tag: null } : i)) })),
        }));
        setChecked(new Set());
        setCur(null);
      },
    });
  };
  const dup = () => {
    const src = project.tags.filter((t) => checked.has(t.id) || (!checked.size && t.id === cur));
    const copies = src.map((t) => ({ ...t, id: uid("t"), name: `${t.name}_복사`, scale: { ...t.scale }, write: t.write ? { ...t.write } : null }));
    setTags((ts) => [...ts, ...copies]);
  };
  /** File work that fails (locked file, no permission) tells the person instead of doing nothing. */
  const guard = (what: string, fn: () => Promise<void>) => () => {
    fn().catch((e) => openDialog({ title: `${what} 실패`, body: <p className="mono small">{String((e as Error)?.message ?? e)}</p>, ok: "확인", onOk: () => {} }));
  };
  const exportCsv = guard("CSV 내보내기", async () => {
    const path = await writeTextFile(tagsToCsv(project.tags), `${project.name}-태그.csv`, [{ name: "CSV (엑셀)", extensions: ["csv"] }]);
    if (path) openDialog({ title: "내보냈습니다", body: <p className="mono small">{path}</p>, ok: "확인", onOk: () => {} });
  });
  const importCsv = guard("CSV 가져오기", async () => {
    // Excel on Korean Windows saves CSV in CP949 unless "CSV UTF-8" is picked: read bytes and detect.
    const f = await readBytesFile([{ name: "CSV (엑셀)", extensions: ["csv"] }]);
    if (!f) return;
    const { tags, errors } = tagsFromCsv(decodeText(f.bytes));
    openDialog({
      title: "CSV 가져오기",
      body: (
        <div>
          <p>태그 {tags.length}개를 읽었습니다. 기존 태그 뒤에 덧붙입니다{errors.length ? ` (문제 있는 줄 ${errors.length}개는 건너뜀)` : ""}.</p>
          {errors.length > 0 && <ul className="errlist">{errors.slice(0, 20).map((e) => <li key={e}>{e}</li>)}</ul>}
        </div>
      ),
      ok: `${tags.length}개 추가`,
      onOk: () => setTags((ts) => [...ts, ...tags]),
    });
  });
  const importAnyView = guard("애니뷰 태그 가져오기", async () => {
    const f = await readBytesFile([{ name: "애니뷰 태그 (Parsing.Tag)", extensions: ["Tag", "tag", "csv", "txt"] }]);
    if (!f) return;
    const { tags, skipped, notes } = tagsFromAnyView(decodeText(f.bytes));
    const taken = new Set(project.tags.map((t) => t.name));
    const dup = tags.filter((t) => taken.has(t.name)).length;
    openDialog({
      title: "애니뷰 태그 가져오기",
      body: (
        <div>
          <p>
            태그 {tags.length}개를 읽었습니다 (AI {tags.filter((t) => t.kind === "AI").length} · AO {tags.filter((t) => t.kind === "AO").length} · DI {tags.filter((t) => t.kind === "DI").length} · DO {tags.filter((t) => t.kind === "DO").length}). 기존 태그 뒤에 덧붙입니다.
            {dup > 0 && ` 이름이 이미 있는 태그 ${dup}개는 겹치니 가져온 뒤 확인하세요.`}
          </p>
          <p className="sub small">애니뷰 번지는 NetHub의 같은 포트·같은 번지(word)로 옮깁니다. 출력(AO·DO)은 쓰기 확인이 켜진 상태로 들어옵니다.</p>
          {skipped.length > 0 && (<><h4>건너뛴 줄 {skipped.length}개</h4><ul className="errlist">{skipped.slice(0, 12).map((e) => <li key={e}>{e}</li>)}{skipped.length > 12 && <li>… 외 {skipped.length - 12}개</li>}</ul></>)}
          {notes.length > 0 && (<><h4>확인할 것 {notes.length}개</h4><ul className="errlist">{notes.slice(0, 12).map((e) => <li key={e}>{e}</li>)}{notes.length > 12 && <li>… 외 {notes.length - 12}개</li>}</ul></>)}
        </div>
      ),
      ok: `${tags.length}개 추가`,
      onOk: () => setTags((ts) => [...ts, ...tags]),
    });
  });
  const bulkSet = (patch: Partial<Tag>) => setTags((ts) => ts.map((t) => (checked.has(t.id) ? { ...t, ...patch } : t)));
  const allChecked = list.length > 0 && list.every((t) => checked.has(t.id));

  return (
    <div className="tags">
      <div className="tags-main">
        <div className="toolbar">
          <button className="btn primary sm" onClick={add} title="바로 아래 번지로 하나 추가">＋ 태그</button>
          <button className="btn sm" onClick={() => setBulk(true)}>연속 등록…</button>
          <button className="btn sm" onClick={dup} disabled={!checked.size && !cur}>복제</button>
          <button className="btn sm" onClick={remove} disabled={!checked.size && !cur}>지우기</button>
          <span className="tsep" />
          <button className="btn sm" onClick={importCsv}>CSV 가져오기</button>
          <button className="btn sm" onClick={exportCsv} disabled={!project.tags.length}>CSV 내보내기</button>
          <button className="btn sm" onClick={importAnyView} title="애니뷰 워크샵의 Parsing.Tag 파일에서 태그를 가져옵니다">애니뷰 태그…</button>
          <span className="grow" />
          <select className="input sm" value={kindF} onChange={(e) => setKindF(e.target.value as TagKind | "")} aria-label="종류로 거르기">
            <option value="">전체 종류</option>
            {TAG_KINDS.map((k) => <option key={k} value={k}>{k} {KIND_TEXT[k]}</option>)}
          </select>
          <input className="input sm" placeholder="이름·설명·단위 찾기" value={q} onChange={(e) => setQ(e.target.value)} aria-label="태그 찾기" />
        </div>

        {checked.size > 0 && (
          <div className="bulkbar">
            <b>{checked.size}개 일괄 변경:</b>
            <select className="input sm" defaultValue="" onChange={(e) => { if (e.target.value) bulkSet({ kind: e.target.value as TagKind }); e.target.value = ""; }}>
              <option value="">종류…</option>{TAG_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
            <select className="input sm" defaultValue="" onChange={(e) => { if (e.target.value !== "") bulkSet({ port: Number(e.target.value) }); e.target.value = ""; }}>
              <option value="">포트…</option>{Array.from({ length: 16 }, (_, i) => <option key={i} value={i}>{i}</option>)}
            </select>
            <select className="input sm" defaultValue="" onChange={(e) => { if (e.target.value) bulkSet({ mem: e.target.value as MemKind }); e.target.value = ""; }}>
              <option value="">메모리…</option>{MEM_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
            <input className="input sm" placeholder="단위 입력 후 Enter" onKeyDown={(e) => { if (e.key === "Enter") { bulkSet({ unit: (e.target as HTMLInputElement).value }); (e.target as HTMLInputElement).value = ""; } }} />
            <button className="btn sm" onClick={() => setChecked(new Set())}>선택 해제</button>
          </div>
        )}

        <div className="grid-wrap">
          <table className="grid">
            <thead>
              <tr>
                <th><input type="checkbox" checked={allChecked} onChange={() => setChecked(allChecked ? new Set() : new Set(list.map((t) => t.id)))} aria-label="모두 고르기" /></th>
                <th>검사</th><th>이름</th><th>설명</th><th>종류</th><th>포트</th><th>메모리</th><th>번지</th><th>비트</th>
                <th>가공</th><th>단위</th><th>소수</th><th>하한</th><th>상한</th><th>쓰기 주소</th><th>현재 값</th><th>화면</th>
              </tr>
            </thead>
            <tbody>
              {list.map((t) => {
                const pr = problems.get(t.id);
                const lv = liveOf(t);
                return (
                  <tr key={t.id} className={t.id === cur ? "cur" : ""} onClick={() => setCur(t.id)}>
                    <td><input type="checkbox" checked={checked.has(t.id)} onChange={() => { const n = new Set(checked); if (n.has(t.id)) n.delete(t.id); else n.add(t.id); setChecked(n); }} aria-label={`${t.name} 고르기`} /></td>
                    <td title={pr?.join("\n")}>{pr ? <span className="badge b-bad">⚠ {pr.length}</span> : <span className="badge b-good">✓</span>}</td>
                    <td><input className="cell" value={t.name} onChange={(e) => setTag(t.id, { name: e.target.value }, "name")} /></td>
                    <td><input className="cell wide" value={t.desc} onChange={(e) => setTag(t.id, { desc: e.target.value }, "desc")} /></td>
                    <td>
                      <select className="cell" value={t.kind} onChange={(e) => setTag(t.id, { kind: e.target.value as TagKind }, "kind")}>
                        {TAG_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
                      </select>
                    </td>
                    <td><input className="cell n" value={t.port} onChange={(e) => num(e.target.value, (v) => setTag(t.id, { port: v }, "port"))} /></td>
                    <td>
                      <select className="cell" value={t.mem} onChange={(e) => setTag(t.id, { mem: e.target.value as MemKind }, "mem")}>
                        {MEM_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
                      </select>
                    </td>
                    <td><input className="cell n" value={t.index} onChange={(e) => num(e.target.value, (v) => setTag(t.id, { index: v }, "idx"))} /></td>
                    <td><input className="cell n s" value={t.bit ?? ""} placeholder="-" onChange={(e) => { const b = bitOf(e.target.value); if (b !== undefined) setTag(t.id, { bit: b }, "bit"); }} disabled={t.kind === "AI" || t.kind === "AO"} /></td>
                    <td className="sub small">{t.scale.mode === "raw" ? "원값" : t.scale.mode === "linear" ? `${t.scale.x1}~${t.scale.x2}→${t.scale.y1}~${t.scale.y2}` : t.scale.expr}</td>
                    <td><input className="cell s" value={t.unit} onChange={(e) => setTag(t.id, { unit: e.target.value }, "unit")} /></td>
                    <td><input className="cell n s" value={t.decimals} onChange={(e) => num(e.target.value, (v) => setTag(t.id, { decimals: Math.max(0, Math.min(10, v)) }, "dec"))} /></td>
                    <td><input className="cell n" value={t.lo ?? ""} placeholder="-" onChange={(e) => setTag(t.id, { lo: optNum(e.target.value) }, "lo")} /></td>
                    <td><input className="cell n" value={t.hi ?? ""} placeholder="-" onChange={(e) => setTag(t.id, { hi: optNum(e.target.value) }, "hi")} /></td>
                    <td className="mono small">{t.write?.address ?? ""}</td>
                    <td className={`num ${lv.quality !== "good" ? "sub" : ""}`}>{lv.value === null ? "" : formatValue(t, lv.value)} {lv.value !== null && t.unit}</td>
                    <td className="sub small">{used.get(t.id) ?? ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {project.tags.length === 0 && (
            <div className="empty">
              <p>아직 태그가 없습니다.</p>
              <p className="sub">태그는 NetHub 통신 메모리의 한 자리(포트·메모리 종류·번지)에 이름과 가공식을 붙인 것입니다. “＋ 태그”나 “연속 등록…”으로 시작하거나 CSV(엑셀)로 가져오세요.</p>
            </div>
          )}
        </div>
        <div className="statusline sub small">태그 {project.tags.length}개 · 보이는 것 {list.length}개 · 검사 문제 {problems.size}개</div>
      </div>

      <aside className="inspector">{curTag ? <TagDetail tag={curTag} /> : <p className="sub pad">표에서 태그를 고르면 가공식·쓰기 설정을 여기서 고칩니다.</p>}</aside>
      {bulk && <BulkAdd close={() => setBulk(false)} next={project.tags.length} />}
    </div>
  );
}

function num(s: string, f: (v: number) => void) {
  const v = Number(s);
  if (s.trim() !== "" && Number.isFinite(v)) f(v);
}
/** Bit field: "" = no bit (null), 0~31 = that bit, anything else is not taken (undefined). */
function bitOf(s: string): number | null | undefined {
  if (s.trim() === "") return null;
  const v = Number(s);
  return Number.isInteger(v) && v >= 0 && v <= 31 ? v : undefined;
}
function optNum(s: string): number | null {
  const v = Number(s);
  return s.trim() === "" || !Number.isFinite(v) ? null : v;
}

function TagDetail({ tag }: { tag: Tag }) {
  const [test, setTest] = useState("1000");
  const set = (p: Partial<Tag>, k: string) => setTag(tag.id, p, k);
  const setScale = (p: Partial<Scale>, k: string) => set({ scale: { ...tag.scale, ...p } }, `sc${k}`);
  const isOut = tag.kind === "AO" || tag.kind === "DO";
  const exprErr = tag.scale.mode === "expr" ? checkFormula(tag.scale.expr) : null;
  const invErr = tag.scale.mode === "expr" && tag.kind === "AO" ? checkFormula(tag.scale.inverse) : null;
  const sample = toEng(Number(test), tag.scale);
  const lv = liveOf(tag);
  return (
    <div className="insp">
      <h3>{tag.name}</h3>
      <p className="sub small">{KIND_TEXT[tag.kind]} · 포트 {tag.port} · {tag.mem} {tag.index}{tag.bit !== null ? ` 비트 ${tag.bit}` : ""}</p>
      {lv.value !== null && <p>현재 값 <b className="num">{formatValue(tag, lv.value)} {tag.unit}</b> <span className="sub small">(원값 {String(lv.raw)}, {lv.quality})</span></p>}

      {(tag.kind === "AI" || tag.kind === "AO") && (
        <>
          <Field label="데이터 가공">
            <select className="input" value={tag.scale.mode} onChange={(e) => setScale({ mode: e.target.value as Scale["mode"] }, "mode")}>
              <option value="raw">원값 그대로</option>
              <option value="linear">비례식 (원시 x1~x2 → 공학 y1~y2)</option>
              <option value="expr">계산식 (x = 읽은 값)</option>
            </select>
          </Field>
          {tag.scale.mode === "linear" && (
            <div className="row2">
              <NumField label="원시 x1" value={tag.scale.x1} onChange={(v) => setScale({ x1: v }, "x1")} />
              <NumField label="원시 x2" value={tag.scale.x2} onChange={(v) => setScale({ x2: v }, "x2")} />
              <NumField label="공학 y1" value={tag.scale.y1} onChange={(v) => setScale({ y1: v }, "y1")} />
              <NumField label="공학 y2" value={tag.scale.y2} onChange={(v) => setScale({ y2: v }, "y2")} />
            </div>
          )}
          {tag.scale.mode === "expr" && (
            <>
              <Field label="계산식 (예: (x - 100) * 0.1)">
                <input className={`input mono ${exprErr ? "bad" : ""}`} value={tag.scale.expr} onChange={(e) => setScale({ expr: e.target.value }, "expr")} />
              </Field>
              {exprErr && <p className="err small">⚠ {exprErr}</p>}
              {tag.kind === "AO" && (
                <>
                  <Field label="역산식 (쓰기용, x = 공학값)">
                    <input className={`input mono ${invErr ? "bad" : ""}`} value={tag.scale.inverse} onChange={(e) => setScale({ inverse: e.target.value }, "inv")} />
                  </Field>
                  {invErr && <p className="err small">⚠ {invErr}</p>}
                </>
              )}
            </>
          )}
          {tag.scale.mode !== "raw" && (
            <div className="tryrow">
              <Field label="시험: 원값"><input className="input num" value={test} onChange={(e) => setTest(e.target.value)} /></Field>
              <span>→ <b className="num">{Number.isFinite(sample) ? formatValue(tag, sample) : "계산 불가"}</b> {tag.unit}</span>
            </div>
          )}
          <p className="sub small">AO는 쓸 때 비례식을 자동으로 거꾸로 계산합니다. 계산식은 역산식을 따로 넣습니다.</p>
        </>
      )}

      {(tag.kind === "DI" || tag.kind === "DO") && (
        <>
          <div className="row2">
            <Field label="ON 글"><input className="input" value={tag.onText} onChange={(e) => set({ onText: e.target.value }, "on")} /></Field>
            <Field label="OFF 글"><input className="input" value={tag.offText} onChange={(e) => set({ offText: e.target.value }, "off")} /></Field>
          </div>
          <label className="check"><input type="checkbox" checked={tag.invert} onChange={(e) => set({ invert: e.target.checked }, "inv")} /> 반전 (접점이 1이면 OFF로 봄, b접점{tag.kind === "DO" ? ". 쓸 때도 뒤집어 씀" : ""})</label>
          {tag.kind === "DI" && (
            <label className="check"><input type="checkbox" checked={tag.alarmOn} onChange={(e) => set({ alarmOn: e.target.checked }, "al")} /> ON이면 경보 (예: 트립, 고장)</label>
          )}
          <p className="sub small">비트를 비우면 값 전체가 0이 아니면 ON. 비트(0~31)를 넣으면 그 비트만 봅니다 (1워드 = 접점 16개).</p>
        </>
      )}

      <h4>출력 (장치 쓰기)</h4>
      {!isOut && <p className="sub small">입력 태그는 쓰지 않습니다. 쓰려면 종류를 AO/DO로 바꾸세요.</p>}
      {isOut && (
        <>
          <label className="check">
            <input type="checkbox" checked={!!tag.write} onChange={(e) => set({ write: e.target.checked ? { address: "", station: null, kind: tag.kind === "DO" ? "bit" : "word", confirm: true } : null }, "w")} />
            실행 화면에서 쓰기 허용
          </label>
          {tag.write && (
            <>
              <Field label="장치 주소 (포트 드라이버 표기, 예: 40101, 00001, D100)">
                <input className="input mono" value={tag.write.address} onChange={(e) => set({ write: { ...tag.write!, address: e.target.value } }, "wa")} />
              </Field>
              <div className="row2">
                <Field label="국번 (비우면 포트 기본)">
                  <input className="input num" value={tag.write.station ?? ""} onChange={(e) => set({ write: { ...tag.write!, station: optNum(e.target.value) } }, "ws")} />
                </Field>
                <Field label="쓰기 형식">
                  <select className="input" value={tag.write.kind} onChange={(e) => set({ write: { ...tag.write!, kind: e.target.value as WriteKind } }, "wk")}>
                    {(["bit", "word", "dword", "float", "double", "int64"] as WriteKind[]).map((k) => <option key={k} value={k}>{k}</option>)}
                  </select>
                </Field>
              </div>
              <label className="check"><input type="checkbox" checked={tag.write.confirm} onChange={(e) => set({ write: { ...tag.write!, confirm: e.target.checked } }, "wc")} /> 누를 때 한 번 더 확인 (차단기 투입·개방 등 중요 출력)</label>
              <p className="sub small">NetHub 메모리 서버의 “쓰기 허용(allow_write)”이 켜져 있어야 장치에 써집니다.</p>
            </>
          )}
        </>
      )}
    </div>
  );
}

function BulkAdd({ close, next }: { close: () => void; next: number }) {
  const [prefix, setPrefix] = useState("AI_");
  const [count, setCount] = useState(10);
  const [kind, setKind] = useState<TagKind>("AI");
  const [port, setPort] = useState(0);
  const [mem, setMem] = useState<MemKind>("word");
  const [start, setStart] = useState(0);
  const [step, setStep] = useState(1);
  const [bitMode, setBitMode] = useState(false);
  const [unit, setUnit] = useState("");
  const rows = Array.from({ length: Math.max(0, Math.min(2000, count)) }, (_, i) => ({
    name: `${prefix}${String(next + i).padStart(4, "0")}`,
    index: bitMode ? start + Math.floor(i / 16) : start + i * step,
    bit: bitMode ? i % 16 : null,
  }));
  const ok = () => {
    const tags = rows.map((r) => newTag(0, { name: r.name, kind, port, mem, index: r.index, bit: r.bit, unit }));
    setTags((ts) => [...ts, ...tags]);
    close();
  };
  return (
    <div className="modal-back" onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
      <div className="modal wide" role="dialog" aria-modal="true" aria-label="연속 등록">
        <h3>연속 등록</h3>
        <p className="sub small">같은 계측기의 연속된 번지를 한 번에 등록합니다. 등록한 뒤 표에서 이름·설명을 고치세요.</p>
        <div className="row3">
          <Field label="이름 앞글자"><input className="input" value={prefix} onChange={(e) => setPrefix(e.target.value)} autoFocus /></Field>
          <NumField label="개수 (최대 2000)" value={count} min={1} max={2000} onChange={setCount} />
          <Field label="종류">
            <select className="input" value={kind} onChange={(e) => { const k = e.target.value as TagKind; setKind(k); setPrefix(`${k}_`); if (k === "DI" || k === "DO") setBitMode(true); else setBitMode(false); }}>
              {TAG_KINDS.map((k) => <option key={k} value={k}>{k} {KIND_TEXT[k]}</option>)}
            </select>
          </Field>
          <NumField label="포트" value={port} min={0} max={255} onChange={setPort} />
          <Field label="메모리">
            <select className="input" value={mem} onChange={(e) => setMem(e.target.value as MemKind)}>{MEM_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}</select>
          </Field>
          <NumField label="시작 번지" value={start} min={0} onChange={setStart} />
          {!bitMode && <NumField label="번지 간격" value={step} min={1} max={100} onChange={setStep} />}
          <Field label="단위"><input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} /></Field>
        </div>
        {(kind === "DI" || kind === "DO") && (
          <label className="check"><input type="checkbox" checked={bitMode} onChange={(e) => setBitMode(e.target.checked)} /> 한 워드의 비트 0~15를 접점 16개로 나눔</label>
        )}
        <div className="preview small mono">
          {rows.slice(0, 4).map((r) => <div key={r.name}>{r.name} → 포트 {port} {mem} {r.index}{r.bit !== null ? `.${r.bit}` : ""}</div>)}
          {rows.length > 4 && <div>… 마지막 {rows[rows.length - 1].name} → {mem} {rows[rows.length - 1].index}{rows[rows.length - 1].bit !== null ? `.${rows[rows.length - 1].bit}` : ""}</div>}
        </div>
        <div className="modal-btns">
          <button className="btn" onClick={close}>취소</button>
          <button className="btn primary" onClick={ok} disabled={rows.length === 0}>{rows.length}개 등록</button>
        </div>
      </div>
    </div>
  );
}
