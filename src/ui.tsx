// Small shared controls and the modal dialog.
import { useEffect, useRef, useState, type ReactNode } from "react";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-l">{label}</span>
      {children}
    </label>
  );
}

/** Number input that only commits valid numbers (typing "-" or "" is allowed while editing). */
export function NumField({ label, value, onChange, min, max, step }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number }) {
  const [text, setText] = useState(String(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(String(Math.round(value * 1000) / 1000)); }, [value]);
  return (
    <Field label={label}>
      <input
        className="input num"
        inputMode="decimal"
        value={text}
        step={step}
        onFocus={() => (focused.current = true)}
        onBlur={() => { focused.current = false; setText(String(Math.round(value * 1000) / 1000)); }}
        onChange={(e) => {
          setText(e.target.value);
          const v = Number(e.target.value);
          if (e.target.value.trim() !== "" && Number.isFinite(v)) onChange(Math.max(min ?? -1e9, Math.min(max ?? 1e9, v)));
        }}
      />
    </Field>
  );
}

const SWATCH = ["", "#5b6577", "#8a94a6", "#c7cfdc", "#2b3445", "#ffffff", "#d94a4a", "#2fa36b", "#e0a526", "#4c7fd9", "#8f6fd9"];

export function ColorField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <Field label={label}>
      <div className="color-row">
        <input type="color" value={value || "#808080"} onChange={(e) => onChange(e.target.value)} aria-label={`${label} 고르기`} />
        <input className="input" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      </div>
      <div className="swatches">
        {SWATCH.map((c) => (
          <button key={c || "none"} type="button" className={`sw ${c === value ? "on" : ""}`} style={c ? { background: c } : undefined} onClick={() => onChange(c)} title={c || "기본/없음"} aria-label={c || "기본 또는 없음"}>
            {c ? "" : "∅"}
          </button>
        ))}
      </div>
    </Field>
  );
}

export interface DialogSpec {
  title: string;
  body: ReactNode;
  /** text input shown when set (value, placeholder) */
  input?: { value: string; label: string };
  ok: string;
  danger?: boolean;
  /** wider box for forms with a table */
  wide?: boolean;
  onOk: (input: string) => void | Promise<void>;
}

export function Dialog({ spec, close }: { spec: DialogSpec; close: () => void }) {
  const [v, setV] = useState(spec.input?.value ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const ok = async () => {
    setBusy(true);
    setErr("");
    try {
      await spec.onOk(v);
      close();
    } catch (e) {
      setErr(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="modal-back" onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
      <div className={`modal ${spec.wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={spec.title}>
        <h3>{spec.title}</h3>
        <div className="modal-body">{spec.body}</div>
        {spec.input && (
          <Field label={spec.input.label}>
            <input className="input" autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") ok(); }} />
          </Field>
        )}
        {err && <p className="err">⚠ {err}</p>}
        <div className="modal-btns">
          <button className="btn" onClick={close} autoFocus={!spec.input}>취소</button>
          <button className={`btn ${spec.danger ? "danger" : "primary"}`} onClick={ok} disabled={busy}>{busy ? "처리 중…" : spec.ok}</button>
        </div>
      </div>
    </div>
  );
}
