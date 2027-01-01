import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from '@/components/ui/icons';
import {
  clamp,
  createSpring,
  isSpringSettled,
  prefersReducedMotion,
  readSpringToken,
  snapSpring,
  SPRINGS,
  stepSpring,
  type SpringState,
} from '@/lib/motion/springs';
import {
  describeMonth,
  epochDayToIso,
  formatDurationLabel,
  formatRangeSummary,
  formatShortDay,
  isoToEpochDay,
  shiftMonth,
  todayEpochDay,
  type DateRangeValue,
  type MonthDescriptor,
} from '@/lib/motion/date-range-math';
import { cn } from '@/lib/utils';
import './date-range-picker.css';

export interface DateRangePickerProps {
  /** Selected ISO date range (`YYYY-MM-DD`). */
  value: DateRangeValue;
  /** Fired whenever the start/end range changes or clears. */
  onChange: (next: DateRangeValue) => void;
  /** Accessible label for the calendar grid. */
  ariaLabel?: string;
  /** Prompt shown in footer before any date is picked. */
  startPrompt?: string;
  /** Prompt shown after start is picked, before end is picked. */
  endPrompt?: string;
  /** Duration chip unit: `'days'` (inclusive, e.g. Finance) or `'nights'` (exclusive, e.g. Travel). */
  unit?: 'days' | 'nights';
  /** Optional earliest selectable ISO date (`YYYY-MM-DD`). */
  minDate?: string;
  /** Optional latest selectable ISO date (`YYYY-MM-DD`). */
  maxDate?: string;
  className?: string;
}

const FADE_SEC = 0.19;
const PREVIEW_ALPHA = 0.5;
const CAP_PX = 18;
/** A day's row: a fingertip tall on a touch screen. `.drp-day` has the same two heights. */
const CELL_H = window.matchMedia?.('(pointer: coarse)').matches ? 44 : 40;
const DOT_RADIUS = 18;

interface FadeAnim {
  from: number;
  to: number;
  t0: number;
}

interface BandLayer {
  a: number;
  b: number;
  f: FadeAnim;
  live: boolean;
}

interface DotLayer {
  d: number;
  f: FadeAnim;
  role: 'a' | 'b' | null;
}

interface LiveMonth {
  desc: MonthDescriptor;
  el: HTMLDivElement;
  bandLayer: HTMLDivElement;
  dotLayer: HTMLDivElement;
  cells: HTMLButtonElement[];
  bandEls: HTMLSpanElement[][];
  dotEls: HTMLSpanElement[];
  x: SpringState;
  alpha: SpringState;
  leaving: boolean;
}

interface RollerHandle {
  set: (text: string, dir?: number) => void;
  put: (text: string) => void;
  frame: (dt: number) => void;
  render: () => void;
  isSettled: () => boolean;
}

const easeOutCubic = (u: number) => 1 - Math.pow(1 - u, 3);
const easeInCubic = (u: number) => u * u * u;
const f2 = (n: number) => n.toFixed(2);

function makeFade(initial = 0): FadeAnim {
  return { from: initial, to: initial, t0: -1e3 };
}

function createRoller(el: HTMLElement, reduced: boolean): RollerHandle {
  el.textContent = '';
  const a = el.appendChild(document.createElement('span'));
  const b = el.appendChild(document.createElement('span'));
  const springCfg = readSpringToken('--spring-fade', SPRINGS.fade);
  const progress = createSpring(0, springCfg, reduced);
  let cur = a;
  let old = b;
  let dir = 1;

  return {
    set(text: string, direction = 1) {
      if (cur.textContent === text) return;
      if (reduced) {
        cur.textContent = text;
        old.textContent = '';
        snapSpring(progress, 0);
        return;
      }
      if (progress.x > 0.02 && cur.textContent) {
        cur.textContent = text;
        return;
      }
      dir = direction;
      old.textContent = text;
      [cur, old] = [old, cur];
      progress.x = 1;
      progress.v = 0;
      progress.t = 0;
    },
    put(text: string) {
      cur.textContent = text;
      old.textContent = '';
      snapSpring(progress, 0);
    },
    frame(dt: number) {
      stepSpring(progress, dt);
    },
    render() {
      const p = clamp(progress.x, 0, 1);
      cur.style.transform = `translateY(${f2(p * 100 * dir)}%)`;
      cur.style.opacity = (1 - p).toFixed(3);
      cur.style.filter = reduced || p < 0.01 ? 'none' : `blur(${f2(p * 2)}px)`;
      cur.style.visibility = 'visible';

      old.style.transform = `translateY(${f2((p - 1) * 100 * dir)}%)`;
      old.style.opacity = p.toFixed(3);
      old.style.filter = reduced || p < 0.01 ? 'none' : `blur(${f2((1 - p) * 2)}px)`;
      old.style.visibility = p < 0.002 ? 'hidden' : 'visible';
    },
    isSettled() {
      return isSpringSettled(progress, 0.002, 0.01);
    },
  };
}

