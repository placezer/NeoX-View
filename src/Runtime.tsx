// NeoX View runtime: shows the drawn screens with live values, alarms and confirmed writes.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Item, Project, Tag } from "./types.ts";
import { alarmOf, formatValue } from "./logic.ts";
import { renderItem, type RenderCtx } from "./render.tsx";
import { infoOf } from "./symbols.tsx";
import { connectHub, disconnect, getLink, liveOf, startSim, useLiveVersion, writeTag } from "./hub.ts";
import type { DialogSpec } from "./ui.tsx";

interface LogLine { at: string; text: string; ok: boolean }

export function Runtime({ project, openDialog }: { project: Project; openDialog: (d: DialogSpec) => void }) {
  useLiveVersion();
  const link = getLink();
  const [pageId, setPageId] = useState(project.start);
  const page = project.pages.find((p) => p.id === pageId) ?? project.pages[0];
  const [panel, setPanel] = useState<"alarm" | "tags" | null>("alarm");
  const [log, setLog] = useState<LogLine[]>([]);
  const tags = useMemo(() => new Map(project.tags.map((t) => [t.id, t])), [project.tags]);
  const pageName = useCallback((id: string | null) => project.pages.find((p) => p.id === id)?.name ?? "(화면 없음)", [project.pages]);

  // Keyboard: Alt+← / Alt+→ or PageUp/PageDown move between screens.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector(".modal-back")) return;
      const i = project.pages.findIndex((p) => p.id === page.id);
      if (e.key === "PageDown" || (e.altKey && e.key === "ArrowRight")) setPageId(project.pages[(i + 1) % project.pages.length].id);
      if (e.key === "PageUp" || (e.altKey && e.key === "ArrowLeft")) setPageId(project.pages[(i - 1 + project.pages.length) % project.pages.length].id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [project.pages, page.id]);

  const addLog = (text: string, ok: boolean) => {
    setLog((l) => [{ at: new Date().toLocaleTimeString("ko-KR"), text, ok }, ...l].slice(0, 50));
    // A failed write must be seen: the record is in the alarm panel, so open it.
    if (!ok) setPanel("alarm");
  };

  const doWrite = async (tag: Tag, value: number, what: string) => {
    try {
      const r = await writeTag(tag, value);
      addLog(`${tag.name} ${what}: ${r}`, true);
    } catch (e) {
      addLog(`${tag.name} ${what} 실패: ${(e as Error).message ?? e}`, false);
      throw e;
    }
  };

  const onAction = (it: Item) => {
    if (it.type === "link") {
      if (it.target) setPageId(it.target);
      return;
    }
    const tag = it.tag ? tags.get(it.tag) : undefined;
    if (!tag) { addLog(`“${it.text}” 버튼에 태그가 연결되어 있지 않음`, false); return; }
    if (!tag.write) { addLog(`${tag.name}: 쓰기가 허용되지 않은 태그`, false); return; }
    const lv = liveOf(tag);
    if (tag.kind === "AO" || it.action === "input") {
      openDialog({
        title: `${tag.name} 값 쓰기`,
        body: <p>{tag.desc || tag.name} · 현재 {formatValue(tag, lv.value)} {tag.unit}<br /><span className="sub small">장치 주소 {tag.write.address} 에 씁니다.</span></p>,
        input: { value: typeof lv.value === "number" ? String(lv.value) : "", label: `새 값${tag.unit ? ` (${tag.unit})` : ""}` },
        ok: "쓰기",
        onOk: async (s) => {
          const v = Number(s);
          if (s.trim() === "" || !Number.isFinite(v)) throw new Error("숫자를 넣으세요");
          await doWrite(tag, v, `← ${v}${tag.unit}`);
        },
      });
      return;
    }
    const cur = lv.value === 1 ? 1 : 0;
    const target = it.action === "on" ? 1 : it.action === "off" ? 0 : cur ? 0 : 1;
    const isBreaker = it.type === "breaker" || (it.type === "symbol" && infoOf(it.sym, project.symbols).state === "sw");
    const word = isBreaker ? (target ? "투입" : "개방") : target ? tag.onText || "ON" : tag.offText || "OFF";
    const run = () => doWrite(tag, target, word).catch(() => {});
    // A toggle from an unknown state (no good value) is a guess: always ask first.
    if (tag.write.confirm || isBreaker || (it.action === "toggle" && lv.quality !== "good")) {
      openDialog({
        title: `${word} 확인`,
        body: (
          <p>
            <b>{tag.desc || tag.name}</b>을(를) <b>{word}</b>합니다.<br />
            <span className="sub small">현재 상태: {lv.quality === "good" ? (cur ? tag.onText : tag.offText) : "확인 안 됨"} · 장치 주소 {tag.write.address}</span>
          </p>
        ),
        ok: `${word} 실행`,
        danger: true,
        onOk: () => doWrite(tag, target, word),
      });
    } else run();
  };

  const ctx: RenderCtx = { tags, pageName, live: liveOf, onAction, syms: project.symbols };

  const alarms = project.tags
    .map((t) => ({ t, lv: liveOf(t) }))
    .map((x) => ({ ...x, al: alarmOf(x.t, x.lv.value) }))
    .filter((x) => x.al);
  const badQ = project.tags.filter((t) => { const q = liveOf(t).quality; return q !== "good"; }).length;
  const linkBadge = {
    idle: ["b-off", "○ 연결 안 함"],
    connecting: ["b-stale", "◌ 연결 중"],
    online: ["b-good", "● NetHub 연결됨"],
    offline: ["b-bad", "✕ NetHub 끊김"],
    sim: ["b-dev", "◆ 시뮬레이션"],
  }[link.state];

  return (
    <div className="runtime">
      <div className="rt-bar">
        <div className="rt-pages" role="tablist" aria-label="화면">
          {project.pages.map((p) => (
            <button key={p.id} role="tab" aria-selected={p.id === page.id} className={`tab ${p.id === page.id ? "on" : ""}`} onClick={() => setPageId(p.id)}>{p.name}</button>
          ))}
        </div>
        <span className="grow" />
        <span className={`badge ${linkBadge[0]}`} title={link.message}>{linkBadge[1]}</span>
        {link.state === "idle" || link.state === "offline" ? (
          <>
            <button className="btn sm primary" onClick={() => connectHub(project)} title={`${project.server.host}:${project.server.port}`}>NetHub 연결</button>
            <button className="btn sm" onClick={() => startSim(project)}>시뮬레이션</button>
          </>
        ) : (
          <button className="btn sm" onClick={() => disconnect()}>끊기</button>
        )}
        <button className={`btn sm ${panel === "alarm" ? "on" : ""} ${alarms.length ? "alarm-btn" : ""}`} onClick={() => setPanel(panel === "alarm" ? null : "alarm")}>
          {alarms.length ? `▲ 경보 ${alarms.length}` : "경보 0"}
        </button>
        <button className={`btn sm ${panel === "tags" ? "on" : ""}`} onClick={() => setPanel(panel === "tags" ? null : "tags")}>태그 값</button>
      </div>
      {link.state === "offline" && <div className="rt-msg err">⚠ {link.message} · 화면 값은 마지막으로 받은 값입니다. 2초마다 다시 연결합니다.</div>}
      {link.warnings.length > 0 && <div className="rt-msg warn">⚠ {link.warnings[link.warnings.length - 1]}</div>}

      <div className={`rt-body ${panel ? "with-panel" : ""}`}>
        <div className="rt-stage">
          <svg viewBox={`0 0 ${page.width} ${page.height}`} preserveAspectRatio="xMidYMid meet" width="100%" height="100%" role="group" aria-label={page.name}>
            <rect x={0} y={0} width={page.width} height={page.height} className="page-bg" style={page.bg ? { fill: page.bg } : undefined} />
            {page.items.map((it) => renderItem(it, ctx))}
          </svg>
        </div>
        {panel === "alarm" && (
          <aside className="rt-panel" aria-label="경보">
            <h3>현재 경보 {alarms.length}</h3>
            {alarms.length === 0 && <p className="sub">경보 없음</p>}
            <ul className="alarmlist">
              {alarms.map(({ t, lv, al }) => (
                <li key={t.id} className="alarm-row">
                  <span className="badge b-bad">{al === "hi" ? "▲ 상한" : al === "lo" ? "▼ 하한" : "! 경보"}</span>
                  <span className="name">{t.desc || t.name}</span>
                  <span className="num">{formatValue(t, lv.value)} {t.unit}</span>
                  {al === "hi" && <span className="sub small">상한 {t.hi}</span>}
                  {al === "lo" && <span className="sub small">하한 {t.lo}</span>}
                </li>
              ))}
            </ul>
            <h3>통신 상태</h3>
            <p className="small">{badQ === 0 ? <span className="badge b-good">✓ 모든 태그 정상</span> : <span className="badge b-stale">⚠ 값이 정상이 아닌 태그 {badQ}개</span>}</p>
            <h3>쓰기 기록</h3>
            {log.length === 0 && <p className="sub small">아직 없음</p>}
            <ul className="loglist">
              {log.map((l, i) => <li key={i} className={l.ok ? "" : "err"}><span className="mono sub">{l.at}</span> {l.ok ? "✓" : "✕"} {l.text}</li>)}
            </ul>
          </aside>
        )}
        {panel === "tags" && (
          <aside className="rt-panel" aria-label="태그 값">
            <h3>태그 값 {project.tags.length}</h3>
            <table className="grid compact">
              <thead><tr><th>이름</th><th>값</th><th>상태</th></tr></thead>
              <tbody>
                {project.tags.map((t) => {
                  const lv = liveOf(t);
                  return (
                    <tr key={t.id} title={t.desc}>
                      <td>{t.name}</td>
                      <td className="num">{formatValue(t, lv.value)} {lv.value !== null ? t.unit : ""}</td>
                      <td><QBadge q={lv.quality} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </aside>
        )}
      </div>
    </div>
  );
}

function QBadge({ q }: { q: string }) {
  const m: Record<string, [string, string]> = {
    good: ["b-good", "✓ 정상"], bad: ["b-bad", "✕ 실패"], stale: ["b-stale", "⌛ 끊김"], deviceerror: ["b-dev", "⛔ 거부"],
    offline: ["b-off", "○ 연결 없음"], nodata: ["b-off", "… 없음"], init: ["b-off", "… 읽는 중"], null: ["b-off", "- 주소 없음"],
  };
  const [c, t] = m[q] ?? ["b-off", q];
  return <span className={`badge ${c}`}>{t}</span>;
}
