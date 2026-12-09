// Run: npm test   (node --experimental-strip-types)
import assert from "node:assert/strict";
import {
  align, alarmOf, checkFormula, compile, formatValue, newItem, newProject, newTag,
  parseProject, rangesFor, tagValue, tagsFromCsv, tagsToCsv, toEng, toRaw, validateTags,
} from "./logic.ts";

let n = 0;
function test(name: string, f: () => void) {
  f();
  n++;
  console.log("ok", name);
}

test("formula", () => {
  assert.equal(compile("(x - 100) * 0.1")(1100), 100);
  assert.equal(compile("-x^2")(3), -9);
  assert.equal(compile("2^3^2")(0), 512);
  assert.equal(compile("max(x, 10) + abs(-2)")(3), 12);
  assert.equal(compile("x × 2 ÷ 4")(8), 4);
  assert.ok(checkFormula("x +") !== null);
  assert.ok(checkFormula("alert(1)") !== null);
  assert.ok(checkFormula("(x") !== null);
  assert.equal(checkFormula("1e3 * x"), null);
});

test("scaling and inverse", () => {
  const s = { mode: "linear" as const, x1: 0, x2: 4000, y1: 0, y2: 500, expr: "x", inverse: "x" };
  assert.equal(toEng(2000, s), 250);
  assert.equal(toRaw(250, s), 2000);
  const e = { ...s, mode: "expr" as const, expr: "(x - 100) * 0.1", inverse: "x / 0.1 + 100" };
  assert.equal(toEng(600, e), 50);
  assert.equal(toRaw(50, e), 600);
  assert.ok(Number.isNaN(toEng(1, { ...e, expr: "x +" })));
});

test("tag value and bits", () => {
  const di = newTag(0, { kind: "DI", bit: 2 });
  assert.equal(tagValue(di, 4), 1);
  assert.equal(tagValue(di, 3), 0);
  assert.equal(tagValue(di, null), null);
  const di2 = newTag(0, { kind: "DI" });
  assert.equal(tagValue(di2, 7), 1);
  const ai = newTag(0, { decimals: 2, unit: "kW" });
  assert.equal(formatValue(ai, 1234.5), "1,234.50");
  assert.equal(formatValue(di, 1), "ON");
  assert.equal(formatValue(ai, null), "---");
});

test("alarms", () => {
  const ai = newTag(0, { hi: 100, lo: 10 });
  assert.equal(alarmOf(ai, 101), "hi");
  assert.equal(alarmOf(ai, 5), "lo");
  assert.equal(alarmOf(ai, 50), null);
  const di = newTag(0, { kind: "DI", alarmOn: true });
  assert.equal(alarmOf(di, 1), "on");
  assert.equal(alarmOf(di, 0), null);
});

test("ranges", () => {
  const t = (port: number, mem: "word" | "float", index: number) => newTag(0, { port, mem, index });
  const r = rangesFor([t(0, "word", 0), t(0, "word", 10), t(0, "word", 500), t(1, "float", 3), t(0, "word", 10)]);
  assert.deepEqual(r, [
    { port: 0, mem: "word", start: 0, count: 11 },
    { port: 0, mem: "word", start: 500, count: 1 },
    { port: 1, mem: "float", start: 3, count: 1 },
  ]);
  const many = Array.from({ length: 3000 }, (_, i) => t(0, "word", i));
  const r2 = rangesFor(many);
  assert.equal(r2.length, 2);
  assert.equal(r2[0].count, 2000);
});

test("csv round trip", () => {
  const a = newTag(0, { name: "메인, 유효전력", desc: '따옴표 "있음"', unit: "kW", hi: 900 });
  a.scale = { mode: "linear", x1: 0, x2: 4000, y1: 0, y2: 1000, expr: "x", inverse: "x" };
  const b = newTag(1, { name: "VCB1", kind: "DO", write: { address: "1", station: null, kind: "bit", confirm: true } });
  const csv = tagsToCsv([a, b]);
  const { tags, errors } = tagsFromCsv(csv);
  assert.deepEqual(errors, []);
  assert.equal(tags.length, 2);
  assert.equal(tags[0].name, a.name);
  assert.equal(tags[0].desc, a.desc);
  assert.equal(tags[0].scale.y2, 1000);
  assert.equal(tags[0].hi, 900);
  assert.equal(tags[1].write?.address, "1");
  assert.equal(tags[1].write?.confirm, true);
  const bad = tagsFromCsv("이름,번지,종류\nA,1,XX\n");
  assert.equal(bad.tags.length, 0);
  assert.equal(bad.errors.length, 1);
});

test("validate", () => {
  const a = newTag(0, { name: "A" });
  const b = newTag(1, { name: "A", kind: "DO" });
  const v = validateTags([a, b]);
  assert.ok(v.get(a.id)?.includes("같은 이름이 있음"));
  assert.ok(v.get(b.id)?.some((m) => m.includes("쓰기 주소")));
});

test("project parse fills defaults", () => {
  const p = newProject();
  const text = JSON.stringify({ ...p, server: { host: "10.0.0.1" }, pages: [{ id: "x", name: "A", items: [{ id: "1", type: "lamp" }] }] });
  const q = parseProject(text);
  assert.equal(q.server.port, 7400);
  assert.equal(q.server.host, "10.0.0.1");
  assert.equal(q.start, "x");
  assert.equal(q.pages[0].items[0].w, 36);
  assert.throws(() => parseProject("{}"), /NeoX View/);
});

test("align", () => {
  const a = { ...newItem("rect", 10, 10), id: "a" };
  const b = { ...newItem("rect", 100, 50), id: "b" };
  const c = { ...newItem("rect", 400, 90), id: "c" };
  const left = align([a, b, c], new Set(["a", "b"]), "left");
  assert.equal(left[1].x, 10);
  assert.equal(left[2].x, 400);
  const sp = align([a, b, c], new Set(["a", "b", "c"]), "hspace");
  assert.equal(sp[1].x, 10 + 120 + (510 - 360) / 2);
});

console.log(`\n${n}개 시험 통과`);
