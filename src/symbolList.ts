// Catalogue of single-line diagram symbols: what exists, which standard draws it
// that way, and how a tag changes it. No drawing here (see symbols.tsx), so the
// node tests can read it.
//
// Standards. IEC 60617 is the base; KS C IEC 60617 and JIS C 0617 are the same
// drawings. ANSI/IEEE 315 differs for breakers, transformers, fuses and relays.
// Korean and Japanese practice also keeps older forms (box breaker, device numbers
// from JEM 1090, letter boxes such as MOF), so those carry KS/JIS as well.

import type { UserSymbol } from "./types.ts";

export type Std = "KS" | "JIS" | "ANSI" | "IEC";
export const STDS: Std[] = ["KS", "JIS", "ANSI", "IEC"];
export const STD_NAME: Record<Std, string> = {
  KS: "KS (한국)", JIS: "JIS C 0617 (일본)", ANSI: "ANSI/IEEE 315 (미국)", IEC: "IEC 60617 (유럽)",
};

export type SymCat = "user" | "sw" | "tr" | "inst" | "prot" | "relay" | "meter" | "src" | "load" | "bus";
export const CATS: { id: SymCat; name: string }[] = [
  { id: "sw", name: "차단기·개폐기" },
  { id: "tr", name: "변압기·리액터" },
  { id: "inst", name: "계기용 변성기" },
  { id: "prot", name: "퓨즈·피뢰기·접지" },
  { id: "relay", name: "보호 계전기" },
  { id: "meter", name: "계기·표시" },
  { id: "src", name: "발전·전원" },
  { id: "load", name: "부하·콘덴서" },
  { id: "bus", name: "모선·케이블" },
];

/**
 * How a tag changes a symbol.
 * sw: 1 = closed (투입), operable when the tag has a write address.
 * trip: 1 = operated (동작). run: 1 = running (운전). lamp: 1 = lit.
 * sel: 1 = first source, 0 = second (the tag's ON/OFF words are shown).
 * val: AI/AO value shown under the symbol.
 */
export type SymStateKind = "sw" | "trip" | "run" | "lamp" | "sel" | "val";

/** Every drawing symbols.tsx knows. */
export const DRAWS = [
  "tr", "tr3", "trw", "trauto", "troltc", "trdy", "gtr", "react", "reactc", "res", "resz", "ngr", "ngrz", "ct", "ct2", "ctw", "zct", "pt", "ptw", "gpt", "cvt", "tbox", "ds", "cb", "lbs", "lbsf", "mc", "sw", "cos", "es", "elb", "cbbox", "cbdraw", "arc", "arcdraw", "sel", "fuse", "fusez", "la", "lagap", "gnd", "gndf", "relay", "circ", "whm", "lampx", "mach", "wt", "conv", "pv", "bat", "acsrc", "infeed", "cap", "load", "feeder", "filter", "bus", "busduct", "ch", "cable", "node", "term", "w3", "hop", "plug",
] as const;
export type Draw = (typeof DRAWS)[number];

export type SymKind = string;

export interface SymInfo {
  id: SymKind;
  name: string;
  w: number;
  h: number;
  cat: SymCat;
  std: Std[];
  draw: Draw;
  state?: SymStateKind;
  /** text a new item starts with */
  label: string;
  /** the label is written inside the symbol (relay number, box breaker, meter letter) */
  inner: boolean;
  /** fixed mark that is part of the drawing (M, G, converter kind) */
  mark: string;
  /** lower-case search words: abbreviations and other names */
  keys: string;
}

interface Opt { d?: Draw; st?: SymStateKind; label?: string; inner?: boolean; mark?: string; keys?: string }

const STD_OF: Record<string, Std> = { K: "KS", J: "JIS", A: "ANSI", I: "IEC" };
const ALL = "KJAI";
/** IEC drawing, which KS and JIS share */
const IEC = "KJI";

function S(id: string, name: string, w: number, h: number, cat: SymCat, std: string, o: Opt = {}): SymInfo {
  return {
    id, name, w, h, cat,
    std: [...std].map((c) => STD_OF[c]),
    draw: o.d ?? (id as Draw),
    state: o.st,
    label: o.label ?? "",
    inner: o.inner ?? false,
    mark: o.mark ?? "",
    keys: (o.keys ?? "").toLowerCase(),
  };
}

