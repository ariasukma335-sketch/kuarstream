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

const EXPANDED_W = 164;
const SLOT_H = 44;
const TRACK_PAD = 4;

type DragAxis = 'none' | 'x' | 'y';

export function FloatingSideNav({
  activeTab = 'beranda',
  contentMode = 'anime',
  onNavigate,
}: FloatingSideNavProps) {
  const isManga = contentMode === 'manga';

  const activeIdx = Math.max(
    0,
    NAV_ITEMS.findIndex((item) => item.id === activeTab),
  );

  const [collapsedW, setCollapsedW] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth >= 640 ? 52 : 48,
  );
  const [expanded, setExpanded] = useState(false);

  // Direct DOM refs for zero-React-rerender 60/120fps dragging on mobile WebView
  const asideRef = useRef<HTMLElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  const navTrackRef = useRef<HTMLElement | null>(null);
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const trail1Ref = useRef<HTMLSpanElement | null>(null);
  const trail2Ref = useRef<HTMLSpanElement | null>(null);
  const labelRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const iconBtnRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Mutable gesture refs (no React state churn per move frame)
  const pointerDownRef = useRef(false);
  const pointerIdRef = useRef<number | null>(null);
  const axisRef = useRef<DragAxis>('none');
  const didDragRef = useRef(false);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const lastYRef = useRef(0);
  const lastTimeRef = useRef(0);
  const startProgressRef = useRef(0);
  const progressRef = useRef(0);
  const floatIdxRef = useRef(activeIdx);
  const lastPreviewIdxRef = useRef(activeIdx);
  const velocityRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const velTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const clickGuardTimerRef = useRef<number | null>(null);
  const collapsedWRef = useRef(collapsedW);
  const expandedRef = useRef(expanded);

  collapsedWRef.current = collapsedW;
  expandedRef.current = expanded;

  const cancelTimers = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (velTimerRef.current !== null) {
      window.clearTimeout(velTimerRef.current);
      velTimerRef.current = null;
    }
  }, []);

  const applyRailProgress = useCallback((p: number, immediate: boolean) => {
    const clamped = Math.max(0, Math.min(1, p));
    progressRef.current = clamped;
    const cW = collapsedWRef.current;
    const rail = railRef.current;
    if (rail) {
      rail.style.transition = immediate ? 'none' : 'width 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      rail.style.width = `${Math.round(cW + clamped * (EXPANDED_W - cW))}px`;
    }
    const labelOpacity = Math.max(0, Math.min(1, (clamped - 0.18) / 0.65));
    const shiftX = (1 - labelOpacity) * -6;
    for (const el of labelRefs.current) {
      if (!el) continue;
      el.style.transition = immediate
        ? 'none'
        : 'opacity 160ms ease-out, transform 200ms cubic-bezier(0.22, 1, 0.36, 1)';
      el.style.opacity = String(labelOpacity);
      el.style.transform = `translate3d(${shiftX}px, 0, 0)`;
    }
  }, []);

  const applyBubbleVisual = useCallback(
    (floatIdx: number, vel: number, dragging: boolean, pulse = false) => {
      const clamped = Math.max(0, Math.min(NAV_ITEMS.length - 1, floatIdx));
      floatIdxRef.current = clamped;
      const speed = Math.min(1, Math.abs(vel));
      const dir = vel >= 0 ? 1 : -1;
      const scaleX = dragging ? 1.1 - speed * 0.08 : pulse ? 1.06 : 1;
      const scaleY = dragging ? 1.08 + speed * 0.16 : pulse ? 0.93 : 1;
      const skewY = dragging ? -vel * 3.5 : 0;

      const bubble = bubbleRef.current;
      if (bubble) {
        bubble.style.transition = dragging
          ? 'none'
          : 'transform 260ms cubic-bezier(0.34, 1.4, 0.64, 1)';
        bubble.style.transform = `translate3d(0, ${(clamped * SLOT_H).toFixed(2)}px, 0) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)}) skewY(${skewY.toFixed(2)}deg)`;
        bubble.style.borderColor = dragging ? 'rgba(255,255,255,0.78)' : 'rgba(255,255,255,0.52)';
      }

      const iconColCenter = (collapsedWRef.current - TRACK_PAD * 2) / 2 + TRACK_PAD;
      const trail1 = trail1Ref.current;
      const trail2 = trail2Ref.current;
      if (trail1) {
        if (dragging && speed > 0.06) {
          trail1.style.opacity = String(Math.max(0.28, speed * 0.85));
          trail1.style.transform = `translate3d(${iconColCenter}px, ${(TRACK_PAD + (clamped + 0.5) * SLOT_H - dir * (22 + speed * 10)).toFixed(1)}px, 0) translate(-50%, -50%) scale(${(0.7 + speed * 0.35).toFixed(2)})`;
        } else {
          trail1.style.opacity = '0';
        }
      }
      if (trail2) {
        if (dragging && speed > 0.12) {
          trail2.style.opacity = String(Math.max(0.18, speed * 0.68));
          trail2.style.transform = `translate3d(${iconColCenter + 6}px, ${(TRACK_PAD + (clamped + 0.5) * SLOT_H - dir * (34 + speed * 13)).toFixed(1)}px, 0) translate(-50%, -50%) scale(${(0.55 + speed * 0.35).toFixed(2)})`;
        } else {
          trail2.style.opacity = '0';
        }
      }

      const previewIdx = Math.round(clamped);
      if (previewIdx !== lastPreviewIdxRef.current) {
        lastPreviewIdxRef.current = previewIdx;
        const activeColor = isManga ? '#38bdf8' : '#fb923c';
        iconBtnRefs.current.forEach((btn, idx) => {
          if (!btn) return;
          btn.style.color = idx === previewIdx ? activeColor : '';
        });
      }
    },
    [isManga],
  );

  const clearInlineIconColors = useCallback(() => {
    for (const btn of iconBtnRefs.current) {
      if (btn) btn.style.color = '';
    }
  }, []);

  const triggerPop = useCallback(() => {
    applyBubbleVisual(floatIdxRef.current, 0, false, true);
    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = window.setTimeout(() => {
      pulseTimerRef.current = null;
      if (axisRef.current !== 'y') {
        applyBubbleVisual(floatIdxRef.current, 0, false, false);
      }
    }, 150);
  }, [applyBubbleVisual]);

  const computeFloatIndex = useCallback((clientY: number): number => {
    const el = navTrackRef.current;
    if (!el) return floatIdxRef.current;
    const rect = el.getBoundingClientRect();
    const innerH = Math.max(1, rect.height - TRACK_PAD * 2);
    const relY = Math.max(0, Math.min(innerH, clientY - rect.top - TRACK_PAD));
    const slotH = innerH / NAV_ITEMS.length;
    const raw = relY / slotH - 0.5;
    return Math.max(0, Math.min(NAV_ITEMS.length - 1, raw));
  }, []);

  useEffect(() => {
    const onResize = () => {
      const nextW = window.innerWidth >= 640 ? 52 : 48;
      setCollapsedW(nextW);
      collapsedWRef.current = nextW;
      applyRailProgress(expandedRef.current ? 1 : 0, true);
    };
    window.addEventListener('resize', onResize, {passive: true});
    return () => window.removeEventListener('resize', onResize);
  }, [applyRailProgress]);

  useEffect(() => {
    setExpanded(false);
    expandedRef.current = false;
    applyRailProgress(0, false);
    lastPreviewIdxRef.current = activeIdx;
    clearInlineIconColors();
    applyBubbleVisual(activeIdx, 0, false, false);
  }, [activeTab, activeIdx, applyRailProgress, applyBubbleVisual, clearInlineIconColors]);

  useEffect(() => {
    applyRailProgress(expanded ? 1 : 0, false);
  }, [expanded, applyRailProgress]);

  useEffect(() => {
    return () => {
      cancelTimers();
      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
      if (clickGuardTimerRef.current !== null) window.clearTimeout(clickGuardTimerRef.current);
    };
  }, [cancelTimers]);

  const armClickGuard = useCallback(() => {
    didDragRef.current = true;
    if (clickGuardTimerRef.current !== null) window.clearTimeout(clickGuardTimerRef.current);
    clickGuardTimerRef.current = window.setTimeout(() => {
      didDragRef.current = false;
      clickGuardTimerRef.current = null;
    }, 120);
  }, []);

  const finishGesture = useCallback(
    (clientX: number, clientY: number, canceled: boolean) => {
      if (!pointerDownRef.current) return;
      const axis = axisRef.current;
      const pid = pointerIdRef.current;

      cancelTimers();
      pointerDownRef.current = false;
      pointerIdRef.current = null;
      axisRef.current = 'none';
      velocityRef.current = 0;

      if (pid !== null && asideRef.current) {
        try {
          asideRef.current.releasePointerCapture(pid);
        } catch {
          // Ignore if already released
        }
      }

      if (canceled || axis === 'none') {
        clearInlineIconColors();
        if (canceled) {
          applyRailProgress(expandedRef.current ? 1 : 0, false);
          applyBubbleVisual(activeIdx, 0, false, false);
        }
        return;
      }

      armClickGuard();

      if (axis === 'x') {
        const dx = clientX - startXRef.current;
        const p = progressRef.current;
        let nextExpanded = expandedRef.current;
        if (dx > 20) nextExpanded = true;
        else if (dx < -20) nextExpanded = false;
        else nextExpanded = p >= 0.42;
        expandedRef.current = nextExpanded;
        setExpanded(nextExpanded);
        applyRailProgress(nextExpanded ? 1 : 0, false);
      } else if (axis === 'y') {
        const targetIdx = Math.max(
          0,
          Math.min(NAV_ITEMS.length - 1, Math.round(computeFloatIndex(clientY))),
        );
        clearInlineIconColors();
        applyBubbleVisual(targetIdx, 0, false, true);
        const targetTab = NAV_ITEMS[targetIdx];
        if (targetTab && targetTab.id !== activeTab) {
          onNavigate({name: 'tabs', tab: targetTab.id});
        }
      }
    },
    [
      activeIdx,
      activeTab,
      applyBubbleVisual,
      applyRailProgress,
      armClickGuard,
      cancelTimers,
      clearInlineIconColors,
      computeFloatIndex,
      onNavigate,
    ],
  );

  // Use native touch-friendly pointer listeners on window while dragging for zero lost moves
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!pointerDownRef.current || pointerIdRef.current !== e.pointerId) return;
      const dx = e.clientX - startXRef.current;
      const dy = e.clientY - startYRef.current;

      if (axisRef.current === 'none') {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        const nextAxis: DragAxis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        axisRef.current = nextAxis;
        if (asideRef.current) {
          try {
            asideRef.current.setPointerCapture(e.pointerId);
          } catch {
            // Window listener still tracks all moves even without capture
          }
        }
      }

      if (axisRef.current === 'x') {
        const span = Math.max(1, EXPANDED_W - collapsedWRef.current);
        const nextP = startProgressRef.current + dx / span;
        if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = null;
          if (axisRef.current === 'x') applyRailProgress(nextP, true);
        });
      } else if (axisRef.current === 'y') {
        const now = performance.now();
        const dt = Math.max(8, now - lastTimeRef.current);
        const step = e.clientY - lastYRef.current;
        velocityRef.current = Math.max(-1.4, Math.min(1.4, (step / dt) * 1.25));
        lastYRef.current = e.clientY;
        lastTimeRef.current = now;
        const clientY = e.clientY;
        if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = null;
          if (axisRef.current === 'y') {
            applyBubbleVisual(computeFloatIndex(clientY), velocityRef.current, true, false);
          }
        });
        if (velTimerRef.current !== null) window.clearTimeout(velTimerRef.current);
        velTimerRef.current = window.setTimeout(() => {
          velTimerRef.current = null;
          velocityRef.current = 0;
          if (axisRef.current === 'y') {
            applyBubbleVisual(floatIdxRef.current, 0, true, false);
          }
        }, 90);
      }
    };

    const onUp = (e: PointerEvent) => {
      if (!pointerDownRef.current || pointerIdRef.current !== e.pointerId) return;
      finishGesture(e.clientX, e.clientY, false);
    };

    const onCancel = (e: PointerEvent) => {
      if (!pointerDownRef.current || pointerIdRef.current !== e.pointerId) return;
      finishGesture(e.clientX, e.clientY, true);
    };

    window.addEventListener('pointermove', onMove, {passive: true});
    window.addEventListener('pointerup', onUp, {passive: true});
    window.addEventListener('pointercancel', onCancel, {passive: true});
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, [applyBubbleVisual, applyRailProgress, computeFloatIndex, finishGesture]);

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (clickGuardTimerRef.current !== null) {
      window.clearTimeout(clickGuardTimerRef.current);
      clickGuardTimerRef.current = null;
    }
    pointerDownRef.current = true;
    pointerIdRef.current = e.pointerId;
    axisRef.current = 'none';
    didDragRef.current = false;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    lastYRef.current = e.clientY;
    lastTimeRef.current = performance.now();
    startProgressRef.current = expandedRef.current ? 1 : 0;
    velocityRef.current = 0;
  };

  const handleItemClick = (id: PrimaryTab) => {
    if (didDragRef.current) return;
    const idx = NAV_ITEMS.findIndex((i) => i.id === id);
    if (idx >= 0) {
      floatIdxRef.current = idx;
      triggerPop();
    }
    setExpanded(false);
    expandedRef.current = false;
    applyRailProgress(0, false);
    if (id !== activeTab) {
      onNavigate({name: 'tabs', tab: id});
    }
  };

  const handleSearchClick = () => {
    if (didDragRef.current) return;
    setExpanded(false);
    expandedRef.current = false;
    applyRailProgress(0, false);
    onNavigate({name: isManga ? 'manga-search' : 'search'});
  };

  const handleToggleExpand = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (didDragRef.current) return;
    const next = !expandedRef.current;
    expandedRef.current = next;
    setExpanded(next);
    applyRailProgress(next ? 1 : 0, false);
  };

  const iconColW = collapsedW - TRACK_PAD * 2;
  const railLeft = collapsedW >= 52 ? '0.75rem' : '0.5rem';
  const accentText = isManga ? 'text-sky-400' : 'text-orange-400';

  return (
    <>
      {expanded && (
        <button
          type="button"
          aria-label="Tutup menu samping"
          onClick={() => {
            expandedRef.current = false;
            setExpanded(false);
            applyRailProgress(0, false);
          }}
          className="fixed inset-0 z-30 bg-black/30"
        />
      )}

      <aside
        ref={asideRef}
        aria-label="Navigasi Samping"
        onPointerDown={handlePointerDown}
        style={{
          left: `calc(${railLeft} + env(safe-area-inset-left, 0px))`,
          touchAction: 'none',
        }}
        className="fixed top-1/2 z-40 flex -translate-y-1/2 items-center select-none"
      >
        {/* Rail container: width driven directly via ref during drag for zero-rerender smoothness */}
        <div
          ref={railRef}
          style={{
            width: `${collapsedW}px`,
            touchAction: 'none',
          }}
          className="liquid-glass-pill relative overflow-hidden rounded-[26px] py-1"
        >
          <nav
            ref={navTrackRef}
            aria-label="Menu Utama"
            className="relative flex flex-col px-1"
            style={{
              paddingTop: `${TRACK_PAD}px`,
              paddingBottom: `${TRACK_PAD}px`,
              touchAction: 'none',
            }}
          >
            {/* Pre-mounted trailing micro-bubbles (visibility toggled via opacity ref, zero mount jitter) */}
            <span
              ref={trail1Ref}
              aria-hidden="true"
              style={{
                width: '12px',
                height: '12px',
                left: 0,
                top: 0,
                opacity: 0,
              }}
              className={`pointer-events-none absolute z-[1] rounded-full border border-white/65 ${
                isManga
                  ? 'bg-[radial-gradient(circle_at_30%_28%,rgba(255,255,255,0.9),rgba(255,255,255,0.18)_62%,rgba(56,189,248,0.28))]'
                  : 'bg-[radial-gradient(circle_at_30%_28%,rgba(255,255,255,0.9),rgba(255,255,255,0.18)_62%,rgba(249,115,22,0.28))]'
              }`}
            />
            <span
              ref={trail2Ref}
              aria-hidden="true"
              style={{
                width: '8px',
                height: '8px',
                left: 0,
                top: 0,
                opacity: 0,
              }}
              className="pointer-events-none absolute z-[1] rounded-full border border-white/55 bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.88),rgba(56,189,248,0.24)_75%)]"
            />

            {/* Elastic Liquid Glass Bubble Lens */}
            <div
              ref={bubbleRef}
              aria-hidden="true"
              style={{
                height: `${SLOT_H}px`,
                left: `${TRACK_PAD}px`,
                right: `${TRACK_PAD}px`,
                top: `${TRACK_PAD}px`,
                transform: `translate3d(0, ${activeIdx * SLOT_H}px, 0)`,
              }}
              className={`pointer-events-none absolute z-[2] rounded-full border border-white/50 ${
                isManga
                  ? 'bg-[radial-gradient(120%_95%_at_30%_16%,rgba(255,255,255,0.38)_0%,rgba(255,255,255,0.1)_50%,rgba(56,189,248,0.24)_100%)] shadow-[inset_0_1.5px_2px_rgba(255,255,255,0.75)]'
                  : 'bg-[radial-gradient(120%_95%_at_30%_16%,rgba(255,255,255,0.38)_0%,rgba(255,255,255,0.1)_50%,rgba(249,115,22,0.22)_100%)] shadow-[inset_0_1.5px_2px_rgba(255,255,255,0.75)]'
              }`}
            >
              <span className="absolute left-[18%] right-[18%] top-[12%] h-[28%] rounded-full bg-gradient-to-b from-white/80 to-transparent opacity-80" />
              <span className="absolute right-[20%] top-[24%] h-1.5 w-1.5 rounded-full bg-white/85 opacity-75" />
            </div>

            {NAV_ITEMS.map(({id, label, Icon}, idx) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  ref={(el) => {
                    iconBtnRefs.current[idx] = el;
                  }}
                  type="button"
                  aria-label={label}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => handleItemClick(id)}
                  style={{height: `${SLOT_H}px`, touchAction: 'none'}}
                  className={`relative z-10 flex w-full items-center overflow-hidden rounded-[20px] transition-colors duration-150 ${
                    isActive ? accentText : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <span
                    style={{width: `${iconColW}px`}}
                    className="flex h-full shrink-0 items-center justify-center"
                  >
                    <Icon
                      className={`h-[19px] w-[19px] transition-transform duration-150 ${
                        isActive ? 'scale-110 stroke-[2.3]' : 'stroke-[1.85]'
                      }`}
                    />
                  </span>
                  <span
                    ref={(el) => {
                      labelRefs.current[idx] = el;
                    }}
                    style={{opacity: 0, transform: 'translate3d(-6px, 0, 0)'}}
                    className="whitespace-nowrap pr-3 text-[13px] font-semibold tracking-tight text-white"
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </nav>

          <div className="mx-3 my-1 h-px bg-white/12" />

          <div className="px-1 pb-1">
            <button
              type="button"
              aria-label={isManga ? 'Cari Manga' : 'Cari Anime'}
              onClick={handleSearchClick}
              style={{height: `${SLOT_H}px`, touchAction: 'none'}}
              className="flex w-full items-center overflow-hidden rounded-[20px] text-zinc-200 transition-colors duration-150 hover:bg-white/[0.08] hover:text-white"
            >
              <span
                style={{width: `${iconColW}px`}}
                className="flex h-full shrink-0 items-center justify-center"
              >
                <Search className={`h-[18px] w-[18px] ${accentText}`} />
              </span>
              <span
                ref={(el) => {
                  labelRefs.current[NAV_ITEMS.length] = el;
                }}
                style={{opacity: 0, transform: 'translate3d(-6px, 0, 0)'}}
                className="whitespace-nowrap pr-3 text-[13px] font-semibold tracking-tight text-zinc-100"
              >
                {isManga ? 'Cari Manga' : 'Cari Anime'}
              </span>
            </button>
          </div>
        </div>

        {/* Edge grip pill: supports both tap AND swipe left/right */}
        <button
          type="button"
          onClick={handleToggleExpand}
          aria-label={expanded ? 'Ciutkan menu' : 'Buka nama menu'}
          style={{touchAction: 'none'}}
          className="-ml-1 flex h-12 w-5 shrink-0 items-center justify-center rounded-r-xl border border-l-0 border-white/20 bg-[#12121D]/95 text-zinc-300 shadow-[2px_0_8px_rgba(0,0,0,0.4)] hover:text-white active:scale-95"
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
