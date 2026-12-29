type Block = { text: string; offset: number };
const reversed = (p: HTMLElement) =>
  new DOMMatrixReadOnly(getComputedStyle(p.parentElement!).transform).d < 0;
/** Paragraph top in reading direction (mirror V flips the axis). */
function topOf(p: Element, reverse: boolean) {
  const rect = p.getBoundingClientRect();
  return reverse ? -rect.bottom : rect.top;
}
function geometry(p: HTMLElement, reverse = reversed(p)) {
  const node = p.firstChild;
  if (!(node instanceof Text) || !node.length) return null;
  const top = topOf(p, reverse);
  const range = document.createRange();
  const y = (offset: number) => {
    let i = Math.max(0, Math.min(node.length - 1, offset));
    if (i > 0 && /[\uDC00-\uDFFF]/.test(node.data[i])) i--;
    range.setStart(node, i);
    range.setEnd(
      node,
      Math.min(node.length, i + (node.data.codePointAt(i)! > 0xffff ? 2 : 1)),
    );
    const r = range.getBoundingClientRect();
    return reverse ? -r.bottom : r.top;
  };
  const first = y(0);
  const line = (at: number) => {
    const row = y(at);
    let lo = 0,
      hi = at;
    while (lo < hi) {
      const m = Math.floor((lo + hi) / 2);
      if (y(m) < row - 0.5) lo = m + 1;
      else hi = m;
    }
    const start = lo;
    lo = at + 1;
    hi = node.length;
    while (lo < hi) {
      const m = Math.floor((lo + hi) / 2);
      if (y(m) <= row + 0.5) lo = m + 1;
      else hi = m;
    }
    const end = lo,
      lineTop = top + row - first;
    const next = p.nextElementSibling;
    const advance =
      end < node.length
        ? y(end) - row
        : next
          ? topOf(next, reverse) - lineTop
          : parseFloat(getComputedStyle(p).lineHeight);
    return { start, end, top: lineTop, advance: Math.max(1, advance || 1) };
  };
  return { node, y, line, reverse, top, first };
}
/** The paragraph and the continuous character coordinate at the guide. */
export function textPositionAtView(
  view: HTMLElement,
  blocks: Block[],
  focus = 0,
) {
  const paragraphs = view.querySelectorAll<HTMLElement>("[data-paragraph]");
  if (!paragraphs.length || !blocks.length) return { paragraph: 0, offset: 0 };
  const reverse = reversed(paragraphs[0]);
  const screen =
    view.getBoundingClientRect().top + (view.clientHeight * focus) / 100;
  const target = reverse ? -screen : screen;
  // The last paragraph that starts before the guide.
  let first = 0,
    last = Math.min(paragraphs.length, blocks.length) - 1;
  while (first < last) {
    const m = Math.ceil((first + last) / 2);
    if (topOf(paragraphs[m], reverse) <= target) first = m;
    else last = m - 1;
  }
  const g = geometry(paragraphs[first], reverse);
  if (!g) return { paragraph: first, offset: blocks[first].offset };
  // A character on the last rendered line that starts before the guide.
  let lo = 0,
    hi = g.node.length - 1;
  while (lo < hi) {
    const m = Math.ceil((lo + hi) / 2);
    if (g.top + g.y(m) - g.first <= target) lo = m;
    else hi = m - 1;
  }
  const row = g.line(lo),
    fraction = Math.max(0, Math.min(1, (target - row.top) / row.advance));
  return {
    paragraph: first,
    offset:
      blocks[first].offset +
      Math.min(
        blocks[first].text.length,
        row.start + (row.end - row.start) * fraction,
      ),
  };
}
/** Continuous character coordinate; no paragraph percentage or device-specific pixel ratio. */
export function textOffsetAtView(
  view: HTMLElement,
  blocks: Block[],
  focus = 0,
) {
  return textPositionAtView(view, blocks, focus).offset;
}
/** The scroll position that puts a character coordinate at the guide; does not scroll. */
export function scrollTopForTextOffset(
  view: HTMLElement,
  blocks: Block[],
  offset: number,
  focus = 0,
) {
  if (!blocks.length) return view.scrollTop;
  let index = 0,
    last = blocks.length - 1;
  while (index < last) {
    const m = Math.ceil((index + last) / 2);
    if (blocks[m].offset <= offset) index = m;
    else last = m - 1;
  }
  const p = view.querySelectorAll<HTMLElement>("[data-paragraph]")[index];
  const g = p && geometry(p);
  if (!g) return view.scrollTop;
  const local = Math.max(
    0,
    Math.min(blocks[index].text.length, offset - blocks[index].offset),
  );
  const row = g.line(Math.min(g.node.length - 1, Math.floor(local)));
  const point =
    row.top +
    Math.max(
      0,
      Math.min(1, (local - row.start) / Math.max(1, row.end - row.start)),
    ) *
      row.advance;
  const screen =
    view.getBoundingClientRect().top + (view.clientHeight * focus) / 100;
  const delta = point - (g.reverse ? -screen : screen);
  return Math.max(
    0,
    Math.min(
      view.scrollHeight - view.clientHeight,
      view.scrollTop + delta * (g.reverse ? -1 : 1),
    ),
  );
}
export function scrollToTextOffset(
  view: HTMLElement,
  blocks: Block[],
  offset: number,
  focus = 0,
) {
  view.scrollTop = scrollTopForTextOffset(view, blocks, offset, focus);
}

// Leave room within the existing 20 messages/s budget for ACKs, preview chunks and host state.
export const REMOTE_SEEK_INTERVAL = 200;

/** Last gesture sample wins; final release never creates a burst. */
export class SeekQueue {
  private timer?: ReturnType<typeof setTimeout>;
  private latest?: { value: number; anchor?: number };
  private last = -Infinity;
  constructor(
    private send: (value: number, anchor?: number) => void,
    private interval = 120,
  ) {}
  get pending() {
    return !!this.latest;
  }
  push(value: number, anchor?: number) {
    this.latest = { value, anchor };
    if (this.timer) return;
    const delay = Math.max(0, this.interval - (performance.now() - this.last));
    if (delay)
      this.timer = setTimeout(() => {
        this.timer = undefined;
        this.flush();
      }, delay);
    else this.flush();
  }
  private flush() {
    const next = this.latest;
    this.latest = undefined;
    if (next) {
      this.last = performance.now();
      this.send(next.value, next.anchor);
    }
  }
  cancel() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.latest = undefined;
  }
}
