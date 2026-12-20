'use client';

import { useState, useEffect, useCallback } from 'react';
import type React from 'react';

const CHECKED_STYLES: Record<'blue' | 'emerald', { highlighted: string; normal: string }> = {
  blue: {
    highlighted:
      'bg-slate-200/85 dark:bg-slate-700/85 border-blue-400 dark:border-blue-500 ring-2 ring-blue-500/20',
    normal:
      'bg-white dark:bg-slate-900 border-blue-400 dark:border-blue-500 ring-2 ring-blue-500/15',
  },
  emerald: {
    highlighted:
      'bg-slate-200/85 dark:bg-slate-700/85 border-emerald-400 dark:border-emerald-500 ring-2 ring-emerald-500/20',
    normal:
      'bg-white dark:bg-slate-900 border-emerald-400 dark:border-emerald-500 ring-2 ring-emerald-500/15',
  },
};

/** Returns unified light-gray film classes for highlighted order cards. */
export function getOrderCardHighlightClasses(
  isHighlighted: boolean,
  isChecked: boolean,
  checkedAccent: 'blue' | 'emerald'
) {
  const checkedCls = CHECKED_STYLES[checkedAccent];
  const card = isHighlighted
    ? isChecked
      ? checkedCls.highlighted
      : 'bg-slate-200/85 dark:bg-slate-700/85 border-slate-300 dark:border-slate-600/80'
    : isChecked
    ? checkedCls.normal
    : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700';

  const addressBox = isHighlighted
    ? 'bg-slate-100/75 dark:bg-slate-800/75 border-slate-300/80 dark:border-slate-600/70'
    : 'bg-slate-50/90 dark:bg-slate-800/60 border-slate-200/70 dark:border-slate-700/60';

  const divider = isHighlighted
    ? 'border-slate-300/70 dark:border-slate-600/60'
    : 'border-slate-100 dark:border-slate-800/90';

  return { card, addressBox, divider };
}

/**
 * Manages persisted tap-to-highlight order IDs in localStorage so users can
 * mark which order card they are currently viewing across tab switches.
 */
export function useOrderHighlights(storageKey: string) {
  const [highlightedMap, setHighlightedMap] = useState<Record<string, boolean>>({});

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          setHighlightedMap(parsed);
        }
      }
    } catch {
      // Ignore malformed localStorage data
    }
  }, [storageKey]);

  const toggleHighlight = useCallback(
    (orderId: string, e?: React.MouseEvent) => {
      if (e) {
        const target = e.target as HTMLElement;
        if (
          target.closest('button') ||
          target.closest('input') ||
          target.closest('a') ||
          target.closest('select') ||
          target.closest('label')
        ) {
          return;
        }
      }
      setHighlightedMap((prev) => {
        const next = { ...prev };
        if (next[orderId]) {
          delete next[orderId];
        } else {
          next[orderId] = true;
        }
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
        return next;
      });
    },
    [storageKey]
  );

  return { highlightedMap, toggleHighlight };
}