/** [device number, Korean name, search words, standards] : ANSI/IEEE C37.2 numbers, also used by JEM 1090 */
const RELAY_NUM: [string, string, string, string][] = [
  ["21", "거리 계전기", "dr distance 21", "KJA"],
  ["24", "과여자 계전기 (V/Hz)", "overexcitation volts per hertz", "A"],
  ["25", "동기 검정 계전기", "sync check synchro 동기투입", "KJA"],
  ["26", "기기 온도 계전기", "thermal device 온도", "KJA"],
  ["27", "부족 전압 계전기 UVR", "uvr undervoltage 저전압", "KJA"],
  ["32", "역전력 계전기 RPR", "rpr reverse power directional power 방향전력", "KJA"],
  ["37", "부족 전류 계전기 UCR", "ucr undercurrent", "KJA"],
  ["40", "계자 상실 계전기", "lof loss of field excitation 여자", "KJA"],
  ["46", "역상·불평형 전류 계전기", "negative sequence unbalance 결상 opr", "KJA"],
  ["47", "역상 전압 계전기", "phase sequence voltage 결상 역상 por", "KJA"],
  ["49", "열동(과부하) 계전기 THR", "thr thermal overload 과부하 eocr", "KJA"],
  ["50", "순시 과전류 계전기", "ocr instantaneous overcurrent hocr", "KJA"],
  ["51", "한시 과전류 계전기 OCR", "ocr time overcurrent 과전류", "KJA"],
  ["50/51", "과전류 계전기 OCR (순시+한시)", "ocr overcurrent 과전류", "KJA"],
  ["51G", "지락 과전류 계전기 OCGR", "ocgr ground overcurrent 50g 지락 gr", "KJA"],
  ["51N", "중성점 지락 과전류 계전기", "ocgr neutral overcurrent 50n 지락", "KJA"],
  ["51V", "전압 억제 과전류 계전기", "voltage restrained overcurrent", "A"],
  ["55", "역률 계전기", "power factor pfr", "KJA"],
  ["59", "과전압 계전기 OVR", "ovr overvoltage", "KJA"],
  ["59N", "중성점 과전압 계전기", "neutral overvoltage ovgr 지락", "A"],
  ["60", "전압 평형 계전기", "voltage balance", "KJA"],
  ["63", "압력 계전기 (부흐홀츠)", "pressure buchholz 96 방압", "KJA"],
  ["64", "지락 과전압 계전기 OVGR", "ovgr ground detector 지락 gr", "KJA"],
  ["66", "기동 횟수 제한 계전기", "notching jogging starts", "A"],
  ["67", "방향 과전류 계전기 DOCR", "docr directional overcurrent 방향", "KJA"],
  ["67G", "방향 지락 계전기 DGR", "dgr sgr directional ground 67n 선택지락 방향지락", "KJA"],
  ["78", "탈조 계전기", "out of step phase angle", "KJA"],
  ["79", "재폐로 계전기", "reclosing recloser relay", "KJA"],
  ["81", "주파수 계전기", "frequency ofr ufr", "KJA"],
  ["81O", "과주파수 계전기 OFR", "ofr overfrequency", "KJA"],
  ["81U", "저주파수 계전기 UFR", "ufr underfrequency", "KJA"],
  ["85", "파일럿(통신) 계전기", "pilot carrier communication", "KJA"],
  ["86", "록아웃 계전기", "lockout 잠금", "KJA"],
  ["87", "비율 차동 계전기 RDR", "rdr differential 차동", "KJA"],
  ["87T", "변압기 차동 계전기", "transformer differential rdr 차동", "KJA"],
  ["87B", "모선 차동 계전기", "bus differential 차동", "KJA"],
  ["87G", "발전기 차동 계전기", "generator differential 차동", "KJA"],
  ["94", "트립 계전기", "tripping trip free", "KJA"],
  ["96", "변압기 내부 고장 검출 (부흐홀츠)", "buchholz jem 96b 내부고장", "KJ"],
];

