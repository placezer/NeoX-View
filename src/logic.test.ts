// Run: npm test   (node --experimental-strip-types)
import assert from "node:assert/strict";
import {
  align, alarmOf, canBeShape, checkFormula, compile, formatValue, makeUserSymbol, newItem, newProject, newTag, ungroupUserSymbol,
  parseProject, rangesFor, subscribeRanges, tagValue, tagsFromCsv, tagsToCsv, toEng, toRaw, validateTags,
} from "./logic.ts";
import { decodeText, tagsFromAnyView } from "./anyview.ts";
import { CATS, DRAWS, STDS, SYMBOLS, findSymbols, infoOf, symInfo, symTagKinds } from "./symbolList.ts";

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

test("anyview import", () => {
  const text = [
    "1,AI,AI_0001,전압R,0,3,,4,kV,#0.000,,0,0,1,0,10,0.00,100,0.00,1.00,1.00,,,1,90,0.00,-1,-1,-1,-1,,1,500,,,",
    "1,AI,AI_0002,역률,0,1,,5,,#0.00,,4,0,0,0,0.00,0.00,0.00,0.00,1.00,1.00,,,0,0.00,0.00,-1,-1,-1,-1,,0,500,,,",
    "1,DI,DI_0000,차단기,0,1,,2,3,1,,,,,,,,,,,,,,3,,,5,6,-1,-1,,1,500,,,",
    "1,DO,DO_0000,투입,0,1,1,7,,0,?,,,,,,,,,,,,,,,,,,,,,,,,,",
    "1,DG,DG_0000,,0,5,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,",
    "0,AI,AI_0009,,0,1,,0,,#0.00,,0,0,0,0,0,0,0,0,1,1,,,0,0,0,-1,-1,-1,-1,,0,500,,,",
  ].join("\r\n");
  const r = tagsFromAnyView(text);
  assert.equal(r.tags.length, 4);
  assert.equal(r.skipped.length, 2);
  const [ai, pf, di, dO] = r.tags;
  assert.equal(ai.port, 3); assert.equal(ai.index, 4); assert.equal(ai.unit, "kV"); assert.equal(ai.decimals, 3);
  assert.equal(ai.scale.mode, "linear"); assert.equal(toEng(5, ai.scale), 50); assert.equal(ai.hi, 90);
  assert.equal(tagValue(pf, 65535), -1);
  assert.equal(di.bit, 3); assert.equal(di.invert, true); assert.equal(di.alarmOn, true);
  assert.equal(tagValue(di, 8), 0); assert.equal(tagValue(di, 0), 1);
  assert.equal(dO.write?.address, "7"); assert.equal(dO.write?.station, 1); assert.equal(dO.write?.confirm, true);
  assert.equal(decodeText(new Uint8Array([0xc0, 0xfc, 0xbe, 0xd0])), "전압");
});

test("bad input does not throw", () => {
  // A bit or decimals that is not a whole number in range must not crash the screen.
  assert.equal(tagValue(newTag(0, { kind: "DI", bit: NaN }), 4), 1);
  assert.equal(tagValue(newTag(0, { kind: "DI", bit: 1.5 }), 0), 0);
  assert.equal(formatValue(newTag(0, { decimals: -1 }), 1.26), "1");
  assert.equal(formatValue(newTag(0, { decimals: 99 }), 1), "1.0000000000");
  assert.equal(formatValue(newTag(0, { decimals: NaN }), 1.26), "1.3");
  // An item kind this version does not know is dropped, the rest of the file opens.
  const p = newProject();
  const text = JSON.stringify({ ...p, pages: [{ ...p.pages[0], items: [newItem("rect", 0, 0), { ...newItem("rect", 0, 0), type: "future" }] }] });
  assert.equal(parseProject(text).pages[0].items.length, 1);
  assert.throws(() => parseProject(JSON.stringify({ format: "neox-view", pages: 3 })));
});

test("subscribe ranges stay within the server limit", () => {
  // 200 tags 100 apart: 200 ranges with the normal gap, joined to fit 64 subscriptions.
  const tags = Array.from({ length: 200 }, (_, i) => newTag(i, { index: i * 100 }));
  assert.equal(rangesFor(tags).length, 200);
  const r = subscribeRanges(tags);
  assert.ok(r.length <= 64, String(r.length));
  for (const t of tags) assert.ok(r.some((x) => t.index >= x.start && t.index < x.start + x.count));
  assert.ok(r.every((x) => x.count <= 2000));
  // A port that is not a whole number is skipped (it would make the whole connect fail).
  assert.equal(rangesFor([newTag(0, { port: 1.5 }), newTag(1, { port: -1 })]).length, 0);
});

