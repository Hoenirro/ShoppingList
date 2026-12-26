// hooks/usePendingChecks.ts
import { useState, useRef, useCallback } from 'react';
import { Animated, Easing } from 'react-native';

interface PendingCheck {
  timerId: ReturnType<typeof setTimeout>;
  progress: Animated.Value;
}

export const usePendingChecks = () => {
  const [pendingChecks, setPendingChecks] = useState<{ [key: string]: PendingCheck }>({});
  const pendingChecksRef = useRef(pendingChecks);
  
  const cancelPendingCheck = useCallback((key: string) => {
    const pending = pendingChecksRef.current[key];
    if (!pending) return false;
    clearTimeout(pending.timerId);
    pending.progress.stopAnimation();
    const next = { ...pendingChecksRef.current };
    delete next[key];
    setPendingChecks(pendingChecksRef.current = next);
    return true;
  }, []);

  const startPendingCheck = useCallback((key: string, duration: number, onComplete: () => void) => {
    if (pendingChecksRef.current[key]) return;
    const progress = new Animated.Value(0);
    const timerId = setTimeout(() => {
      if (cancelPendingCheck(key)) onComplete();
    }, duration);
    setPendingChecks(pendingChecksRef.current = { ...pendingChecksRef.current, [key]: { timerId, progress } });
    Animated.timing(progress, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: false }).start();
  }, [cancelPendingCheck]);

  const clearAllPending = useCallback(() => {
    Object.keys(pendingChecksRef.current).forEach(cancelPendingCheck);
  }, [cancelPendingCheck]);

  return { pendingChecks, startPendingCheck, cancelPendingCheck, clearAllPending };
};
