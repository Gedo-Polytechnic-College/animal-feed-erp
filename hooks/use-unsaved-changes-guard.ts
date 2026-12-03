"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * SH-16: warn before leaving a form with unsaved data.
 *
 * Covers tab close/refresh via `beforeunload`, and gives callers a
 * `guardedAction` wrapper to confirm before any in-app action that would
 * discard changes (there's no App Router API to intercept router
 * navigation directly, so each caller wraps the specific actions that
 * navigate away).
 */
export function useUnsavedChangesGuard(isDirty: boolean) {
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const isDirtyRef = useRef(isDirty);

  useEffect(() => {
    isDirtyRef.current = isDirty;
  }, [isDirty]);

  useEffect(() => {
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      if (!isDirtyRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, []);

  const guardedAction = useCallback(
    (action: () => void) => {
      if (isDirtyRef.current) {
        setPendingAction(() => action);
      } else {
        action();
      }
    },
    [],
  );

  const confirmLeave = useCallback(() => {
    pendingAction?.();
    setPendingAction(null);
  }, [pendingAction]);

  const cancelLeave = useCallback(() => setPendingAction(null), []);

  return {
    guardedAction,
    isPromptOpen: pendingAction !== null,
    confirmLeave,
    cancelLeave,
  };
}
