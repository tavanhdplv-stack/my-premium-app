'use client';

import { useEffect, useRef } from 'react';

interface BackStackEntry {
  id: string;
  onBack: () => void;
}

const stack: BackStackEntry[] = [];
let listenerAttached = false;
let ignoreNextPopCount = 0;
let lastPopHandledByBackStack = false;
let pendingProgrammaticIds: string[] = [];
let flushScheduled = false;
let idCounter = 0;

function markPopHandled() {
  lastPopHandledByBackStack = true;
  queueMicrotask(() => {
    lastPopHandledByBackStack = false;
  });
}

/**
 * Allows top-level tab popstate listeners (e.g. app/page.tsx) to skip tab switching
 * when the current popstate event was already handled by a modal/drill-down back action.
 */
export function wasPopHandledByBackStack(): boolean {
  return lastPopHandledByBackStack;
}

function ensurePopStateListener() {
  if (listenerAttached || typeof window === 'undefined') return;
  listenerAttached = true;

  // Use capture phase so modal/drill-down back handling ALWAYS runs before bubble-phase tab listeners
  window.addEventListener(
    'popstate',
    () => {
      if (ignoreNextPopCount > 0) {
        ignoreNextPopCount -= 1;
        markPopHandled();
        return;
      }

      const top = stack.pop();
      if (top) {
        markPopHandled();
        top.onBack();
      }
    },
    true
  );
}

function scheduleProgrammaticBack(id: string) {
  if (typeof window === 'undefined') return;
  pendingProgrammaticIds.push(id);
  if (flushScheduled) return;
  flushScheduled = true;

  queueMicrotask(() => {
    flushScheduled = false;
    const ids = pendingProgrammaticIds;
    pendingProgrammaticIds = [];
    if (ids.length === 0) return;

    // Only pop history if the current top history entry is actually one of the modals being closed.
    // If a button inside the modal already navigated to another tab (pushState({ tab: 'add' })),
    // window.history.state.__appBackStackId will NOT match — so we must NOT call history.go(-n)!
    const curStateId = window.history.state?.__appBackStackId;
    if (curStateId && ids.includes(curStateId)) {
      ignoreNextPopCount += 1;
      window.history.go(-ids.length);
    }
  });
}

/**
 * Registers an active modal, drawer, or drill-down screen with the browser history stack
 * so pressing the Android / mobile hardware Back button cleanly steps back or closes it
 * instead of leaving the web app or accidentally switching tabs.
 */
export function useBackButton(active: boolean, onBack: () => void) {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active || typeof window === 'undefined') return;

    ensurePopStateListener();

    const id = `app-back-${++idCounter}-${Date.now()}`;
    const entry: BackStackEntry = {
      id,
      onBack: () => onBackRef.current(),
    };

    stack.push(entry);
    try {
      const curStateId = window.history.state?.__appBackStackId;
      const reuseIdx = curStateId ? pendingProgrammaticIds.indexOf(curStateId) : -1;
      if (reuseIdx !== -1) {
        // Another modal/view closed in the same commit — replace its history entry in-place
        // so the browser stack stays 1:1 with the logical back stack (no orphaned entries).
        pendingProgrammaticIds.splice(reuseIdx, 1);
        window.history.replaceState(
          { ...(window.history.state || {}), __appBackStackId: id },
          ''
        );
      } else {
        window.history.pushState(
          { ...(window.history.state || {}), __appBackStackId: id },
          ''
        );
      }
    } catch {
      // Ignore rare browser history restrictions
    }

    return () => {
      const idx = stack.findIndex((item) => item.id === id);
      if (idx !== -1) {
        // Closed programmatically (e.g. X button, backdrop tap, or navigating to another tab),
        // not via hardware back button.
        stack.splice(idx, 1);
        scheduleProgrammaticBack(id);
      }
    };
  }, [active]);
}
