import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import './hover-tip.css';

const HOVER_DELAY_MS = 420;
const HIDE_DELAY_MS = 60;
const VIEWPORT_GUTTER = 8;
const TOOLTIP_ID = 'serpentboard-hover-tip';

interface HoverTipHostProps {
  children: ReactNode;
}

interface TooltipState {
  target: HTMLElement;
  label: string;
  shortcut: string | null;
  left: number;
  top: number;
  placement: 'above' | 'below';
}

function findTipTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const element = target.closest<HTMLElement>('[data-hover-tip], [data-tip], [title]');
  if (!element) return null;
  const hasDataTip = element.hasAttribute('data-tip');
  const dataTip = element.dataset.tip?.trim() ?? '';
  const title = element.getAttribute('title')?.trim() ?? '';
  const label = hasDataTip
    ? dataTip
    : title || element.dataset.hoverTip?.trim() || '';
  if (label && title && !hasDataTip) element.dataset.hoverTip = label;
  if (element.hasAttribute('title')) element.removeAttribute('title');
  return label ? element : null;
}

function tooltipFor(element: HTMLElement): TooltipState | null {
  const label = element.dataset.hoverTip?.trim();
  if (!label) return null;
  const rect = element.getBoundingClientRect();
  const placement = rect.top > 54 ? 'above' : 'below';
  return {
    target: element,
    label,
    shortcut: element.dataset.hoverTipShortcut?.trim() || null,
    left: rect.left + rect.width / 2,
    top: placement === 'above' ? rect.top - 8 : rect.bottom + 8,
    placement,
  };
}

/**
 * One theme-aware tooltip surface for controls that expose `data-hover-tip`.
 * The host adds no layout node and can wrap the application's existing tree.
 */
export function HoverTipHost({ children }: HoverTipHostProps) {
  const [tip, setTip] = useState<TooltipState | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const hoverTargetRef = useRef<HTMLElement | null>(null);
  const focusTargetRef = useRef<HTMLElement | null>(null);
  const candidateRef = useRef<HTMLElement | null>(null);
  const showTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const clearShowTimer = () => {
      if (showTimerRef.current !== null) {
        window.clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }
    };

    const clearHideTimer = () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };

    const updateCandidate = () => {
      const candidate = hoverTargetRef.current ?? focusTargetRef.current;
      if (candidate === candidateRef.current) return;
      candidateRef.current = candidate;
      clearShowTimer();
      clearHideTimer();
      setTip(null);
      if (!candidate) return;

      showTimerRef.current = window.setTimeout(() => {
        showTimerRef.current = null;
        if (candidateRef.current !== candidate || !candidate.isConnected) return;
        setTip(tooltipFor(candidate));
      }, HOVER_DELAY_MS);
    };

    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const next = findTipTarget(event.target);
      const previous = findTipTarget(event.relatedTarget);
      if (next === previous) return;
      hoverTargetRef.current = next;
      updateCandidate();
    };

    const onPointerOut = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const previous = findTipTarget(event.target);
      const next = findTipTarget(event.relatedTarget);
      if (next === previous) return;
      hoverTargetRef.current = next;
      if (!next && candidateRef.current === previous && focusTargetRef.current) {
        // Keep a keyboard-focus tooltip alive when the pointer leaves its control.
        updateCandidate();
        return;
      }
      if (!next && candidateRef.current === previous) {
        clearShowTimer();
        clearHideTimer();
        hideTimerRef.current = window.setTimeout(() => {
          hideTimerRef.current = null;
          if (hoverTargetRef.current === null && candidateRef.current === previous) {
            candidateRef.current = null;
            setTip(null);
          }
        }, HIDE_DELAY_MS);
        return;
      }
      updateCandidate();
    };

    const onFocusIn = (event: FocusEvent) => {
      focusTargetRef.current = findTipTarget(event.target);
      updateCandidate();
    };

    const onFocusOut = (event: FocusEvent) => {
      const previous = findTipTarget(event.target);
      const next = findTipTarget(event.relatedTarget);
      if (next === previous) return;
      focusTargetRef.current = next;
      updateCandidate();
    };

    const hideForViewportChange = () => {
      clearShowTimer();
      clearHideTimer();
      candidateRef.current = null;
      hoverTargetRef.current = null;
      focusTargetRef.current = null;
      setTip(null);
    };

    document.addEventListener('pointerover', onPointerOver, true);
    document.addEventListener('pointerout', onPointerOut, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);
    window.addEventListener('scroll', hideForViewportChange, true);
    window.addEventListener('resize', hideForViewportChange);

    return () => {
      clearShowTimer();
      clearHideTimer();
      document.removeEventListener('pointerover', onPointerOver, true);
      document.removeEventListener('pointerout', onPointerOut, true);
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('focusout', onFocusOut, true);
      window.removeEventListener('scroll', hideForViewportChange, true);
      window.removeEventListener('resize', hideForViewportChange);
    };
  }, []);

  useLayoutEffect(() => {
    if (!tip || !tooltipRef.current) return;
    const rect = tooltipRef.current.getBoundingClientRect();
    const shift = rect.left < VIEWPORT_GUTTER
      ? VIEWPORT_GUTTER - rect.left
      : rect.right > window.innerWidth - VIEWPORT_GUTTER
        ? window.innerWidth - VIEWPORT_GUTTER - rect.right
        : 0;
    if (shift !== 0) {
      setTip((current) => current && ({ ...current, left: current.left + shift }));
    }
  }, [tip]);

  useEffect(() => {
    if (!tip) return;
    const original = tip.target.getAttribute('aria-describedby');
    const ids = new Set((original ?? '').split(/\s+/).filter(Boolean));
    ids.add(TOOLTIP_ID);
    tip.target.setAttribute('aria-describedby', [...ids].join(' '));
    return () => {
      const current = new Set((tip.target.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean));
      current.delete(TOOLTIP_ID);
      if (current.size > 0) tip.target.setAttribute('aria-describedby', [...current].join(' '));
      else tip.target.removeAttribute('aria-describedby');
    };
  }, [tip]);

  return (
    <>
      {children}
      {tip && typeof document !== 'undefined' && createPortal(
        <div
          className={`sb-hover-tip sb-hover-tip--${tip.placement}`}
          id={TOOLTIP_ID}
          role="tooltip"
          ref={tooltipRef}
          style={{ left: tip.left, top: tip.top }}
        >
          <span>{tip.label}</span>
          {tip.shortcut && <kbd>{tip.shortcut}</kbd>}
        </div>,
        document.body,
      )}
    </>
  );
}
