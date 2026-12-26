import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, LayoutAnimation } from 'react-native';

export const useItemMovement = () => {
  const [movingItems, setMovingItems] = useState<Record<string, Animated.Value>>({});
  const reduceMotion = useRef(false);

  useEffect(() => {
    const update = (enabled: boolean) => { reduceMotion.current = enabled; };
    AccessibilityInfo.isReduceMotionEnabled().then(update);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    return () => sub.remove();
  }, []);

  const animateMovement = useCallback((key: string) => {
    if (reduceMotion.current) return;
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    const progress = new Animated.Value(0);
    setMovingItems(prev => ({ ...prev, [key]: progress }));
    Animated.timing(progress, { toValue: 1, duration: 230, useNativeDriver: true }).start(() => {
      setMovingItems(prev => {
        if (prev[key] !== progress) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
    });
  }, []);

  return { movingItems, animateMovement };
};