/** [id, IEC qualifying symbol, Korean name, search words] : IEC 60617 measuring relay box */
const RELAY_IEC: [string, string, string, string][] = [
  ["ri_oc", "I>", "과전류 계전기 (I>)", "ocr 51 overcurrent"],
  ["ri_oci", "I>>", "순시 과전류 계전기 (I>>)", "ocr 50 instantaneous"],
  ["ri_ef", "I0>", "지락 과전류 계전기 (I0>)", "ocgr 51g 51n earth fault 지락"],
  ["ri_doc", "I→>", "방향 과전류 계전기 (I→>)", "docr dgr 67 directional 방향"],
  ["ri_uv", "U<", "부족 전압 계전기 (U<)", "uvr 27 undervoltage"],
  ["ri_ov", "U>", "과전압 계전기 (U>)", "ovr 59 overvoltage"],
  ["ri_ovg", "U0>", "지락 과전압 계전기 (U0>)", "ovgr 64 59n residual 지락"],
  ["ri_dif", "Id>", "차동 계전기 (Id>)", "rdr 87 differential 차동"],
  ["ri_uf", "f<", "저주파수 계전기 (f<)", "ufr 81u underfrequency"],
  ["ri_of", "f>", "과주파수 계전기 (f>)", "ofr 81o overfrequency"],
  ["ri_rp", "P←", "역전력 계전기 (P←)", "rpr 32 reverse power"],
  ["ri_z", "Z<", "거리 계전기 (Z<)", "21 distance impedance"],
  ["ri_th", "θ>", "열동(과부하) 계전기 (θ>)", "thr 49 thermal overload"],
  ["ri_rc", "O→I", "재폐로 계전기 (O→I)", "79 reclosing"],
];

/** [id, letter, Korean name, search words, shows a value] : indicating instruments, a circle with the unit letter */
const METERS: [string, string, string, string][] = [
  ["m_a", "A", "전류계", "ammeter am"],
  ["m_v", "V", "전압계", "voltmeter vm"],
  ["m_w", "W", "전력계", "wattmeter kw wm"],
  ["m_var", "var", "무효 전력계", "varmeter kvar"],
  ["m_pf", "cosφ", "역률계", "power factor pf pfm"],
  ["m_hz", "Hz", "주파수계", "frequency meter fm f"],
  ["m_t", "θ", "온도계", "thermometer temperature"],
  ["m_sy", "SY", "동기 검정기", "synchroscope"],
];

const relays: SymInfo[] = [
  S("relay", "보호 계전기 (상자)", 50, 40, "relay", IEC, { st: "trip", label: "OCR", inner: true, keys: "ocr ocgr uvr ovr relay 계전기" }),
  ...RELAY_NUM.map(([num, name, keys, std]) =>
    S(`r${num.replace("/", "_").toLowerCase()}`, `${num} ${name}`, 40, 40, "relay", std, { d: "circ", st: "trip", label: num, inner: true, keys: `${num} ${keys} ansi device` })),
  ...RELAY_IEC.map(([id, sym, name, keys]) =>
    S(id, name, 50, 40, "relay", IEC, { d: "relay", st: "trip", label: sym, inner: true, keys })),
];

const meters: SymInfo[] = [
  ...METERS.map(([id, letter, name, keys]) =>
    S(id, name, 40, 40, "meter", ALL, { d: "circ", st: "val", label: letter, inner: true, keys })),
  S("m_wh", "전력량계 WHM", 44, 40, "meter", ALL, { d: "whm", st: "val", label: "Wh", inner: true, keys: "whm watthour kwh energy meter 적산" }),
  S("m_varh", "무효 전력량계", 44, 40, "meter", ALL, { d: "whm", st: "val", label: "varh", inner: true, keys: "varh kvarh" }),
  S("m_dm", "최대 수요 전력계 DM", 44, 40, "meter", "KJA", { d: "whm", st: "val", label: "DM", inner: true, keys: "demand meter 디맨드" }),
  S("m_dpm", "디지털 복합 계기", 60, 40, "meter", ALL, { d: "relay", label: "DPM", inner: true, keys: "dpm pqm power meter multimeter 디지털 미터 복합계기" }),
  S("m_as", "전류계 절환 스위치 AS", 40, 40, "meter", "KJ", { d: "circ", label: "AS", inner: true, keys: "ammeter switch 절환" }),
  S("m_vs", "전압계 절환 스위치 VS", 40, 40, "meter", "KJ", { d: "circ", label: "VS", inner: true, keys: "voltmeter switch 절환" }),
  S("m_td", "변환기 TD", 50, 40, "meter", ALL, { d: "relay", label: "TD", inner: true, keys: "transducer 트랜스듀서" }),
  S("lampx", "표시등", 36, 36, "meter", ALL, { st: "lamp", keys: "pl rl gl wl pilot lamp signal 램프 파일럿" }),
];

