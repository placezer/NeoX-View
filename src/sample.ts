// Example project: a small receiving station, to try Edit and View without devices.
import type { Item, Project, Tag } from "./types.ts";
import { newItem, newPage, newProject, newTag } from "./logic.ts";

export function sampleProject(): Project {
  const p = newProject();
  p.name = "예제 수전설비";
  const T = (name: string, desc: string, o: Partial<Tag>) => newTag(0, { name, desc, ...o });
  const lin = (x2: number, y2: number) => ({ mode: "linear" as const, x1: 0, x2, y1: 0, y2, expr: "x", inverse: "x" });
  const tags: Tag[] = [
    T("MAIN_KW", "메인 유효전력", { mem: "word", index: 0, scale: lin(4000, 1000), unit: "kW", decimals: 1, hi: 900 }),
    T("MAIN_KV", "메인 전압", { mem: "word", index: 1, scale: lin(4000, 25), unit: "kV", decimals: 2, hi: 24, lo: 20 }),
    T("MAIN_PF", "메인 역률", { mem: "word", index: 2, scale: { mode: "expr", x1: 0, x2: 1, y1: 0, y2: 1, expr: "0.8 + x * 0.0002", inverse: "(x - 0.8) / 0.0002" }, unit: "", decimals: 3, lo: 0.85 }),
    T("F1_KW", "피더1 유효전력", { mem: "word", index: 3, scale: lin(4000, 500), unit: "kW", decimals: 1 }),
    T("F2_KW", "피더2 유효전력", { mem: "word", index: 4, scale: lin(4000, 500), unit: "kW", decimals: 1 }),
    T("TR1_TEMP", "변압기1 온도", { mem: "word", index: 5, scale: lin(4000, 150), unit: "℃", decimals: 1, hi: 90 }),
    T("VCB_MAIN", "메인 VCB", { kind: "DI", mem: "word", index: 10, bit: 0, onText: "투입", offText: "개방" }),
    T("VCB_F1", "피더1 VCB", { kind: "DI", mem: "word", index: 10, bit: 1, onText: "투입", offText: "개방" }),
    T("VCB_F2", "피더2 VCB", { kind: "DI", mem: "word", index: 10, bit: 2, onText: "투입", offText: "개방" }),
    T("OCR_TRIP", "과전류 계전기 트립", { kind: "DI", mem: "word", index: 10, bit: 3, onText: "트립", offText: "정상", alarmOn: true }),
    T("DS_MAIN", "메인 단로기", { kind: "DI", mem: "word", index: 10, bit: 4, onText: "투입", offText: "개방" }),
    T("VCB_F1_CMD", "피더1 VCB 투입/개방", { kind: "DO", mem: "word", index: 20, bit: 0, onText: "투입", offText: "개방", write: { address: "00001", station: null, kind: "bit", confirm: true } }),
    T("FAN_RUN", "변압기 팬 운전", { kind: "DO", mem: "word", index: 20, bit: 1, onText: "운전", offText: "정지", write: { address: "00002", station: null, kind: "bit", confirm: false } }),
    T("FAN_SPEED", "변압기 팬 속도", { kind: "AO", mem: "word", index: 30, scale: lin(4000, 100), unit: "%", decimals: 0, write: { address: "40031", station: null, kind: "word", confirm: false } }),
  ];
  p.tags = tags;
  const id = (n: string) => tags.find((t) => t.name === n)!.id;

  const it = (type: Item["type"], x: number, y: number, o: Partial<Item> = {}): Item => ({ ...newItem(type, x, y), ...o });
  const line = (x1: number, y1: number, x2: number, y2: number) => it("line", x1, y1, { w: x2 - x1, h: y2 - y1, stroke: "", sw: 4 });

  const main = p.pages[0];
  main.name = "메인 단선도";
  const tr = newPage(2);
  tr.name = "변압기";
  main.items = [
    it("text", 60, 40, { text: "22.9kV 수전 단선도", fontSize: 28, w: 400, h: 40 }),
    it("link", 1360, 40, { text: "변압기 화면", target: tr.id, w: 180, h: 44 }),
    line(800, 90, 800, 130),
    it("text", 820, 90, { text: "한전 인입", fontSize: 16 }),
    line(800, 112, 700, 112),
    it("symbol", 680, 112, { sym: "la", w: 40, h: 80, text: "LA" }),
    it("symbol", 780, 130, { sym: "ds", tag: id("DS_MAIN"), w: 40, h: 70, text: "DS" }),
    line(800, 200, 800, 220),
    it("breaker", 780, 220, { tag: id("VCB_MAIN"), text: "메인 VCB", w: 40, h: 56 }),
    line(800, 276, 800, 360),
    it("symbol", 780, 300, { sym: "ct", w: 40, h: 40 }),
    it("symbol", 700, 300, { sym: "relay", tag: id("OCR_TRIP"), text: "51", w: 50, h: 40 }),
    line(800, 320, 750, 320),
    it("value", 830, 250, { tag: id("MAIN_KW"), w: 190, h: 40, fontSize: 22 }),
    it("value", 830, 300, { tag: id("MAIN_KV"), w: 190, h: 40, fontSize: 22 }),
    it("value", 1030, 300, { tag: id("MAIN_PF"), w: 140, h: 40, fontSize: 22 }),
    line(400, 360, 1200, 360),
    it("text", 1210, 360, { text: "모선", fontSize: 14, h: 24 }),
    line(550, 360, 550, 460),
    it("breaker", 530, 460, { tag: id("VCB_F1"), text: "피더1", w: 40, h: 56 }),
    line(550, 516, 550, 620),
    it("value", 470, 640, { tag: id("F1_KW"), w: 170, h: 40 }),
    line(1050, 360, 1050, 460),
    it("breaker", 1030, 460, { tag: id("VCB_F2"), text: "피더2", w: 40, h: 56 }),
    line(1050, 516, 1050, 530),
    it("symbol", 1020, 530, { sym: "tr", w: 60, h: 100, text: "TR-2" }),
    it("symbol", 1030, 630, { sym: "load", w: 40, h: 50 }),
    it("value", 1090, 580, { tag: id("F2_KW"), w: 170, h: 40 }),
    it("rect", 60, 720, { w: 520, h: 140, fill: "", stroke: "#8a94a6", sw: 1 }),
    it("text", 80, 745, { text: "피더1 VCB 조작", fontSize: 16 }),
    it("button", 80, 785, { text: "투입", tag: id("VCB_F1_CMD"), action: "on", w: 110, h: 44 }),
    it("button", 210, 785, { text: "개방", tag: id("VCB_F1_CMD"), action: "off", w: 110, h: 44 }),
    it("lamp", 350, 789, { tag: id("OCR_TRIP"), text: "OCR 트립", w: 36, h: 36 }),
  ];
  tr.items = [
    it("text", 60, 40, { text: "변압기 1", fontSize: 28, w: 300, h: 40 }),
    it("link", 1360, 40, { text: "메인 단선도", target: main.id, w: 180, h: 44 }),
    it("symbol", 600, 140, { sym: "tr", w: 160, h: 380, text: "22.9kV / 380V" }),
    it("bar", 900, 220, { tag: id("TR1_TEMP"), min: 0, max: 150, w: 40, h: 240, text: "온도" }),
    it("value", 960, 320, { tag: id("TR1_TEMP"), w: 160, h: 40 }),
    it("lamp", 300, 560, { tag: id("FAN_RUN"), text: "팬", w: 40, h: 40 }),
    it("button", 380, 558, { text: "팬 운전/정지", tag: id("FAN_RUN"), action: "toggle", w: 150, h: 44 }),
    it("value", 600, 558, { tag: id("FAN_SPEED"), w: 150, h: 44 }),
    it("button", 770, 558, { text: "속도 입력", tag: id("FAN_SPEED"), action: "input", w: 130, h: 44 }),
  ];
  p.pages = [main, tr];
  p.start = main.id;
  return p;
}