/**
 * Spring-animated Date Range picker (snap + fade band, circular end dots carrying
 * inverted numerals, rolling month/summary/duration labels, and sideways month slides).
 */
export function DateRangePicker({
  value,
  onChange,
  ariaLabel = 'Pick a date range',
  startPrompt = 'Select start date',
  endPrompt = 'End date?',
  unit = 'days',
  minDate,
  maxDate,
  className,
}: DateRangePickerProps) {
  const viewRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLSpanElement>(null);
  const sumRef = useRef<HTMLSpanElement>(null);
  const chipRef = useRef<HTMLSpanElement>(null);
  const chipTextRef = useRef<HTMLSpanElement>(null);
  const srRef = useRef<HTMLParagraphElement>(null);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const propsRef = useRef({ startPrompt, endPrompt, unit, minDate, maxDate });
  propsRef.current = { startPrompt, endPrompt, unit, minDate, maxDate };

  const [hasSelection, setHasSelection] = useState(
    () => Boolean(value.start || value.end),
  );
  const [navDisabled, setNavDisabled] = useState({ prev: false, next: false });

  // Imperative bridge so buttons/external props can talk to the spring engine cleanly.
  const controllerRef = useRef<{
    goMonth: (delta: number) => void;
    clear: () => void;
    syncExternal: (startIso: string | null, endIso: string | null) => void;
  } | null>(null);

  useEffect(() => {
    const view = viewRef.current;
    const titleEl = titleRef.current;
    const sumEl = sumRef.current;
    const chipEl = chipRef.current;
    const chipTextEl = chipTextRef.current;
    const srEl = srRef.current;
    if (!view || !titleEl || !sumEl || !chipEl || !chipTextEl || !srEl) return;

    const reduced = prefersReducedMotion();
    const softSpring = readSpringToken('--spring-soft', SPRINGS.soft);
    const pushSpring = readSpringToken('--spring-push', SPRINGS.push);
    const today = todayEpochDay();

    const titleRoller = createRoller(titleEl, reduced);
    const sumRoller = createRoller(sumEl, reduced);
    const chipRoller = createRoller(chipTextEl, reduced);

    let clock = 0;
    let rafId: number | null = null;
    let lastTs = 0;

    const fadeVal = (f: FadeAnim): number => {
      const u = reduced ? 1 : clamp((clock - f.t0) / FADE_SEC, 0, 1);
      return f.from + (f.to - f.from) * (f.to >= f.from ? easeOutCubic(u) : easeInCubic(u));
    };
    const fadeTo = (f: FadeAnim, to: number) => {
      if (f.to === to) return;
      f.from = fadeVal(f);
      f.to = to;
      f.t0 = clock;
      wake();
    };
    const snapFade = (f: FadeAnim, v: number) => {
      f.from = v;
      f.to = v;
      f.t0 = -1e3;
      wake();
    };
    const fadeDone = (f: FadeAnim) => reduced || clock - f.t0 >= FADE_SEC;

    let a: number | null = isoToEpochDay(value.start);
    let b: number | null = isoToEpochDay(value.end);
    if (a !== null && b !== null && b < a) {
      [a, b] = [b, a];
    }
    let hover: number | null = null;
    let mode: 'idle' | 'end' | 'done' = a === null ? 'idle' : b === null ? 'end' : 'done';
    let dragging = false;

    const initDate = new Date((a ?? today) * 86_400_000);
    let curYear = initDate.getUTCFullYear();
    let curMonth = initDate.getUTCMonth();

    const bands: BandLayer[] = [];
    const dots: DotLayer[] = [];
    const liveMonths: LiveMonth[] = [];
    let activeMonth: LiveMonth | null = null;

    const initialDesc = describeMonth(curYear, curMonth);
    const heightSpring = createSpring(initialDesc.rows * CELL_H, softSpring, reduced);
    const chipFade = makeFade(a !== null && b !== null ? 1 : 0);

    const minDay = () => isoToEpochDay(propsRef.current.minDate);
    const maxDay = () => isoToEpochDay(propsRef.current.maxDate);

    const isDisabledDay = (d: number): boolean => {
      const lo = minDay();
      const hi = maxDay();
      if (lo !== null && d < lo) return true;
      if (hi !== null && d > hi) return true;
      return false;
    };

    const updateNavDisabled = () => {
      const lo = minDay();
      const hi = maxDay();
      const cur = describeMonth(curYear, curMonth);
      const prevDisabled = lo !== null && cur.first <= lo;
      const nextDisabled = hi !== null && cur.first + cur.len - 1 >= hi;
      setNavDisabled(prev =>
        prev.prev === prevDisabled && prev.next === nextDisabled
          ? prev
          : { prev: prevDisabled, next: nextDisabled },
      );
    };

    const cw = () => Math.max(36, view.clientWidth / 7);
    const track = (m: LiveMonth, d: number) => (m.desc.offset + (d - m.desc.first) + 0.5) * cw();

    const liveBand = () => bands.find(x => x.live);
    const killBand = () => {
      const x = liveBand();
      if (x) {
        x.live = false;
        fadeTo(x.f, 0);
      }
    };

    const setPreview = (e: number | null) => {
      let x = liveBand();
      if (a === null || e === null || e <= a) {
        if (x && x.f.to !== 1) {
          x.live = false;
          snapFade(x.f, 0);
        }
        return;
      }
      if (!x) {
        x = { a, b: e, f: makeFade(0), live: true };
        bands.push(x);
      }
      x.a = a;
      x.b = e;
      snapFade(x.f, PREVIEW_ALPHA);
    };

    const commitBand = () => {
      if (a === null || b === null) return;
      if (a === b) {
        killBand();
        return;
      }
      let x = liveBand();
      if (!x) {
        x = { a, b, f: makeFade(0), live: true };
        bands.push(x);
      }
      x.a = a;
      x.b = b;
      fadeTo(x.f, 1);
    };

    const setDot = (role: 'a' | 'b', d: number | null) => {
      const existing = dots.find(x => x.role === role);
      if (existing && existing.d === d) {
        fadeTo(existing.f, 1);
        return;
      }
      if (existing) {
        existing.role = null;
        fadeTo(existing.f, 0);
      }
      if (d === null) return;
      let reusable = dots.find(x => x.role === null && x.d === d);
      if (!reusable) {
        reusable = { d, f: makeFade(0), role };
        dots.push(reusable);
      }
      reusable.role = role;
      fadeTo(reusable.f, 1);
    };

    const paintCells = () => {
      liveMonths.forEach(m => {
        m.cells.forEach((cell, idx) => {
          const d = m.desc.first + idx;
          const inRange =
            a !== null &&
            ((b !== null && d >= a && d <= b) ||
              (b === null && hover !== null && hover > a && d >= a && d <= hover));
          cell.dataset.in = inRange ? 'true' : 'false';
          cell.setAttribute(
            'aria-selected',
            a !== null && (d === a || (b !== null && d >= a && d <= b)) ? 'true' : 'false',
          );
        });
      });
    };

    const syncTexts = (announce = false) => {
      const { startPrompt: sp, endPrompt: ep, unit: u } = propsRef.current;
      const summary = formatRangeSummary(a, b, sp, ep);
      sumRoller.set(summary);
      setHasSelection(a !== null || b !== null);

      if (a !== null && b !== null) {
        const dur = formatDurationLabel(a, b, u);
        if (fadeVal(chipFade) < 0.02) chipRoller.put(dur);
        else chipRoller.set(dur);
        fadeTo(chipFade, 1);
        if (announce) srEl.textContent = `${summary}, ${dur}.`;
      } else {
        fadeTo(chipFade, 0);
        if (announce) srEl.textContent = summary;
      }
      paintCells();
      wake();
    };

    const placeMonth = (m: LiveMonth) => {
      const w = cw();
      m.cells.forEach((cell, idx) => {
        const pos = m.desc.offset + idx;
        const col = pos % 7;
        const row = Math.floor(pos / 7);
        cell.style.width = `${f2(w)}px`;
        cell.style.transform = `translate(${f2(col * w)}px, ${row * CELL_H}px)`;
      });
    };

    const emitChange = () => {
      onChangeRef.current({
        start: a !== null ? epochDayToIso(a) : null,
        end: b !== null ? epochDayToIso(b) : null,
      });
    };

    const clearSelection = (emit = true) => {
      a = null;
      b = null;
      hover = null;
      mode = 'idle';
      killBand();
      setDot('a', null);
      setDot('b', null);
      syncTexts(true);
      if (emit) emitChange();
    };

    const startSelection = (d: number) => {
      a = d;
      b = null;
      hover = null;
      mode = 'end';
      killBand();
      setDot('a', d);
      setDot('b', null);
      syncTexts(true);
      emitChange();
    };

    const commitEnd = (d: number) => {
      b = d;
      hover = null;
      mode = 'done';
      setDot('b', d);
      commitBand();
      syncTexts(true);
      emitChange();
    };

    const handleDayActivate = (d: number | null) => {
      if (d === null || isDisabledDay(d)) return;
      if (mode === 'idle' || mode === 'done') {
        if (mode === 'done' && a === d && b === d) {
          clearSelection(true);
          return;
        }
        startSelection(d);
        return;
      }
      if (a !== null && d === a) {
        clearSelection(true);
        return;
      }
      if (a !== null && d < a) {
        startSelection(d);
        return;
      }
      commitEnd(d);
    };

    const buildMonth = (year: number, month: number): LiveMonth => {
      const desc = describeMonth(year, month);
      const el = document.createElement('div');
      el.className = 'drp-month';

      const bandLayer = el.appendChild(document.createElement('div'));
      bandLayer.className = 'drp-layer';

      const cells: HTMLButtonElement[] = [];
      for (let k = 0; k < desc.len; k++) {
        const d = desc.first + k;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'drp-day';
        btn.textContent = String(k + 1);
        btn.dataset.day = String(d);
        btn.setAttribute('role', 'gridcell');
        btn.setAttribute('aria-label', formatShortDay(d, true));
        if (d === today) btn.dataset.today = 'true';
        if (isDisabledDay(d)) btn.disabled = true;

        btn.addEventListener('keydown', (e: KeyboardEvent) => {
          let nextDay: number | null = null;
          if (e.key === 'ArrowRight') nextDay = d + 1;
          else if (e.key === 'ArrowLeft') nextDay = d - 1;
          else if (e.key === 'ArrowDown') nextDay = d + 7;
          else if (e.key === 'ArrowUp') nextDay = d - 7;
          else if (e.key === 'PageUp') {
            e.preventDefault();
            goMonth(-1);
            return;
          } else if (e.key === 'PageDown') {
            e.preventDefault();
            goMonth(1);
            return;
          } else if (e.key === 'Escape') {
            e.preventDefault();
            clearSelection(true);
            return;
          } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleDayActivate(d);
            return;
          }
          if (nextDay !== null) {
            e.preventDefault();
            focusDay(nextDay);
          }
        });

        el.appendChild(btn);
        cells.push(btn);
      }

      const dotLayer = el.appendChild(document.createElement('div'));
      dotLayer.className = 'drp-layer';
      view.appendChild(el);

      const m: LiveMonth = {
        desc,
        el,
        bandLayer,
        dotLayer,
        cells,
        bandEls: [],
        dotEls: [],
        x: createSpring(0, pushSpring, reduced),
        alpha: createSpring(1, pushSpring, reduced),
        leaving: false,
      };
      placeMonth(m);
      return m;
    };

    const focusDay = (targetDay: number) => {
      if (!activeMonth) return;
      const cur = activeMonth.desc;
      if (targetDay < cur.first) {
        goMonth(-1);
      } else if (targetDay >= cur.first + cur.len) {
        goMonth(1);
      }
      requestAnimationFrame(() => {
        const btn = activeMonth?.el.querySelector<HTMLButtonElement>(`[data-day="${targetDay}"]`);
        btn?.focus();
      });
    };

    const goMonth = (delta: number) => {
      const next = shiftMonth(curYear, curMonth, delta);
      const nextDesc = describeMonth(next.year, next.month);
      const lo = minDay();
      const hi = maxDay();
      if (delta < 0 && lo !== null && nextDesc.first + nextDesc.len - 1 < lo) return;
      if (delta > 0 && hi !== null && nextDesc.first > hi) return;

      const width = view.clientWidth || 300;
      const prevActive = activeMonth;
      if (prevActive) {
        prevActive.leaving = true;
        prevActive.x.t = -delta * width * 0.28;
        prevActive.alpha.t = 0;
        if (reduced) {
          snapSpring(prevActive.x, prevActive.x.t);
          snapSpring(prevActive.alpha, 0);
        }
      }

      curYear = next.year;
      curMonth = next.month;
      const incoming = buildMonth(curYear, curMonth);
      incoming.x.x = delta * width * 0.28;
      incoming.x.t = 0;
      incoming.alpha.x = 0;
      incoming.alpha.t = 1;
      if (reduced) {
        snapSpring(incoming.x, 0);
        snapSpring(incoming.alpha, 1);
      }

      activeMonth = incoming;
      liveMonths.push(incoming);
      heightSpring.t = incoming.desc.rows * CELL_H;
      if (reduced) snapSpring(heightSpring, heightSpring.t);

      titleRoller.set(`${incoming.desc.name} ${incoming.desc.year}`, delta);
      updateNavDisabled();
      paintCells();
      wake();
    };

    const dayAtPoint = (e: PointerEvent): number | null => {
      if (!activeMonth) return null;
      const rect = view.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (x < 0 || y < 0 || x >= rect.width || y >= activeMonth.desc.rows * CELL_H) return null;
      const col = Math.floor(x / cw());
      const row = Math.floor(y / CELL_H);
      const idx = row * 7 + col - activeMonth.desc.offset;
      if (idx < 0 || idx >= activeMonth.desc.len) return null;
      const d = activeMonth.desc.first + idx;
      return isDisabledDay(d) ? null : d;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const d = dayAtPoint(e);
      if (d === null) return;
      view.setPointerCapture(e.pointerId);
      dragging = true;
      handleDayActivate(d);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragging && !(e.pointerType === 'mouse' && mode === 'end')) return;
      if (mode !== 'end') return;
      const d = dayAtPoint(e);
      if (d === hover) return;
      hover = d;
      setPreview(d);
      paintCells();
    };

    const onPointerLeave = (e: PointerEvent) => {
      if (!dragging && e.pointerType === 'mouse' && mode === 'end') {
        hover = null;
        setPreview(null);
        paintCells();
      }
    };

    const onPointerUp = () => {
      if (!dragging) return;
      dragging = false;
      if (mode === 'end' && hover !== null && a !== null && hover > a) {
        commitEnd(hover);
      }
    };

    view.addEventListener('pointerdown', onPointerDown);
    view.addEventListener('pointermove', onPointerMove);
    view.addEventListener('pointerleave', onPointerLeave);
    view.addEventListener('pointerup', onPointerUp);
    view.addEventListener('pointercancel', onPointerUp);

    const renderFrame = () => {
      view.style.height = `${f2(heightSpring.x)}px`;
      const cp = fadeVal(chipFade);
      chipEl.style.opacity = cp.toFixed(3);
      chipEl.style.transform = `scale(${f2(0.9 + 0.1 * cp)})`;

      titleRoller.render();
      sumRoller.render();
      chipRoller.render();

      const w = cw();
      const rowLen = 7 * w;

      liveMonths.forEach(m => {
        m.el.style.transform = `translateX(${f2(m.x.x)}px)`;
        m.el.style.opacity = clamp(m.alpha.x, 0, 1).toFixed(3);
        const m0 = m.desc.offset * w;
        const m1 = (m.desc.offset + m.desc.len) * w;

        // Bands: one element per row per band layer, clipped cleanly to this month's days.
        bands.forEach((band, bi) => {
          const els =
            m.bandEls[bi] ||
            (m.bandEls[bi] = Array.from({ length: m.desc.rows }, () => {
              const s = m.bandLayer.appendChild(document.createElement('span'));
              s.className = 'drp-band';
              return s;
            }));
          const al = fadeVal(band.f);
          const sy = 0.9 + 0.1 * clamp(al / PREVIEW_ALPHA, 0, 1);
          const lo0 = track(m, band.a) - CAP_PX;
          const hi0 = track(m, band.b) + CAP_PX;
          const lo = Math.max(lo0, m0);
          const hi = Math.min(hi0, m1);

          els.forEach((el, r) => {
            const r0 = r * rowLen;
            const l = Math.max(lo, r0 + 2);
            const rr = Math.min(hi, r0 + rowLen - 2);
            if (al < 0.002 || rr - l < 1) {
              el.style.opacity = '0';
              return;
            }
            el.style.opacity = al.toFixed(3);
            el.style.width = `${f2(rr - l)}px`;
            el.style.transform = `translate(${f2(l - r0)}px, ${r * CELL_H + CELL_H / 2 - DOT_RADIUS}px) scaleY(${sy.toFixed(4)})`;
          });
        });

        for (let bi = bands.length; bi < m.bandEls.length; bi++) {
          m.bandEls[bi].forEach(el => {
            el.style.opacity = '0';
          });
        }

        // End dots: circle opening from its centre, carrying its own inverted numeral.
        dots.forEach((dot, di) => {
          const el =
            m.dotEls[di] ||
            (m.dotEls[di] = (() => {
              const s = m.dotLayer.appendChild(document.createElement('span'));
              s.className = 'drp-dot';
              return s;
            })());
          const p = fadeVal(dot.f);
          const k = dot.d - m.desc.first;
          if (p < 0.002 || k < 0 || k >= m.desc.len) {
            el.style.visibility = 'hidden';
            return;
          }
          const numText = String(k + 1);
          if (el.textContent !== numText) el.textContent = numText;
          const x0 = track(m, dot.d);
          const row = Math.floor(x0 / rowLen);
          el.style.visibility = 'visible';
          el.style.transform = `translate(${f2(x0 - row * rowLen - DOT_RADIUS)}px, ${row * CELL_H + CELL_H / 2 - DOT_RADIUS}px)`;
          el.style.clipPath = `circle(${f2(DOT_RADIUS * p)}px at 50% 50%)`;
        });

        for (let di = dots.length; di < m.dotEls.length; di++) {
          m.dotEls[di].style.visibility = 'hidden';
        }
      });
    };

    const tick = (now: number) => {
      const dt = lastTs ? Math.min((now - lastTs) / 1000, 1 / 30) : 1 / 60;
      lastTs = now;
      clock += dt;

      stepSpring(heightSpring, dt);
      titleRoller.frame(dt);
      sumRoller.frame(dt);
      chipRoller.frame(dt);

      for (let i = liveMonths.length - 1; i >= 0; i--) {
        const m = liveMonths[i];
        stepSpring(m.x, dt);
        stepSpring(m.alpha, dt);
        if (m.leaving && isSpringSettled(m.alpha, 0.01, 0.05) && m.alpha.x < 0.02) {
          m.el.remove();
          liveMonths.splice(i, 1);
        }
      }

      for (let i = bands.length - 1; i >= 0; i--) {
        if (!bands[i].live && fadeDone(bands[i].f) && fadeVal(bands[i].f) < 0.002) {
          bands.splice(i, 1);
        }
      }
      for (let i = dots.length - 1; i >= 0; i--) {
        if (dots[i].role === null && fadeDone(dots[i].f)) {
          dots.splice(i, 1);
        }
      }

      renderFrame();

      const allSettled =
        isSpringSettled(heightSpring) &&
        titleRoller.isSettled() &&
        sumRoller.isSettled() &&
        chipRoller.isSettled() &&
        fadeDone(chipFade) &&
        liveMonths.every(m => !m.leaving && isSpringSettled(m.x) && isSpringSettled(m.alpha)) &&
        bands.every(bItem => fadeDone(bItem.f)) &&
        dots.every(dItem => fadeDone(dItem.f));

      if (allSettled) {
        rafId = null;
        lastTs = 0;
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    function wake() {
      if (rafId === null) {
        lastTs = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    }

    // Mount initial month + initial selection
    activeMonth = buildMonth(curYear, curMonth);
    liveMonths.push(activeMonth);
    titleRoller.put(`${activeMonth.desc.name} ${activeMonth.desc.year}`);
    if (a !== null) setDot('a', a);
    if (b !== null) {
      setDot('b', b);
      commitBand();
    }
    syncTexts(false);
    updateNavDisabled();
    renderFrame();

    const ro = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
          liveMonths.forEach(placeMonth);
          renderFrame();
        })
      : null;
    ro?.observe(view);

    controllerRef.current = {
      goMonth,
      clear: () => clearSelection(true),
      syncExternal(startIso: string | null, endIso: string | null) {
        const nextA = isoToEpochDay(startIso);
        const nextB = isoToEpochDay(endIso);
        if (nextA === a && nextB === b) return;
        // A filter reads a range with no end yet as its first day. That is not the end being chosen.
        if (mode === 'end' && nextA === a && nextB === a) return;
        a = nextA;
        b = nextB;
        hover = null;
        mode = a === null ? 'idle' : b === null ? 'end' : 'done';
        if (a === null) {
          killBand();
          setDot('a', null);
          setDot('b', null);
        } else {
          setDot('a', a);
          setDot('b', b);
          if (b !== null) commitBand();
          else killBand();
        }
        syncTexts(false);
      },
    };

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro?.disconnect();
      view.removeEventListener('pointerdown', onPointerDown);
      view.removeEventListener('pointermove', onPointerMove);
      view.removeEventListener('pointerleave', onPointerLeave);
      view.removeEventListener('pointerup', onPointerUp);
      view.removeEventListener('pointercancel', onPointerUp);
      liveMonths.forEach(m => m.el.remove());
      controllerRef.current = null;
    };
    // Mount once; external value changes sync via controllerRef below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    controllerRef.current?.syncExternal(value.start, value.end);
  }, [value.start, value.end]);

  return (
    <div className={cn('drp-root', className)}>
      <div className="drp-head">
        <span className="drp-title drp-roll" ref={titleRef} aria-live="polite" />
        <div className="drp-nav">
          <button
            type="button"
            className="drp-arrow t-press"
            aria-label="Previous month"
            disabled={navDisabled.prev}
            onClick={() => controllerRef.current?.goMonth(-1)}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="drp-arrow t-press"
            aria-label="Next month"
            disabled={navDisabled.next}
            onClick={() => controllerRef.current?.goMonth(1)}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="drp-week" aria-hidden="true">
        <span>Mon</span>
        <span>Tue</span>
        <span>Wed</span>
        <span>Thu</span>
        <span>Fri</span>
        <span>Sat</span>
        <span>Sun</span>
      </div>

      <div
        className="drp-view"
        ref={viewRef}
        role="grid"
        aria-label={ariaLabel}
      />

      <div className="drp-foot">
        <span className="drp-sum drp-roll" ref={sumRef} />
        <div className="drp-foot-end">
          <span className="drp-chip" ref={chipRef}>
            <span className="drp-roll" ref={chipTextRef} />
          </span>
          {hasSelection && (
            <button
              type="button"
              onClick={() => controllerRef.current?.clear()}
              aria-label="Clear selected dates"
              className="inline-flex h-7 w-7 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <p className="sr-only" ref={srRef} role="status" />
    </div>
  );
}
