import { useId, useRef, useState, useEffect, type ReactNode } from "react";
import { desktop } from "./mac-studio";
import { Icon, Sheet } from "./ui";

const supportsPopover = () =>
  typeof HTMLElement !== "undefined" &&
  typeof HTMLElement.prototype.showPopover === "function";
/** Top-layer popover avoids clipping in the editor, scrolling settings and dialogs. */
export function Popover({
  label,
  children,
  kind = "menu",
  trigger,
  selected = false,
  className = "",
  showChevron = true,
  width = 220,
  maxHeight = 400,
  onOpenChange,
  triggerTitle,
  triggerClassName = "",
  align = "start",
}: {
  label: string;
  children: ReactNode;
  kind?: "menu" | "listbox" | "dialog";
  trigger?: ReactNode;
  selected?: boolean;
  className?: string;
  showChevron?: boolean;
  width?: number;
  maxHeight?: number;
  onOpenChange?: (open: boolean) => void;
  triggerTitle?: string;
  triggerClassName?: string;
  /** "end" lines the popup's right edge up with the trigger's; "center" centres it. */
  align?: "start" | "end" | "center";
}) {
  const id = useId();
  const anchor = useRef<HTMLButtonElement>(null),
    popup = useRef<HTMLDivElement | HTMLDialogElement | null>(null);
  // WKWebView can expose popover methods without hiding inactive menus.
  // Dialogs use the top layer even on Macs without full popover support.
  const useDialog = desktop || !supportsPopover();
  const Surface = useDialog ? "dialog" : "div";
  const [open, setOpen] = useState(false);
  const focusFirst = useRef(false),
    typeahead = useRef({ text: "", at: 0 });
  const position = () => {
    const el = popup.current,
      button = anchor.current;
    if (!el || !button) return;
    const v = visualViewport,
      r = button.getBoundingClientRect();
    const x = v?.offsetLeft || 0,
      y = v?.offsetTop || 0,
      w = Math.min(v?.width || innerWidth, innerWidth - x),
      h = Math.min(v?.height || innerHeight, innerHeight - y);
    const popupWidth = Math.min(Math.max(r.width, width), w - 24);
    const availableBelow = y + h - r.bottom - 16,
      availableAbove = r.top - y - 16;
    const desired = Math.min(el.scrollHeight, maxHeight, h - 32);
    const above = availableBelow < desired && availableAbove > availableBelow;
    const availableHeight = Math.max(
      80,
      Math.min(maxHeight, above ? availableAbove : availableBelow, h - 32),
    );
    el.style.width = popupWidth + "px";
    el.style.maxHeight = availableHeight + "px";
    const height = Math.min(el.scrollHeight, availableHeight);
    const start =
      align === "end"
        ? r.right - popupWidth
        : align === "center"
          ? r.left + r.width / 2 - popupWidth / 2
          : r.left;
    // Menus of the top bar end where the bar ends, in line with the page below.
    const bar = button.closest("header")?.getBoundingClientRect();
    const right = Math.min(x + w - 12, bar?.right ?? Infinity);
    el.style.left =
      Math.max(x + 12, Math.min(start, right - popupWidth)) + "px";
    el.style.top =
      Math.max(
        y + 12,
        Math.min(
          above ? r.top - height - 8 : r.bottom + 8,
          y + h - height - 12,
        ),
      ) + "px";
  };
  const hide = (restore = true) => {
    const el = popup.current;
    if (el instanceof HTMLDialogElement) el.close();
    else el?.hidePopover();
    if (restore) anchor.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    const update = () => position();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    visualViewport?.addEventListener("resize", update);
    visualViewport?.addEventListener("scroll", update);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      visualViewport?.removeEventListener("resize", update);
      visualViewport?.removeEventListener("scroll", update);
    };
  }, [open]);
  const items = () =>
    Array.from(
      popup.current?.querySelectorAll<HTMLElement>(
        '[role="option"]:not([disabled]),[role="menuitem"]:not([disabled])',
      ) || [],
    );
  const changed = (now: boolean) => {
    setOpen(now);
    onOpenChange?.(now);
    if (now) {
      position();
      requestAnimationFrame(() => {
        if (!visible()) return;
        // A pointer-opened settings panel should not highlight its first field.
        if (
          kind === "dialog" &&
          !focusFirst.current &&
          (className === "top-settings" || className === "voice-source-picker")
        ) {
          popup.current?.focus({ preventScroll: true });
          return;
        }
        const options =
          kind === "dialog"
            ? Array.from(
                popup.current?.querySelectorAll<HTMLElement>(
                  "summary,button:not([disabled]),input:not([disabled]),select:not([disabled])",
                ) || [],
              ).filter((el) => el.getClientRects().length > 0)
            : items();
        (
          options.find((el) => el.getAttribute("aria-selected") === "true") ||
          options[0]
        )?.focus();
        focusFirst.current = false;
      });
    }
  };
  const visible = () => {
    const el = popup.current;
    return el instanceof HTMLDialogElement
      ? el.open
      : el?.matches(":popover-open");
  };
  const show = () => {
    const el = popup.current;
    if (!el || visible()) return;
    if (el instanceof HTMLDialogElement) {
      el.showModal();
      changed(true);
    } else {
      el.showPopover();
      position();
    }
  };
  return (
    <div className={"teleo-picker " + className}>
      <button
        ref={anchor}
        type="button"
        className={
          "picker-trigger " +
          triggerClassName +
          (selected || (kind === "dialog" && open) ? " selected" : "")
        }
        role={kind === "listbox" ? "combobox" : undefined}
        aria-label={label}
        title={triggerTitle ?? label}
        aria-haspopup={kind}
        aria-expanded={open}
        aria-controls={id}
        popoverTarget={useDialog ? undefined : id}
        onClick={(e) => {
          e.preventDefault();
          if (visible()) hide();
          else {
            focusFirst.current = e.detail === 0;
            show();
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && visible()) {
            e.preventDefault();
            e.stopPropagation();
            hide();
            return;
          }
          if (["ArrowDown", "ArrowUp"].includes(e.key)) {
            e.preventDefault();
            focusFirst.current = true;
            show();
          }
        }}
      >
        {trigger || (kind === "menu" ? label : label)}
        {kind === "listbox" && showChevron && (
          <span className="picker-chevron" aria-hidden="true">
            <Icon name={open ? "close" : "chevron"} />
          </span>
        )}
      </button>
      <Surface
        id={id}
        ref={(node: HTMLDialogElement | HTMLDivElement | null) => {
          popup.current = node;
        }}
        popover={useDialog ? undefined : "auto"}
        onClose={useDialog ? () => changed(false) : undefined}
        className="teleo-popover"
        tabIndex={kind === "dialog" && !useDialog ? -1 : undefined}
        role={kind}
        aria-label={label}
        onToggle={(e) => {
          const now = (e.nativeEvent as ToggleEvent).newState === "open";
          if (!useDialog) changed(now);
        }}
        onClick={(e) => {
          if (useDialog && e.target === e.currentTarget) {
            const r = e.currentTarget.getBoundingClientRect();
            if (
              e.clientX < r.left ||
              e.clientX > r.right ||
              e.clientY < r.top ||
              e.clientY > r.bottom
            )
              hide();
          }
          if (
            kind !== "dialog" &&
            (e.target as HTMLElement).closest(
              '[role="option"],[role="menuitem"]',
            )
          )
            hide();
        }}
        onKeyDown={(e) => {
          const options = items(),
            index = options.indexOf(document.activeElement as HTMLElement);
          let next = index;
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            hide();
            return;
          }
          if (kind === "dialog") return;
          if (e.key === "Tab") {
            hide();
            return;
          }
          if (e.key === "ArrowDown") next = (index + 1) % options.length;
          else if (e.key === "ArrowUp")
            next = (index - 1 + options.length) % options.length;
          else if (e.key === "Home") next = 0;
          else if (e.key === "End") next = options.length - 1;
          else if (e.key.length === 1 && e.key !== " ") {
            const now = Date.now();
            typeahead.current = {
              text:
                (now - typeahead.current.at < 700
                  ? typeahead.current.text
                  : "") + e.key.toLocaleLowerCase(),
              at: now,
            };
            next = options.findIndex((el) =>
              el.textContent
                ?.trim()
                .toLocaleLowerCase()
                .startsWith(typeahead.current.text),
            );
          } else return;
          e.preventDefault();
          e.stopPropagation();
          options[next]?.focus();
        }}
      >
        {children}
      </Surface>
    </div>
  );
}
export type SelectOption = { value: string; label: string; disabled?: boolean };
export function TeleoSelect({
  label,
  value,
  options,
  onChange,
  className = "",
  align,
  detail,
  triggerIcon,
}: {
  triggerIcon?: ReactNode;
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  className?: string;
  align?: "start" | "end" | "center";
  /** A second line inside the trigger (e.g. save status and length). */
  detail?: ReactNode;
}) {
  if (!desktop && !supportsPopover() && !triggerIcon)
    return (
      <>
        <select
          className={"teleo-select-native " + className}
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ))}
        </select>
        {detail && <span className="picker-detail">{detail}</span>}
      </>
    );
  return (
    <Popover
      label={label}
      kind="listbox"
      className={className}
      align={align}
      showChevron={!triggerIcon}
      triggerTitle={
        triggerIcon ? options.find((o) => o.value === value)?.label : undefined
      }
      trigger={
        <>
          {triggerIcon}
          <span className={triggerIcon ? "sr-only" : undefined}>
            {options.find((o) => o.value === value)?.label || label}
          </span>
          {detail && <small className="picker-detail">{detail}</small>}
        </>
      }
    >
      {options.map((o) => (
        <button
          type="button"
          role="option"
          aria-selected={o.value === value}
          key={o.value}
          data-value={o.value}
          disabled={o.disabled}
          tabIndex={-1}
          onClick={() => onChange(o.value)}
        >
          <span>{o.label}</span>
          {o.value === value && <span aria-hidden="true">✓</span>}
        </button>
      ))}
    </Popover>
  );
}
type MenuItem = { label: string; action: () => void; disabled?: boolean };
function FallbackMenu({
  label,
  items,
  trigger,
  closeLabel,
}: {
  label: string;
  items: MenuItem[];
  trigger?: ReactNode;
  closeLabel: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="picker-trigger"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        {trigger || label}
      </button>
      <Sheet
        className="menu-fallback-sheet"
        open={open}
        title={label}
        closeLabel={closeLabel}
        onClose={() => setOpen(false)}
      >
        <div
          className="fallback-menu-items"
          role="menu"
          aria-label={label}
          onKeyDown={(e) => {
            const nodes = Array.from(
              e.currentTarget.querySelectorAll<HTMLButtonElement>(
                "button:not([disabled])",
              ),
            );
            let i = nodes.indexOf(document.activeElement as HTMLButtonElement);
            if (e.key === "ArrowDown") i = (i + 1) % nodes.length;
            else if (e.key === "ArrowUp")
              i = (i - 1 + nodes.length) % nodes.length;
            else if (e.key === "Home") i = 0;
            else if (e.key === "End") i = nodes.length - 1;
            else return;
            e.preventDefault();
            e.stopPropagation();
            nodes[i]?.focus();
          }}
        >
          {items.map((item, i) => (
            <button
              type="button"
              role="menuitem"
              key={i}
              disabled={item.disabled}
              onClick={() => {
                item.action();
                setOpen(false);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      </Sheet>
    </>
  );
}
export function TeleoMenu({
  label,
  items,
  className = "",
  trigger,
  closeLabel,
}: {
  label: string;
  items: MenuItem[];
  className?: string;
  trigger?: ReactNode;
  closeLabel: string;
}) {
  if (!desktop && !supportsPopover())
    return (
      <div className={"teleo-picker " + className}>
        <FallbackMenu
          label={label}
          items={items}
          trigger={trigger}
          closeLabel={closeLabel}
        />
      </div>
    );
  return (
    <Popover label={label} className={className} trigger={trigger}>
      {items.map((item, i) => (
        <button
          type="button"
          role="menuitem"
          key={i}
          tabIndex={-1}
          disabled={item.disabled}
          onClick={item.action}
        >
          {item.label}
        </button>
      ))}
    </Popover>
  );
}