export const SYMBOLS: SymInfo[] = [
  // ---- breakers and switches
  S("cb", "차단기 CB", 40, 70, "sw", IEC, { st: "sw", keys: "circuit breaker 52" }),
  S("vcb", "진공 차단기 VCB", 40, 70, "sw", IEC, { d: "cb", st: "sw", label: "VCB", keys: "vacuum circuit breaker 52" }),
  S("gcb", "가스 차단기 GCB", 40, 70, "sw", IEC, { d: "cb", st: "sw", label: "GCB", keys: "gas sf6 circuit breaker 52" }),
  S("ocb", "유입 차단기 OCB", 40, 70, "sw", IEC, { d: "cb", st: "sw", label: "OCB", keys: "oil circuit breaker 52" }),
  S("acb", "기중 차단기 ACB", 40, 70, "sw", IEC, { d: "cb", st: "sw", label: "ACB", keys: "air circuit breaker 저압" }),
  S("mccb", "배선용 차단기 MCCB", 40, 70, "sw", IEC, { d: "cb", st: "sw", label: "MCCB", keys: "molded case mcb nfb 배선용" }),
  S("elb", "누전 차단기 ELB", 40, 70, "sw", IEC, { st: "sw", label: "ELB", keys: "elcb rcd rccb gfci earth leakage 누전" }),
  S("cb_box", "차단기 (사각형, 52)", 40, 70, "sw", "KJA", { d: "cbbox", st: "sw", label: "52", inner: true, keys: "circuit breaker power vcb gcb" }),
  S("cb_draw", "인출형 차단기 (52)", 40, 80, "sw", "KJA", { d: "cbdraw", st: "sw", label: "52", inner: true, keys: "draw-out drawout circuit breaker vcb acb 인출" }),
  S("recloser", "리클로저", 40, 70, "sw", "KA", { d: "cbbox", st: "sw", label: "R", inner: true, keys: "recloser r/c 재폐로 차단기" }),
  S("mccb_box", "배선용 차단기 [B]", 40, 70, "sw", "KJ", { d: "cbbox", st: "sw", label: "B", inner: true, keys: "mccb 옥내 배선 배선용" }),
  S("elb_box", "누전 차단기 [E]", 40, 70, "sw", "KJ", { d: "cbbox", st: "sw", label: "E", inner: true, keys: "elb elcb 옥내 배선 누전" }),
  S("sw_box", "개폐기 [S]", 40, 70, "sw", "KJ", { d: "cbbox", st: "sw", label: "S", inner: true, keys: "switch 옥내 배선 개폐기" }),
  S("acb_ansi", "저압 기중 차단기 (인출형)", 40, 80, "sw", "A", { d: "arcdraw", st: "sw", keys: "acb lvpcb low voltage power circuit breaker draw-out" }),
  S("mccb_ansi", "배선용 차단기 (호 모양)", 40, 70, "sw", "A", { d: "arc", st: "sw", keys: "mccb molded case circuit breaker" }),
  S("ds", "단로기 DS", 40, 70, "sw", ALL, { st: "sw", keys: "disconnector disconnecting switch isolator 89" }),
  S("es", "접지 개폐기 ES", 40, 70, "sw", ALL, { st: "sw", keys: "earthing switch grounding switch 접지" }),
  S("lbs", "부하 개폐기 LBS", 40, 70, "sw", IEC, { st: "sw", keys: "load break switch switch-disconnector interrupter 인터럽터" }),
  S("lbs_f", "퓨즈 붙은 부하 개폐기", 40, 90, "sw", IEC, { d: "lbsf", st: "sw", label: "LBS", keys: "lbs fuse switch 퓨즈" }),
  S("ass", "자동 고장 구분 개폐기 ASS", 40, 70, "sw", "K", { d: "lbs", st: "sw", label: "ASS", keys: "auto section switch 고장구분" }),
  S("pas", "기중 부하 개폐기 PAS", 40, 70, "sw", "J", { d: "lbs", st: "sw", label: "PAS", keys: "pole air switch ugs uas 주상" }),
  S("sw", "개폐기 (스위치)", 40, 70, "sw", ALL, { st: "sw", keys: "switch knife 나이프 ks" }),
  S("mc", "전자 접촉기 MC", 40, 70, "sw", IEC, { st: "sw", keys: "contactor magnetic 88 접촉기" }),
  S("vcs", "진공 접촉기 VCS", 40, 70, "sw", IEC, { d: "mc", st: "sw", label: "VCS", keys: "vacuum contactor switch vmc" }),
  S("cos", "컷아웃 스위치 COS", 40, 70, "sw", ALL, { st: "sw", keys: "cutout fuse pc primary cutout 프라이머리" }),
  S("ats", "자동 절환 개폐기 ATS", 60, 70, "sw", ALL, { d: "sel", st: "sel", label: "ATS", keys: "automatic transfer switch 절환 비상" }),
  S("alts", "자동 부하 전환 개폐기 ALTS", 60, 70, "sw", "K", { d: "sel", st: "sel", label: "ALTS", keys: "auto load transfer switch 전환 예비" }),

  // ---- transformers and reactors
  S("tr", "변압기", 60, 100, "tr", IEC, { keys: "transformer tr 2권선" }),
  S("tr3", "3권선 변압기", 80, 100, "tr", IEC, { keys: "three winding transformer" }),
  S("tr_w", "변압기 (권선 모양)", 60, 100, "tr", "KJA", { d: "trw", keys: "transformer winding 권선" }),
  S("tr_dy", "변압기 Δ-Y", 60, 100, "tr", IEC, { d: "trdy", keys: "delta wye star transformer 결선" }),
  S("tr_oltc", "OLTC 변압기 (탭 조정)", 60, 100, "tr", IEC, { d: "troltc", keys: "on load tap changer 탭" }),
  S("tr_auto", "단권 변압기", 60, 100, "tr", IEC, { d: "trauto", keys: "autotransformer 단권" }),
  S("gtr", "접지 변압기 GTR", 60, 100, "tr", ALL, { keys: "grounding transformer zigzag earthing 지그재그" }),
  S("react", "리액터", 40, 80, "tr", ALL, { keys: "reactor inductor 코일 sr 직렬" }),
  S("sr", "직렬 리액터 SR", 40, 80, "tr", ALL, { d: "react", label: "SR", keys: "series reactor 콘덴서" }),
  S("shr", "분로 리액터 ShR", 50, 80, "tr", IEC, { d: "reactc", label: "ShR", keys: "shunt reactor 분로" }),
  S("clr", "한류 리액터 CLR", 50, 80, "tr", IEC, { d: "reactc", label: "CLR", keys: "current limiting reactor 한류" }),
  S("res", "저항", 30, 70, "tr", IEC, { keys: "resistor 저항기" }),
  S("res_z", "저항 (지그재그)", 30, 70, "tr", "JA", { d: "resz", keys: "resistor 저항기" }),
  S("ngr", "중성점 접지 저항 NGR", 40, 90, "tr", IEC, { label: "NGR", keys: "neutral grounding resistor 접지" }),
  S("ngr_z", "중성점 접지 저항 (지그재그)", 40, 90, "tr", "JA", { d: "ngrz", label: "NGR", keys: "neutral grounding resistor 접지" }),

  // ---- instrument transformers
  S("ct", "계기용 변류기 CT", 40, 60, "inst", IEC, { keys: "current transformer bct 부싱" }),
  S("ct2", "변류기 (2코어)", 40, 70, "inst", IEC, { keys: "current transformer two core 2ct" }),
  S("ct_w", "변류기 (권선 모양)", 40, 60, "inst", "JA", { d: "ctw", keys: "current transformer ct" }),
  S("zct", "영상 변류기 ZCT", 50, 60, "inst", ALL, { keys: "zero phase sequence current transformer core balance 영상" }),
  S("pt", "계기용 변압기 PT", 50, 80, "inst", IEC, { keys: "potential voltage transformer vt" }),
  S("pt_w", "계기용 변압기 (권선 모양)", 50, 80, "inst", "JA", { d: "ptw", keys: "potential voltage transformer vt pt cpt" }),
  S("gpt", "접지형 계기용 변압기 GPT", 70, 90, "inst", "KJ", { keys: "grounded potential transformer evt zpd 영상전압 오픈델타" }),
  S("cvt", "콘덴서형 계기용 변압기 CVT", 60, 90, "inst", ALL, { keys: "capacitor voltage transformer ccvt ccpd pd" }),
  S("mof", "전력 수급용 계기용 변성기 MOF", 60, 60, "inst", "K", { d: "tbox", label: "MOF", inner: true, keys: "metering outfit pct 계량" }),
  S("vct", "계기용 변압 변류기 VCT", 60, 60, "inst", "J", { d: "tbox", label: "VCT", inner: true, keys: "mof metering 계량" }),

  // ---- fuses, arresters, earthing
  S("fuse", "퓨즈 (PF)", 30, 70, "prot", IEC, { keys: "power fuse 전력퓨즈" }),
  S("fuse_z", "퓨즈 (물결 모양)", 30, 70, "prot", "JA", { d: "fusez", keys: "power fuse pf" }),
  S("la", "피뢰기 LA", 40, 80, "prot", IEC, { keys: "lightning arrester surge mov" }),
  S("la_gap", "피뢰기 (갭 모양)", 40, 80, "prot", "KJA", { d: "lagap", keys: "lightning arrester gap la" }),
  S("sa", "서지 흡수기 SA", 40, 80, "prot", "KJ", { d: "la", label: "SA", keys: "surge absorber" }),
  S("spd", "서지 보호기 SPD", 50, 50, "prot", ALL, { d: "tbox", label: "SPD", inner: true, keys: "surge protective device tvss" }),
  S("gnd", "접지", 40, 40, "prot", ALL, { keys: "ground earth e" }),
  S("gnd_f", "외함(프레임) 접지", 40, 40, "prot", ALL, { d: "gndf", keys: "frame chassis ground earth 섀시" }),

  ...relays,
  ...meters,

  // ---- generation and sources
  S("gen", "발전기", 50, 70, "src", ALL, { d: "mach", st: "run", mark: "G", keys: "generator" }),
  S("gen_s", "동기 발전기", 50, 70, "src", IEC, { d: "mach", st: "run", mark: "GS", keys: "synchronous generator" }),
  S("dg", "디젤 발전기 DG", 50, 70, "src", ALL, { d: "mach", st: "run", mark: "G", label: "DG", keys: "diesel engine generator 비상 발전기 eg" }),
  S("wt", "풍력 발전기", 50, 70, "src", ALL, { st: "run", keys: "wind turbine 풍력" }),
  S("pv", "태양광 모듈", 60, 60, "src", ALL, { keys: "pv photovoltaic solar 태양전지 어레이" }),
  S("inv", "인버터 (DC→AC)", 50, 70, "src", ALL, { d: "conv", st: "run", mark: "=~", keys: "inverter 인버터" }),
  S("rectf", "정류기 (AC→DC)", 50, 70, "src", ALL, { d: "conv", st: "run", mark: "~=", keys: "rectifier converter charger 충전기 컨버터" }),
  S("pcs", "전력 변환 장치 PCS", 50, 70, "src", ALL, { d: "conv", st: "run", mark: "=~", label: "PCS", keys: "power conditioning system ess 양방향" }),
  S("vfd", "인버터 드라이브 VFD", 50, 70, "src", ALL, { d: "conv", st: "run", mark: "~~", label: "VFD", keys: "vvvf variable frequency drive 주파수 변환" }),
  S("dcdc", "DC-DC 컨버터", 50, 70, "src", ALL, { d: "conv", st: "run", mark: "==", keys: "dc dc converter chopper" }),
  S("ups", "무정전 전원 장치 UPS", 60, 60, "src", ALL, { d: "tbox", st: "run", label: "UPS", inner: true, keys: "uninterruptible power supply cvcf" }),
  S("bat", "축전지", 40, 60, "src", ALL, { keys: "battery 배터리 bat" }),
  S("ess", "에너지 저장 장치 ESS", 60, 60, "src", ALL, { d: "tbox", st: "run", label: "ESS", inner: true, keys: "energy storage bess battery 배터리" }),
  S("acsrc", "교류 전원 (계통)", 50, 70, "src", ALL, { keys: "ac source grid utility 한전 수전 계통" }),
  S("infeed", "수전 (인입)", 40, 60, "src", ALL, { keys: "incoming infeed utility 인입 한전" }),

  // ---- loads and compensation
  S("motor", "전동기", 50, 70, "load", ALL, { d: "mach", st: "run", mark: "M", keys: "motor 모터" }),
  S("im", "유도 전동기", 50, 70, "load", IEC, { d: "mach", st: "run", mark: "M3~", keys: "induction motor im 3상" }),
  S("sm", "동기 전동기", 50, 70, "load", IEC, { d: "mach", st: "run", mark: "MS", keys: "synchronous motor" }),
  S("cap", "진상 콘덴서 SC", 40, 60, "load", ALL, { keys: "static capacitor condenser 커패시터" }),
  S("filter", "고조파 필터", 40, 90, "load", ALL, { keys: "harmonic filter 리액터 콘덴서" }),
  S("svc", "무효 전력 보상 장치 SVC", 60, 60, "load", ALL, { d: "tbox", label: "SVC", inner: true, keys: "statcom svg static var compensator" }),
  S("load", "부하", 40, 60, "load", ALL, { keys: "load feeder" }),
  S("feeder", "피더 (인출)", 40, 60, "load", ALL, { keys: "outgoing feeder 인출 화살표" }),
  S("dev", "장치 상자 (글씨)", 60, 60, "load", ALL, { d: "tbox", label: "장치", inner: true, keys: "box device panel 분전반 mcc 수배전반 임의" }),

  // ---- buses and cables
  S("bus", "모선 (버스)", 240, 10, "bus", ALL, { keys: "busbar bus 모선" }),
  S("busduct", "버스 덕트", 240, 14, "bus", ALL, { keys: "bus duct busway" }),
  S("ch", "케이블 헤드 CH", 30, 50, "bus", "KJ", { keys: "cable head termination 단말 종단" }),
  S("cable", "케이블 (양쪽 단말)", 30, 120, "bus", "KJ", { keys: "cable termination cv 전력 케이블 단말" }),
  S("node", "접속점", 12, 12, "bus", ALL, { keys: "junction dot connection 점" }),
  S("term", "단자", 12, 12, "bus", ALL, { keys: "terminal 터미널" }),
  S("w3", "3선 표시", 30, 50, "bus", ALL, { keys: "three wire conductors 3상 사선" }),
  S("hop", "교차 (접속 없음)", 30, 40, "bus", ALL, { keys: "crossing jumper 건너뜀" }),
  S("plug", "인출형 접속", 30, 40, "bus", ALL, { keys: "draw-out plug socket connector 인출" }),
];