test("symbol catalogue", () => {
  const ids = SYMBOLS.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length, "ids are unique");
  // Ids that older project files use must stay.
  for (const id of ["tr", "tr3", "ct", "pt", "ds", "fuse", "la", "gnd", "relay", "motor", "gen", "cap", "load"]) assert.equal(symInfo(id).id, id);
  for (const s of SYMBOLS) {
    assert.ok((DRAWS as readonly string[]).includes(s.draw), `${s.id}: drawing ${s.draw}`);
    assert.ok(s.std.length > 0 && s.std.every((x) => STDS.includes(x)), `${s.id}: standard`);
    assert.ok(CATS.some((c) => c.id === s.cat), `${s.id}: category`);
    assert.ok(s.w > 0 && s.h > 0 && s.name && !s.id.startsWith("u_"));
    if (s.draw === "conv") assert.equal(s.mark.length, 2);
  }
  // every drawing and every standard is used
  for (const d of DRAWS) assert.ok(SYMBOLS.some((s) => s.draw === d), `drawing ${d} unused`);
  for (const std of STDS) assert.ok(findSymbols(std, "", "").length > 60, std);
  assert.ok(SYMBOLS.length >= 140);
  // search: abbreviations, device numbers, Korean names, standard and category filters
  assert.equal(findSymbols("", "", "vcb")[0].id, "vcb");
  assert.ok(findSymbols("", "", "ocgr").some((s) => s.id === "r51g"));
  assert.ok(findSymbols("", "relay", "87").length >= 4);
  assert.ok(findSymbols("", "", "영상 변류기").some((s) => s.id === "zct"));
  assert.ok(findSymbols("ANSI", "sw", "").some((s) => s.id === "acb_ansi"));
  assert.ok(!findSymbols("IEC", "sw", "").some((s) => s.id === "acb_ansi"));
  assert.ok(findSymbols("KS", "", "ass").some((s) => s.id === "ass"));
  assert.equal(findSymbols("", "", "없는심볼xyz").length, 0);
  // tag behaviour
  assert.deepEqual(symTagKinds(symInfo("vcb")), ["DI", "DO"]);
  assert.deepEqual(symTagKinds(symInfo("r51")), ["DI"]);
  assert.deepEqual(symTagKinds(symInfo("m_a")), ["AI", "AO"]);
  assert.equal(symTagKinds(symInfo("tr")), undefined);
  // unknown id (file from a newer version) falls back, and never reads Object.prototype
  assert.equal(symInfo("no_such").id, "tr");
  assert.equal(symInfo("constructor").id, "tr");
});

test("user symbols", () => {
  const a = { ...newItem("line", 100, 200), w: 0, h: 60 };
  const b = { ...newItem("line", 100, 260), w: 20, h: -40 };
  const c = { ...newItem("symbol", 90, 180), sym: "cb", w: 40, h: 70 };
  const def = makeUserSymbol([a, b, c], " 내 차단기 ", "sw", [{ when: "", tint: false }, { when: "off", tint: true }]);
  assert.ok(def.id.startsWith("u_"));
  assert.equal(def.name, "내 차단기");
  assert.deepEqual([def.w, def.h], [40, 80]);
  assert.deepEqual([def.shapes[0].x, def.shapes[0].y], [10, 20]);
  assert.deepEqual([def.shapes[1].when, def.shapes[1].tint, def.shapes[2].when], ["off", true, ""]);
  // without a state, the per-shape state options are dropped
  assert.equal(makeUserSymbol([a], "x", "", [{ when: "on", tint: true }]).shapes[0].when, "");
  const info = infoOf(def.id, [def]);
  assert.equal(info.name, "내 차단기");
  assert.deepEqual(symTagKinds(info), ["DI", "DO"]);
  assert.equal(infoOf("u_gone", []).state, undefined);
  // a user symbol cannot hold another user symbol
  const placed = { ...newItem("symbol", 0, 0), sym: def.id, w: 80, h: 160 };
  assert.equal(canBeShape(placed), false);
  assert.equal(canBeShape(c), true);
  assert.equal(canBeShape(newItem("button", 0, 0)), false);
  // ungroup scales the shapes back onto the page
  const parts = ungroupUserSymbol(placed, def);
  assert.equal(parts.length, 3);
  assert.deepEqual([parts[0].x, parts[0].y, parts[0].h], [20, 40, 120]);
  assert.equal(parts[2].sym, "cb");
  // survives save and open; broken entries are dropped; old files get an empty list
  const p = { ...newProject(), symbols: [def, { id: "bad" }, null] };
  const back = parseProject(JSON.stringify(p));
  assert.equal(back.symbols.length, 1);
  assert.deepEqual(back.symbols[0], def);
  const old = JSON.parse(JSON.stringify(newProject()));
  delete old.symbols;
  assert.deepEqual(parseProject(JSON.stringify(old)).symbols, []);
});

console.log(`\n${n}개 시험 통과`);
