import {useCallback, useEffect, useRef, useState} from 'react';
import {
  Bookmark,
  ChevronRight,
  Home,
  LayoutGrid,
  MessageCircle,
  Search,
  User,
} from 'lucide-react';
import type {ActiveRoute, PrimaryTab} from '../types/anime';
import type {ContentMode} from '../types/manga';

interface FloatingSideNavProps {
  activeTab?: PrimaryTab;
  contentMode?: ContentMode;
  onNavigate: (route: ActiveRoute) => void;
}

const NAV_ITEMS: Array<{id: PrimaryTab; label: string; Icon: typeof Home}> = [
  {id: 'beranda', label: 'Beranda', Icon: Home},
  {id: 'katalog', label: 'Katalog', Icon: LayoutGrid},
  {id: 'chat', label: 'Chat', Icon: MessageCircle},
  {id: 'koleksi', label: 'Koleksi', Icon: Bookmark},
  {id: 'profil', label: 'Profil', Icon: User},
];

// Fixed geometry for zero-reflow GPU clip-path transitions
const EXPANDED_W = 168;
const SLOT_H = 44;
const TRACK_PAD = 4;

type DragAxis = 'none' | 'x' | 'y';

export function FloatingSideNav({
  activeTab = 'beranda',
  contentMode = 'anime',
  onNavigate,
}: FloatingSideNavProps) {
  const isManga = contentMode === 'manga';
  const navTrackRef = useRef<HTMLDivElement | null>(null);

  const activeIdx = Math.max(
    0,
    NAV_ITEMS.findIndex((item) => item.id === activeTab),
  );

  // Use a responsive collapsed width matching CSS breakpoints (48px mobile, 52px sm+)
  const [collapsedW, setCollapsedW] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth >= 640 ? 52 : 48,
  );
  const [expanded, setExpanded] = useState(false);
  const [expandProgress, setExpandProgress] = useState(0); // 0 = icon only, 1 = icon + label
  const [dragAxis, setDragAxis] = useState<DragAxis>('none');
  const [dragIndexFloat, setDragIndexFloat] = useState<number>(activeIdx);
  const [velocity, setVelocity] = useState(0);
  const [bubblePulse, setBubblePulse] = useState(false);

  const pointerStartX = useRef(0);
  const pointerStartY = useRef(0);
  const lastYRef = useRef(0);
  const lastTimeRef = useRef(0);
  const startExpandProgress = useRef(0);
  const currentExpandProgress = useRef(0);
  const activeAxisRef = useRef<DragAxis>('none');
  const didDragRef = useRef(false);
  const velocityResetTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const pointerDownRef = useRef(false);

  useEffect(() => {
    const onResize = () => {
      setCollapsedW(window.innerWidth >= 640 ? 52 : 48);
    };
    window.addEventListener('resize', onResize, {passive: true});
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (dragAxis !== 'y') {
      setDragIndexFloat(activeIdx);
    }
  }, [activeIdx, dragAxis]);

  useEffect(() => {
    if (dragAxis !== 'x') {
      const target = expanded ? 1 : 0;
      currentExpandProgress.current = target;
      setExpandProgress(target);
    }
  }, [expanded, dragAxis]);

  useEffect(() => {
    return () => {
      if (velocityResetTimerRef.current) window.clearTimeout(velocityResetTimerRef.current);
      if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const triggerBubblePop = useCallback(() => {
    setBubblePulse(true);
    if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = window.setTimeout(() => setBubblePulse(false), 260);
  }, []);

  const computeFloatIndex = useCallback(
    (clientY: number): number => {
      const el = navTrackRef.current;
      if (!el) return activeIdx;
      const rect = el.getBoundingClientRect();
      const innerH = Math.max(1, rect.height - TRACK_PAD * 2);
      const relY = Math.max(0, Math.min(innerH, clientY - rect.top - TRACK_PAD));
      const slotH = innerH / NAV_ITEMS.length;
      const raw = relY / slotH - 0.5;
      return Math.max(0, Math.min(NAV_ITEMS.length - 1, raw));
    },
    [activeIdx],
  );

  const scheduleFrame = (fn: () => void) => {
    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      fn();
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    pointerDownRef.current = true;
    didDragRef.current = false;
    activeAxisRef.current = 'none';
    pointerStartX.current = e.clientX;
    pointerStartY.current = e.clientY;
    lastYRef.current = e.clientY;
    lastTimeRef.current = performance.now();
    setVelocity(0);
    startExpandProgress.current = expanded ? 1 : 0;
    currentExpandProgress.current = startExpandProgress.current;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer events
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!pointerDownRef.current) return;
    const dx = e.clientX - pointerStartX.current;
    const dy = e.clientY - pointerStartY.current;

    if (activeAxisRef.current === 'none') {
      if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return;
      // Lock gesture axis: horizontal expands/collapses labels, vertical slides the liquid glass droplet
      const nextAxis: DragAxis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      activeAxisRef.current = nextAxis;
      didDragRef.current = true;
      setDragAxis(nextAxis);
      if (nextAxis === 'y') {
        const floatIdx = computeFloatIndex(e.clientY);
        setDragIndexFloat(floatIdx);
      }
      return;
    }

    if (activeAxisRef.current === 'x') {
      const span = Math.max(1, EXPANDED_W - collapsedW);
      const next = Math.max(0, Math.min(1, startExpandProgress.current + dx / span));
      currentExpandProgress.current = next;
      scheduleFrame(() => setExpandProgress(next));
      return;
    }

    if (activeAxisRef.current === 'y') {
      const now = performance.now();
      const dt = Math.max(8, now - lastTimeRef.current);
      const dyStep = e.clientY - lastYRef.current;
      const instantVel = Math.max(-1.6, Math.min(1.6, (dyStep / dt) * 1.4));
      lastYRef.current = e.clientY;
      lastTimeRef.current = now;
      const clientY = e.clientY;
      scheduleFrame(() => {
        setVelocity(instantVel);
        setDragIndexFloat(computeFloatIndex(clientY));
      });
      if (velocityResetTimerRef.current) window.clearTimeout(velocityResetTimerRef.current);
      velocityResetTimerRef.current = window.setTimeout(() => setVelocity(0), 90);
    }
  };

  const finishPointer = (e: React.PointerEvent<HTMLElement>) => {
    if (!pointerDownRef.current) return;
    pointerDownRef.current = false;
    const axis = activeAxisRef.current;
    activeAxisRef.current = 'none';

    if (axis === 'x') {
      const dx = e.clientX - pointerStartX.current;
      const p = currentExpandProgress.current;
      let nextExpanded = expanded;
      if (dx > 22) nextExpanded = true;
      else if (dx < -22) nextExpanded = false;
      else nextExpanded = p >= 0.45;
      setDragAxis('none');
      setExpanded(nextExpanded);
      setExpandProgress(nextExpanded ? 1 : 0);
      currentExpandProgress.current = nextExpanded ? 1 : 0;
      return;
    }

    if (axis === 'y') {
      const finalFloat = computeFloatIndex(e.clientY);
      const targetIdx = Math.max(0, Math.min(NAV_ITEMS.length - 1, Math.round(finalFloat)));
      setDragAxis('none');
      setVelocity(0);
      setDragIndexFloat(targetIdx);
      triggerBubblePop();
      const targetTab = NAV_ITEMS[targetIdx];
      if (targetTab && targetTab.id !== activeTab) {
        onNavigate({name: 'tabs', tab: targetTab.id});
      }
      return;
    }

    setDragAxis('none');
  };

  const handleItemClick = (id: PrimaryTab) => {
    if (didDragRef.current) {
      didDragRef.current = false;
      return;
    }
    triggerBubblePop();
    if (expanded) setExpanded(false);
    if (id !== activeTab) {
      onNavigate({name: 'tabs', tab: id});
    }
  };

  const handleSearchClick = () => {
    if (didDragRef.current) {
      didDragRef.current = false;
      return;
    }
    if (expanded) setExpanded(false);
    onNavigate({name: isManga ? 'manga-search' : 'search'});
  };

  const toggleExpand = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (didDragRef.current) {
      didDragRef.current = false;
      return;
    }
    setExpanded((prev) => !prev);
  };

  const isDraggingX = dragAxis === 'x';
  const isDraggingY = dragAxis === 'y';
  const previewIdx = Math.round(dragIndexFloat);
  const clipRightPx = Math.max(0, Math.round((1 - expandProgress) * (EXPANDED_W - collapsedW)));
  const labelOpacity = Math.max(0, Math.min(1, (expandProgress - 0.22) / 0.65));
  const labelShiftX = (1 - labelOpacity) * -8;
  const speed = Math.min(1, Math.abs(velocity));
  const dir = velocity >= 0 ? 1 : -1;
  const bubbleScaleX = isDraggingY ? 1.18 - speed * 0.14 : bubblePulse ? 1.07 : 1;
  const bubbleScaleY = isDraggingY ? 1.12 + speed * 0.22 : bubblePulse ? 0.92 : 1;
  const bubbleSkewY = isDraggingY ? -velocity * 5 : 0;
  const iconColW = collapsedW - TRACK_PAD * 2;
  const railLeft = collapsedW >= 52 ? '0.75rem' : '0.5rem';
  const railHeightTransition = isDraggingX
    ? 'none'
    : 'clip-path 240ms cubic-bezier(0.22, 1, 0.36, 1)';
  const accentText = isManga ? 'text-sky-400' : 'text-orange-400';

  return (
    <>
      {/* Ultra-light dismiss overlay only when drawer is expanded (zero blur) */}
      {expanded && (
        <button
          type="button"
          aria-label="Tutup menu samping"
          onClick={() => setExpanded(false)}
          className="fixed inset-0 z-30 bg-black/30 transition-opacity duration-200"
        />
      )}

      <aside
        aria-label="Navigasi Samping"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        style={{
          left: `calc(${railLeft} + env(safe-area-inset-left, 0px))`,
          width: `${EXPANDED_W}px`,
          contain: 'layout style',
        }}
        className={`fixed top-1/2 z-40 -translate-y-1/2 touch-none select-none ${
          isDraggingX ? 'pointer-events-auto cursor-grabbing' : 'pointer-events-none'
        }`}
      >
        {/* Fixed-width GPU-clipped Liquid Glass rail (zero reflow, zero backdrop-blur) */}
        <div
          style={{
            width: `${EXPANDED_W}px`,
            clipPath: `inset(0px ${clipRightPx}px 0px 0px round 26px)`,
            transition: railHeightTransition,
            willChange: isDraggingX ? 'clip-path' : 'auto',
          }}
          className="liquid-glass-pill pointer-events-auto relative overflow-hidden rounded-[26px] py-1"
        >
          {/* Main vertical nav track */}
          <nav
            ref={navTrackRef}
            aria-label="Menu Utama"
            className="relative flex flex-col px-1"
            style={{paddingTop: `${TRACK_PAD}px`, paddingBottom: `${TRACK_PAD}px`}}
          >
            {/* Trailing micro-bubbles only rendered while dragging vertically */}
            {isDraggingY && (
              <>
                <span
                  aria-hidden="true"
                  style={{
                    width: '13px',
                    height: '13px',
                    left: `${iconColW / 2 + TRACK_PAD}px`,
                    top: `${TRACK_PAD + (dragIndexFloat + 0.5) * SLOT_H - dir * (22 + speed * 12)}px`,
                    opacity: Math.max(0.28, speed * 0.9),
                    transform: `translate(-50%, -50%) scale(${0.7 + speed * 0.45})`,
                  }}
                  className={`pointer-events-none absolute z-[1] rounded-full border border-white/65 shadow-[0_2px_8px_rgba(255,255,255,0.22)] ${
                    isManga
                      ? 'bg-[radial-gradient(circle_at_30%_28%,rgba(255,255,255,0.9),rgba(255,255,255,0.18)_62%,rgba(56,189,248,0.28))]'
                      : 'bg-[radial-gradient(circle_at_30%_28%,rgba(255,255,255,0.9),rgba(255,255,255,0.18)_62%,rgba(249,115,22,0.28))]'
                  }`}
                />
                <span
                  aria-hidden="true"
                  style={{
                    width: '8px',
                    height: '8px',
                    left: `${iconColW / 2 + TRACK_PAD + 7}px`,
                    top: `${TRACK_PAD + (dragIndexFloat + 0.5) * SLOT_H - dir * (35 + speed * 15)}px`,
                    opacity: Math.max(0.18, speed * 0.72),
                    transform: `translate(-50%, -50%) scale(${0.55 + speed * 0.4})`,
                  }}
                  className="pointer-events-none absolute z-[1] rounded-full border border-white/55 bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.88),rgba(56,189,248,0.24)_75%)]"
                />
              </>
            )}

            {/* Elastic Liquid Glass Bubble / Droplet Lens (GPU transform only, zero blur) */}
            <div
              aria-hidden="true"
              style={{
                height: `${SLOT_H}px`,
                width: `${Math.round(iconColW + expandProgress * (EXPANDED_W - collapsedW))}px`,
                left: `${TRACK_PAD}px`,
                top: `${TRACK_PAD}px`,
                transform: `translate3d(0, ${dragIndexFloat * SLOT_H}px, 0) scale(${bubbleScaleX}, ${bubbleScaleY}) skewY(${bubbleSkewY}deg)`,
                transition: isDraggingY
                  ? 'transform 55ms cubic-bezier(0.22, 1, 0.36, 1)'
                  : isDraggingX
                    ? 'none'
                    : 'transform 320ms cubic-bezier(0.34, 1.56, 0.64, 1), width 210ms cubic-bezier(0.22, 1, 0.36, 1)',
                willChange: isDraggingY ? 'transform' : 'auto',
              }}
              className={`pointer-events-none absolute z-[2] rounded-full ${
                isDraggingY
                  ? isManga
                    ? 'border border-white/75 bg-[radial-gradient(120%_95%_at_30%_16%,rgba(255,255,255,0.52)_0%,rgba(255,255,255,0.14)_46%,rgba(56,189,248,0.26)_100%)] shadow-[0_3px_10px_rgba(0,0,0,0.42),inset_0_1.5px_2px_rgba(255,255,255,0.85)]'
                    : 'border border-white/75 bg-[radial-gradient(120%_95%_at_30%_16%,rgba(255,255,255,0.52)_0%,rgba(255,255,255,0.14)_46%,rgba(249,115,22,0.24)_100%)] shadow-[0_3px_10px_rgba(0,0,0,0.42),inset_0_1.5px_2px_rgba(255,255,255,0.85)]'
                  : isManga
                    ? 'border border-white/50 bg-[radial-gradient(120%_95%_at_30%_16%,rgba(255,255,255,0.36)_0%,rgba(255,255,255,0.09)_52%,rgba(56,189,248,0.22)_100%)] shadow-[inset_0_1.5px_2px_rgba(255,255,255,0.72)]'
                    : 'border border-white/50 bg-[radial-gradient(120%_95%_at_30%_16%,rgba(255,255,255,0.36)_0%,rgba(255,255,255,0.09)_52%,rgba(249,115,22,0.2)_100%)] shadow-[inset_0_1.5px_2px_rgba(255,255,255,0.72)]'
              }`}
            >
              {/* Glossy curved bubble reflection highlight */}
              <span
                className={`absolute left-[18%] right-[18%] top-[12%] h-[30%] rounded-full bg-gradient-to-b from-white/80 to-transparent ${
                  isDraggingY ? 'opacity-100' : 'opacity-70'
                }`}
              />
              {/* Tiny specular bubble glint dot */}
              <span
                className={`absolute right-[20%] top-[24%] h-1.5 w-1.5 rounded-full bg-white/85 ${
                  isDraggingY ? 'opacity-100' : 'opacity-65'
                }`}
              />
            </div>

            {NAV_ITEMS.map(({id, label, Icon}, idx) => {
              const isHighlighted = isDraggingY ? previewIdx === idx : activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-label={label}
                  aria-current={activeTab === id ? 'page' : undefined}
                  onClick={() => handleItemClick(id)}
                  style={{height: `${SLOT_H}px`}}
                  className={`relative z-10 flex w-full items-center rounded-[20px] transition-colors duration-150 ${
                    isHighlighted ? accentText : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <span
                    style={{width: `${iconColW}px`}}
                    className="flex h-full shrink-0 items-center justify-center"
                  >
                    <Icon
                      className={`h-[19px] w-[19px] transition-transform duration-150 ${
                        isHighlighted ? 'scale-110 stroke-[2.3]' : 'stroke-[1.85]'
                      }`}
                    />
                  </span>
                  <span
                    aria-hidden={labelOpacity < 0.1}
                    style={{
                      opacity: labelOpacity,
                      transform: `translate3d(${labelShiftX}px, 0, 0)`,
                      transition: isDraggingX
                        ? 'none'
                        : 'opacity 180ms ease-out, transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                    className="whitespace-nowrap pr-3 text-[13px] font-semibold tracking-tight text-white"
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Subtle divider */}
          <div className="mx-3 my-1 h-px bg-white/12" />

          {/* Search action inside the rail */}
          <div className="px-1 pb-1">
            <button
              type="button"
              aria-label={isManga ? 'Cari Manga' : 'Cari Anime'}
              onClick={handleSearchClick}
              style={{height: `${SLOT_H}px`}}
              className="flex w-full items-center rounded-[20px] text-zinc-200 transition-colors duration-150 hover:bg-white/[0.08] hover:text-white"
            >
              <span
                style={{width: `${iconColW}px`}}
                className="flex h-full shrink-0 items-center justify-center"
              >
                <Search className={`h-[18px] w-[18px] ${accentText}`} />
              </span>
              <span
                aria-hidden={labelOpacity < 0.1}
                style={{
                  opacity: labelOpacity,
                  transform: `translate3d(${labelShiftX}px, 0, 0)`,
                  transition: isDraggingX
                    ? 'none'
                    : 'opacity 180ms ease-out, transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className="whitespace-nowrap pr-3 text-[13px] font-semibold tracking-tight text-zinc-100"
              >
                {isManga ? 'Cari Manga' : 'Cari Anime'}
              </span>
            </button>
          </div>
        </div>

        {/* Compact edge grip pill: swipe or tap to reveal/hide menu names */}
        <button
          type="button"
          onClick={toggleExpand}
          aria-label={expanded ? 'Ciutkan menu' : 'Geser atau buka nama menu'}
          style={{
            transform: `translate3d(${Math.round(collapsedW + expandProgress * (EXPANDED_W - collapsedW) - 5)}px, -50%, 0)`,
            transition: isDraggingX
              ? 'none'
              : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
            willChange: isDraggingX ? 'transform' : 'auto',
          }}
          className="pointer-events-auto absolute left-0 top-1/2 flex h-12 w-5 items-center justify-center rounded-r-xl border border-l-0 border-white/20 bg-[#12121D]/95 text-zinc-300 shadow-[2px_0_8px_rgba(0,0,0,0.4)] hover:text-white active:scale-95"
        >
          <ChevronRight
            className={`h-3.5 w-3.5 transition-transform duration-200 ${
              expanded ? 'rotate-180' : ''
            } ${accentText}`}
          />
        </button>
      </aside>
    </>
  );
}