export const SYM_INFO: Record<string, SymInfo> = Object.fromEntries(SYMBOLS.map((s) => [s.id, s]));

/** Symbol of an item; an id this version does not know draws as a plain transformer. */
export function symInfo(id: string): SymInfo {
  return (Object.hasOwn(SYM_INFO, id) ? SYM_INFO[id] : undefined) ?? SYM_INFO.tr;
}

/** Catalogue entry of a user symbol, so the rest of the program treats it like a library one. */
export function userSymInfo(u: UserSymbol): SymInfo {
  return {
    id: u.id, name: u.name, w: u.w, h: u.h, cat: "user", std: [], draw: "tbox",
    state: u.state || undefined, label: "", inner: false, mark: "", keys: "사용자 user custom",
  };
}

export const isUserSym = (id: string) => id.startsWith("u_");

/** Symbol of an item: library first, then the project's user symbols. */
export function infoOf(id: string, user: UserSymbol[] | undefined): SymInfo {
  if (isUserSym(id)) {
    const u = user?.find((s) => s.id === id);
    // A user symbol that was deleted keeps its place as an empty box.
    return userSymInfo(u ?? { id, name: "(지워진 사용자 심볼)", w: 60, h: 60, state: "", shapes: [] });
  }
  return symInfo(id);
}

/** Tag kinds a symbol can take; undefined = a drawing only. */
export function symTagKinds(s: SymInfo): ("AI" | "AO" | "DI" | "DO")[] | undefined {
  switch (s.state) {
    case "sw": case "run": case "lamp": case "sel": return ["DI", "DO"];
    case "trip": return ["DI"];
    case "val": return ["AI", "AO"];
    default: return undefined;
  }
}

/** Palette filter: standard ("" = all), category ("" = all) and free text (every word must match). */
export function findSymbols(std: Std | "", cat: SymCat | "", query: string): SymInfo[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return SYMBOLS.filter((s) => {
    if (std && !s.std.includes(std)) return false;
    if (cat && s.cat !== cat) return false;
    if (words.length === 0) return true;
    const hay = `${s.id} ${s.name} ${s.label} ${s.keys}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
