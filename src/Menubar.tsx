// Menu bar under the caption: every command of the program in one place,
// with its shortcut. Mouse: click to open, move across to switch. Keyboard:
// arrows move, Enter runs, Esc closes.
import { useEffect, useRef, useState } from "react";

export interface MenuItem {
  label: string;
  /** shortcut shown on the right (the key itself is handled where the command lives) */
  key?: string;
  run?: () => void;
  disabled?: boolean;
  checked?: boolean;
}
/** null = separator line */
export interface Menu { label: string; items: (MenuItem | null)[] }

/** Commands of the drawing screen that the menu sends to the editor. */
export type EditorCmd = "copy" | "cut" | "paste" | "dup" | "del" | "selall" | "front" | "back" | "fit" | "fitsel" | "zoomin" | "zoomout" | "zoom100" | "symbols" | "makesym";
export const sendEditor = (c: EditorCmd) => window.dispatchEvent(new CustomEvent<EditorCmd>("neox-cmd", { detail: c }));

export function Menubar({ menus }: { menus: Menu[] }) {
  const [open, setOpen] = useState(-1);
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open < 0) return;
    const away = (e: PointerEvent) => { if (!bar.current?.contains(e.target as Node)) setOpen(-1); };
    window.addEventListener("pointerdown", away);
    return () => window.removeEventListener("pointerdown", away);
  }, [open]);

  const focusItem = (dir: 1 | -1 | 0) => {
    const list = [...(bar.current?.querySelectorAll<HTMLButtonElement>(".menu-pop button:not(:disabled)") ?? [])];
    if (list.length === 0) return;
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    list[dir === 0 ? 0 : (i + dir + list.length) % list.length].focus();
  };
  const go = (i: number) => {
    const n = (i + menus.length) % menus.length;
    setOpen(n);
    bar.current?.querySelectorAll<HTMLButtonElement>(".menu-top")[n]?.focus();
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (open < 0) return;
    // Keys used here must not reach the editor's shortcuts.
    if (["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Escape"].includes(e.key)) { e.preventDefault(); e.stopPropagation(); }
    if (e.key === "ArrowDown") focusItem(1);
    else if (e.key === "ArrowUp") focusItem(-1);
    else if (e.key === "ArrowRight") go(open + 1);
    else if (e.key === "ArrowLeft") go(open - 1);
    else if (e.key === "Escape") { const was = open; setOpen(-1); bar.current?.querySelectorAll<HTMLButtonElement>(".menu-top")[was]?.focus(); }
  };

  return (
    <div className="menubar" role="menubar" aria-label="메뉴" ref={bar} onKeyDown={onKey}>
      {menus.map((m, i) => (
        <div key={m.label} className="menu">
          <button className={`menu-top ${open === i ? "on" : ""}`} role="menuitem" aria-haspopup="true" aria-expanded={open === i}
            onClick={() => setOpen(open === i ? -1 : i)} onPointerEnter={() => { if (open >= 0 && open !== i) setOpen(i); }}>
            {m.label}
          </button>
          {open === i && (
            <div className="menu-pop" role="menu" aria-label={m.label}>
              {m.items.map((it, k) => (it === null
                ? <div key={k} className="menu-sep" role="separator" />
                : (
                  <button key={k} role={it.checked === undefined ? "menuitem" : "menuitemcheckbox"} aria-checked={it.checked} disabled={it.disabled || !it.run}
                    onClick={() => { setOpen(-1); it.run?.(); }}>
                    <span className="menu-check">{it.checked ? "✓" : ""}</span>
                    <span className="menu-label">{it.label}</span>
                    <span className="menu-key">{it.key ?? ""}</span>
                  </button>
                )))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
