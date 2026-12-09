// Import of AnyView `Parsing.Tag` (one comma line per tag, saved in CP949).
// The column meanings below were read from AnyView's sample files and manual;
// AnyView source is only a reference here, nothing of it is copied.
//
//  0 사용(1/0)  1 종류(AI AO DI DO DG)  2 태그명  3 설명  5 포트  6 국번(AO/DO)
//  7 번지(AI/DI: PC 메모리, AO/DO: 기기 주소)  8 AI 단위 / DI 비트
//  9 AI 표시형식(#0.00) / DI 반전 / DO 기능코드
// 11 자료변환(0 그대로 1 Word 2 HiByte 3 LoByte 4 Int 5 Long 6 Float 7 Dword)
// 13 가공(0 측정치 1 비례식 2 계산식)  15,16 → 17,18 비례식 두 점  19,20 계산식 곱
// 23 경보 방식(1 상한 2 하한 3 둘 다; DI는 0이 아니면 ON 경보)  24 상한  25 하한
import type { MemKind, Tag } from "./types.ts";
import { newScale, newTag, parseCsv } from "./logic.ts";

export interface AnyViewImport {
  tags: Tag[];
  /** lines not imported, with the reason */
  skipped: string[];
  /** imported, but worth a look (guessed or unsupported settings) */
  notes: string[];
}

const CONV_MEM: Record<string, MemKind> = { "5": "dword", "6": "float", "7": "dword" };
const CONV_EXPR: Record<string, string> = { "2": "hib(x)", "3": "lob(x)", "4": "s16(x)", "5": "s32(x)" };

function num(v: string | undefined, d: number): number {
  if (v === undefined || v.trim() === "") return d;
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}

/** Decimal places from a Delphi format string like `#0.00`. */
function decimalsOf(fmt: string): number {
  const m = /\.([0#]+)/.exec(fmt);
  return m ? Math.min(m[1].length, 6) : 0;
}

export function tagsFromAnyView(text: string): AnyViewImport {
  const tags: Tag[] = [];
  const skipped: string[] = [];
  const notes: string[] = [];
  const rows = parseCsv(text);
  rows.forEach((r, k) => {
    const line = k + 1;
    const kind = (r[1] ?? "").trim().toUpperCase();
    const name = (r[2] ?? "").trim() || `${kind}_${line}`;
    if (kind === "DG") { skipped.push(`${line}줄 ${name}: DO 묶음(DG)은 아직 없음`); return; }
    if (!["AI", "AO", "DI", "DO"].includes(kind)) { skipped.push(`${line}줄: 종류 '${kind}'를 모름`); return; }
    if ((r[0] ?? "").trim() === "0") { skipped.push(`${line}줄 ${name}: 사용 안 함으로 되어 있음`); return; }

    const port = num(r[5], 0);
    const addr = num(r[7], 0);
    const t = newTag(tags.length, { name, desc: (r[3] ?? "").trim(), kind: kind as Tag["kind"], port, index: addr });

    if (kind === "AI" || kind === "AO") {
      const conv = (r[11] ?? "").trim();
      t.mem = CONV_MEM[conv] ?? "word";
      if (kind === "AI") {
        t.unit = (r[8] ?? "").trim();
        t.decimals = decimalsOf(r[9] ?? "#0.00");
      }
      const base = CONV_EXPR[conv] ?? "x";
      const mode = (r[13] ?? "").trim();
      if (mode === "1") {
        const [x1, x2, y1, y2] = [num(r[15], 0), num(r[16], 0), num(r[17], 0), num(r[18], 0)];
        if (x1 === x2) notes.push(`${name}: 비례식 입력 범위가 같아(${x1}) 측정치로 둠`);
        else if (base === "x") t.scale = { ...newScale(), mode: "linear", x1, x2, y1, y2 };
        else {
          const a = (y2 - y1) / (x2 - x1);
          t.scale = { ...newScale(), mode: "expr", expr: `(${base} - ${x1}) * ${+a.toPrecision(10)} + ${y1}`, inverse: "" };
        }
      } else if (mode === "2") {
        const f = num(r[19], 1) * num(r[20], 1);
        t.scale = { ...newScale(), mode: "expr", expr: f === 1 ? base : `${base} * ${+f.toPrecision(10)}`, inverse: "" };
        notes.push(`${name}: 계산식은 '값 × 계수'로 옮겼으니 확인 필요`);
      } else if (base !== "x") {
        t.scale = { ...newScale(), mode: "expr", expr: base, inverse: "" };
      }
      if (kind === "AO" && t.scale.mode === "expr") t.scale.inverse = "x";
      if (kind === "AI") {
        const am = num(r[23], 0);
        if (am & 1) t.hi = num(r[24], 0);
        if (am & 2) t.lo = num(r[25], 0);
      }
    } else if (kind === "DI") {
      const bit = num(r[8], -1);
      t.bit = bit >= 0 && bit <= 31 ? bit : null;
      t.invert = (r[9] ?? "").trim() === "1";
      t.alarmOn = num(r[23], 0) !== 0;
    }

    if (kind === "AO" || kind === "DO") {
      const st = (r[6] ?? "").trim();
      t.write = { address: String(addr), station: st === "" ? null : num(st, 0), kind: kind === "DO" ? "bit" : "word", confirm: true };
      t.bit = null;
      notes.push(`${name}: 쓰기 주소 ${addr}는 기기 주소이므로 읽을 메모리 번지와 쓰기 설정을 확인하세요`);
    }
    tags.push(t);
  });
  return { tags, skipped, notes };
}

/** Text from file bytes: UTF-8 when valid, otherwise Korean Windows (CP949). */
export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("euc-kr").decode(bytes);
  }
}
