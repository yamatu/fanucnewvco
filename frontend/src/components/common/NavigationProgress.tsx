"use client";

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

const PREFETCH_SKIP_PREFIXES = ['/admin', '/api', '/uploads', '/media-thumb', '/logout'];
const MAX_HOVER_PREFETCHES = 48;

function extractInternalHref(el: EventTarget | null): string | null {
  if (!(el instanceof Element)) return null;
  const anchor = el.closest('a[href]') as HTMLAnchorElement | null;
  if (!anchor) return null;
  if (anchor.target && anchor.target !== '_self') return null;
  if (anchor.hasAttribute('download')) return null;

  const raw = anchor.getAttribute('href') || '';
  if (!raw || raw.startsWith('#') || raw.startsWith('mailto:') || raw.startsWith('tel:') || raw.startsWith('javascript:')) {
    return null;
  }

  try {
    const url = new URL(anchor.href, window.location.origin);
    if (url.origin !== window.location.origin) return null;
    if (PREFETCH_SKIP_PREFIXES.some((p) => url.pathname.startsWith(p))) return null;
    return url.pathname + url.search;
  } catch {
    return null;
  }
}

export default function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hideRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefetchedRef = useRef<Set<string>>(new Set());

  const routeKey = `${pathname}?${searchParams?.toString() || ''}`;

  // Complete progress bar smoothly whenever route finishes updating
  useEffect(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (visible) {
      setProgress(100);
      hideRef.current = setTimeout(() => {
        setVisible(false);
        setProgress(0);
      }, 180);
    }
    return () => {
      if (hideRef.current) clearTimeout(hideRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);

  // Listen for internal link clicks (instant progress feedback) & hover-intent prefetching
  useEffect(() => {
    const startBar = () => {
      if (hideRef.current) clearTimeout(hideRef.current);
      if (timerRef.current) clearInterval(timerRef.current);
      setVisible(true);
      setProgress(22);
      timerRef.current = setInterval(() => {
        setProgress((prev) => {
          if (prev >= 86) return prev;
          return prev + Math.max(2, (88 - prev) * 0.18);
        });
      }, 120);
    };

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const href = extractInternalHref(e.target);
      if (!href) return;
      const current = window.location.pathname + window.location.search;
      if (href === current) return;
      startBar();
    };

    const schedulePrefetch = (href: string, delayMs: number) => {
      if (prefetchedRef.current.has(href)) return;
      if (prefetchedRef.current.size >= MAX_HOVER_PREFETCHES) return;
      const current = window.location.pathname + window.location.search;
      if (href === current) return;

      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = setTimeout(() => {
        if (prefetchedRef.current.has(href)) return;
        prefetchedRef.current.add(href);
        try {
          router.prefetch(href);
        } catch {
          // ignore
        }
      }, delayMs);
    };

    const onMouseOver = (e: MouseEvent) => {
      const href = extractInternalHref(e.target);
      if (href) schedulePrefetch(href, 85);
    };

    const onTouchStart = (e: TouchEvent) => {
      const href = extractInternalHref(e.target);
      if (href) schedulePrefetch(href, 0);
    };

    document.addEventListener('click', onClick, true);
    document.addEventListener('mouseover', onMouseOver, { passive: true });
    document.addEventListener('touchstart', onTouchStart, { passive: true });

    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('mouseover', onMouseOver);
      document.removeEventListener('touchstart', onTouchStart);
      if (timerRef.current) clearInterval(timerRef.current);
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
      if (hideRef.current) clearTimeout(hideRef.current);
    };
  }, [router]);

  if (!visible && progress === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[2.5px] bg-transparent"
    >
      <div
        className="h-full bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-400 shadow-[0_0_8px_rgba(245,158,11,0.55)] transition-[width,opacity] duration-150 ease-out"
        style={{
          width: `${Math.min(100, progress)}%`,
          opacity: visible ? 1 : 0,
        }}
      />
    </div>
  );
}
