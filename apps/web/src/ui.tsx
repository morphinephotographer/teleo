import { useEffect, useId, useRef, type ReactNode } from "react";

export type IconName =
  | "pencil"
  | "folder"
  | "file"
  | "search"
  | "import"
  | "book"
  | "more"
  | "documentPlus"
  | "copy"
  | "export"
  | "history"
  | "json"
  | "tour"
  | "alignLeft"
  | "alignCenter"
  | "alignRight"
  | "timer"
  | "back"
  | "align"
  | "gear"
  | "chevron"
  | "size"
  | "spacing"
  | "width"
  | "paragraphPrevious"
  | "paragraphNext"
  | "monitor"
  | "library"
  | "settings"
  | "remote"
  | "close"
  | "play"
  | "pause"
  | "minus"
  | "plus"
  | "restart"
  | "mirror"
  | "focus"
  | "shrink"
  | "speedometer"
  | "fullscreen"
  | "previous"
  | "next"
  | "text"
  | "sun"
  | "microphone"
  | "camera"
  | "record"
  | "stopRecord"
  | "trash";
const paths: Record<IconName, ReactNode> = {
  camera: (
    <>
      <rect x="3" y="6" width="13" height="12" rx="3" />
      <path d="m16 10 5-3v10l-5-3" />
    </>
  ),
  record: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="6" fill="currentColor" stroke="none" />
    </>
  ),
  stopRecord: (
    <>
      <circle cx="12" cy="12" r="9" />
      <rect
        x="8"
        y="8"
        width="8"
        height="8"
        rx="1.5"
        fill="currentColor"
        stroke="none"
      />
    </>
  ),
  pencil: <path d="m16 3 5 5-12 12-6 1 1-6L16 3Zm-2 2 5 5M4 15l5 5" />,
  folder: (
    <path d="M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
  ),
  file: (
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6v6h6M8 12h8M8 16h6" />
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="7.5" />
      <path d="m16 16 5 5" />
    </>
  ),
  import: <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />,
  book: (
    <path d="M12 5c-3-2-6-2-10-1v16c4-1 7-1 10 1 3-2 6-2 10-1V4c-4-1-7-1-10 1Zm0 0v16" />
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </>
  ),
  documentPlus: (
    <>
      <path d="M13 3H5v18h11V7l-4-4v5h4M19 13v8m-4-4h8" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" />
    </>
  ),
  trash: (
    <>
      <path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7" />
    </>
  ),
  export: (
    <path d="M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5M10 14 21 3m-8 0h8v8" />
  ),
  history: <path d="M3 4v5h5M3.6 9a9 9 0 1 1 .2 6.5M12 7v5l3 2" />,
  json: (
    <path d="M9 3H8a2 2 0 0 0-2 2v4a3 3 0 0 1-3 3 3 3 0 0 1 3 3v4a2 2 0 0 0 2 2h1m6-18h1a2 2 0 0 1 2 2v4a3 3 0 0 0 3 3 3 3 0 0 0-3 3v4a2 2 0 0 1-2 2h-1" />
  ),
  tour: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path
        d="m10 8.5 5.5 3.5-5.5 3.5Z"
        fill="currentColor"
        strokeWidth="1.1"
      />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="12" height="13" rx="2" />
      <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
    </>
  ),
  alignLeft: <path d="M4 5h16M4 10h10M4 15h16M4 20h10" />,
  alignCenter: <path d="M4 5h16M7 10h10M4 15h16M7 20h10" />,
  alignRight: <path d="M4 5h16M10 10h10M4 15h16M10 20h10" />,
  timer: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 6v6l4 2" />
    </>
  ),
  back: <path d="m15 5-7 7 7 7" />,
  align: <path d="M4 5h16M7 10h10M4 15h16M7 20h10" />,
  gear: (
    <>
      <path d="m10 3-.7 2.1-2 .9-2-.8-2 3.5 1.5 1.6v2.4l-1.5 1.6 2 3.5 2-.8 2 .9.7 2.1h4l.7-2.1 2-.9 2 .8 2-3.5-1.5-1.6v-2.4L21 8.8l-2-3.5-2 .8-2-.9L14 3Z" />
      <circle cx="12" cy="11.5" r="3" />
    </>
  ),
  chevron: <path d="m7 10 5 5 5-5" />,
  size: (
    <>
      <path d="m4 20 8-16 8 16M7 14h10" />
    </>
  ),
  spacing: (
    <>
      <path d="M4 5h16M4 12h16M4 19h16M8 2v6m-2-2 2 2 2-2M16 16v6m-2-2 2 2 2-2" />
    </>
  ),
  width: (
    <>
      <path d="M3 12h18M7 8l-4 4 4 4m10-8 4 4-4 4" />
    </>
  ),
  paragraphPrevious: (
    <>
      <path d="M5 5v14m13-14L7 12l11 7Z" fill="currentColor" />
    </>
  ),
  paragraphNext: (
    <>
      <path d="M19 5v14M6 5l11 7-11 7Z" fill="currentColor" />
    </>
  ),
  monitor: (
    <>
      <rect x="3" y="4" width="18" height="13" rx="1" />
      <path d="M9 21h6m-3-4v4" />
    </>
  ),
  library: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M15 4v16M17.5 8h1M17.5 12h1" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7h16M4 17h16" />
      <circle cx="9" cy="7" r="3" />
      <circle cx="15" cy="17" r="3" />
    </>
  ),
  remote: (
    <>
      <rect x="7" y="2" width="10" height="20" rx="3" />
      <path d="M10 18h4M10 6h4M12 4v4" />
    </>
  ),
  close: <path d="m6 6 12 12M18 6 6 18" />,
  play: <path d="m8 4 12 8-12 8Z" fill="currentColor" strokeLinejoin="round" />,
  pause: <path d="M9 5v14M15 5v14" strokeWidth="3.5" />,
  minus: <path d="M5 12h14" />,
  plus: <path d="M5 12h14M12 5v14" />,
  restart: (
    <>
      <path d="M4 10a8 8 0 1 1 1 8M4 4v6h6" />
    </>
  ),
  mirror: (
    <>
      <path d="M12 3v18M8 6l-5 12h5ZM16 6l5 12h-5Z" />
    </>
  ),
  focus: (
    <>
      <path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3M5 12h14" />
    </>
  ),
  fullscreen: <path d="M4 10V4h6m-6 0 6 6m10 4v6h-6m6 0-6-6" />,
  shrink: <path d="M10 4v6H4m6 0L3 3m11 17v-6h6m-6 0 7 7" />,
  speedometer: (
    <path d="M3 18a10 10 0 1 1 18 0H3Zm9-4 5-6M6 13h1m5-7v1m6 6h1" />
  ),
  previous: <path d="m6 14 6-6 6 6" />,
  next: <path d="m6 10 6 6 6-6" />,
  text: <path d="m3 19 6-14 6 14M5 14h8M16 9h6M19 9v10" />,
  microphone: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </>
  ),
};
export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}
export function IconButton({
  name,
  label,
  title,
  onClick,
  active,
  disabled,
  className = "",
}: {
  name: IconName;
  label: string;
  title?: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={
        "icon-button " +
        (name === "trash" ? "destructive-icon " : "") +
        className
      }
      aria-label={label}
      title={title ?? label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={name} />
    </button>
  );
}
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string; disabled?: boolean }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  return (
    <div
      className="segmented"
      role="group"
      aria-label={label}
      style={
        {
          "--segments": options.length,
          "--selected": index,
        } as React.CSSProperties
      }
    >
      <span className="segment-selection" aria-hidden="true" />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
/** Native dialog supplies modal focus containment, Escape and restoration. */
export function Sheet({
  id,
  open,
  title,
  closeLabel,
  onClose,
  children,
  className = "",
  backLabel,
  headerControl,
}: {
  id?: string;
  open: boolean;
  backLabel?: string;
  headerControl?: React.ReactNode;
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  const headingId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (!el || !open) {
      if (el?.open) el.close();
      return;
    }
    const previous = document.activeElement as HTMLElement | null;
    if (!el.open) {
      el.showModal();
      // Do not autofocus the close button: Safari draws a persistent focus ring.
      el.focus({ preventScroll: true });
    }
    return () => {
      if (el.open) el.close();
      requestAnimationFrame(() => {
        if (previous?.isConnected && !document.querySelector("dialog[open]"))
          previous.focus();
      });
    };
  }, [open]);
  return (
    <dialog
      tabIndex={-1}
      id={id}
      ref={dialog}
      className={"settings-sheet " + className}
      aria-labelledby={headingId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            onClose();
        }
      }}
    >
      <div className={"sheet-heading" + (backLabel ? " with-back" : "")}>
        {backLabel && (
          <IconButton name="back" label={backLabel} onClick={onClose} />
        )}
        <div>
          {!backLabel && <span className="eyebrow">teleo.</span>}
          <h2 id={headingId}>{title}</h2>
        </div>
        {headerControl && (
          <div className="sheet-header-control">{headerControl}</div>
        )}
        {!backLabel && (
          <IconButton name="close" label={closeLabel} onClick={onClose} />
        )}
      </div>
      {children}
    </dialog>
  );
}
