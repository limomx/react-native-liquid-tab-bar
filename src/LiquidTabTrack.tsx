import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';

export interface LiquidTabItem {
  key: string;
  accessibilityLabel: string;
  disabled?: boolean;
  testID?: string;
}

export interface LiquidTabTrackProps {
  items: readonly LiquidTabItem[];
  /** Optional native material. Omit to use the tint and highlight fallback. */
  renderLens?: (motion: string | undefined) => React.ReactNode;
  selectedIndex: number;
  /** Commit on release. Return false to reject and restore the current tab. */
  onSelect: (index: number) => boolean;
  onTouchDown?: () => void;
  onLongPress?: (index: number) => void;
  renderItem: (
    index: number,
    highlighted: boolean,
    iconScale: Animated.Value | null,
  ) => React.ReactNode;
  dark: boolean;
  accent: string;
  rtl: boolean;
  reducedMotion: boolean;
  opaque: boolean;
  slideDuration?: number;
}

const ITEM_GAP = 4;
const IOS_LIFT = 1.18;
const TAP_LIFT_MS = 116;

export function getTabItemWidth(
  trackWidth: number,
  count: number,
  gap = ITEM_GAP,
) {
  if (trackWidth <= 0 || count <= 0) {
    return 0;
  }
  return Math.max(0, (trackWidth - gap * (count - 1)) / count);
}

export function getTabIndicatorOffset(
  index: number,
  itemWidth: number,
  rtl: boolean,
  gap = ITEM_GAP,
) {
  const offset = Math.max(0, index) * (itemWidth + gap);
  return rtl ? -offset : offset;
}

export default function LiquidTabTrack({
  items,
  selectedIndex,
  onSelect,
  onLongPress,
  onTouchDown,
  renderItem,
  renderLens,
  dark,
  accent,
  rtl,
  reducedMotion,
  opaque,
  slideDuration = 240,
}: LiquidTabTrackProps) {
  const count = items.length;
  const selectTabByIndex = (index: number) => {
    const item = items[index];
    return item && !item.disabled ? onSelect(index) : false;
  };
  const ios = Platform.OS === 'ios';

  // Two spring positions drive translation and stretch independently.
  const hasFluidPhysics =
    typeof Animated.spring === 'function' &&
    typeof Animated.add === 'function' &&
    typeof Animated.subtract === 'function' &&
    typeof Animated.multiply === 'function';

  const progress = useRef(new Animated.Value(selectedIndex)).current;
  const lagProgress = useRef(
    hasFluidPhysics ? new Animated.Value(selectedIndex) : null,
  ).current;
  const swell = useRef(hasFluidPhysics ? new Animated.Value(1) : null).current;
  const iconPop = useRef(
    typeof Animated.spring === 'function' ? new Animated.Value(1) : null,
  ).current;

  // Horizontal impulse is independent of the press lift and the snap position.
  const recoil = useRef(new Animated.Value(1)).current;
  // Keep the brief edge excursion independent of route changes and release.
  const edgeOffset = useRef(new Animated.Value(0)).current;
  const edgeArrival = useRef(0);
  const liftUntil = useRef(0);
  const releaseSpeed = useRef(0);
  const previousIndex = useRef(selectedIndex);
  const scrubbingRef = useRef(false);
  const scrubStartIndexRef = useRef(selectedIndex);
  const pressedIndex = useRef<number | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const visualIndex =
    preview !== null && items[preview] && !items[preview].disabled
      ? preview
      : selectedIndex;
  const [scrubbing, setScrubbing] = useState(false);
  const [trackWidth, setTrackWidth] = useState(0);
  const [trackHeight, setTrackHeight] = useState(0);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);

  const itemWidth = getTabItemWidth(trackWidth, count);
  const maxOffset = getTabIndicatorOffset(count - 1, itemWidth, rtl);
  const outputRange = count > 1 ? [0, maxOffset] : [0, 0];

  const pulseEdge = useCallback(
    (index: number) => {
      if (!ios || reducedMotion || !hasFluidPhysics || count < 2) return;
      edgeOffset.stopAnimation();
      const side = index === 0 ? -1 : index === count - 1 ? 1 : 0;
      edgeArrival.current = 0;
      if (!side) {
        edgeOffset.setValue(0);
        return;
      }
      // Let a fast edge-to-edge tap reach the rim before the release squeeze.
      edgeArrival.current = Date.now() + 168;
      const peak = side * (rtl ? -1 : 1) * Math.min(11, itemWidth * 0.09);
      Animated.sequence([
        Animated.timing(edgeOffset, {
          toValue: peak,
          duration: 168,
          useNativeDriver: true,
        }),
        Animated.spring(edgeOffset, {
          toValue: 0,
          stiffness: 290,
          damping: 23,
          mass: 0.78,
          useNativeDriver: true,
        }),
      ]).start();
    },
    [count, edgeOffset, hasFluidPhysics, ios, itemWidth, reducedMotion, rtl],
  );

  useEffect(() => {
    liftUntil.current = 0;
    edgeOffset.setValue(0);
    return () => edgeOffset.stopAnimation();
  }, [edgeOffset, itemWidth, reducedMotion, rtl]);

  const animatePourTo = useCallback(
    (targetIndex: number, distanceHint?: number, lifting = false) => {
      const velocity = releaseSpeed.current;
      releaseSpeed.current = 0;
      recoil.stopAnimation();
      recoil.setValue(1);
      progress.stopAnimation();
      lagProgress?.stopAnimation();
      swell?.stopAnimation();
      iconPop?.stopAnimation();

      if (reducedMotion) {
        progress.setValue(targetIndex);
        lagProgress?.setValue(targetIndex);
        swell?.setValue(1);
        iconPop?.setValue(1);
        return;
      }

      if (hasFluidPhysics && lagProgress && swell) {
        const dist = Math.max(1, distanceHint ?? 1);
        // A short touch can release in the same frame as press-in. Finish
        // lifting on the native driver while navigation commits immediately.
        const remainingLift = Math.max(0, liftUntil.current - Date.now());
        liftUntil.current = 0;
        if (ios && !lifting) {
          // Give the width its own release phase so the squeeze stays visible
          // even when the finger has already centred the lens on a tab.
          const squeeze = 0.87 - Math.min(0.05, Math.abs(velocity) * 0.035);
          Animated.sequence([
            Animated.timing(recoil, {
              toValue: squeeze,
              delay: Math.max(remainingLift, edgeArrival.current - Date.now()),
              duration: 135,
              useNativeDriver: true,
            }),
            Animated.spring(recoil, {
              toValue: 1,
              stiffness: 235,
              damping: 14,
              mass: 0.82,
              useNativeDriver: true,
            }),
          ]).start();
        }
        Animated.spring(progress, {
          toValue: targetIndex,
          stiffness: ios ? 495 : dist > 1 ? 215 : 245,
          damping: ios ? 31 : dist > 1 ? 21.5 : 22.5,
          mass: 0.82,
          useNativeDriver: true,
        }).start();

        Animated.spring(lagProgress, {
          toValue: targetIndex,
          stiffness: ios ? 250 : dist > 1 ? 112 : 128,
          damping: ios ? 26 : dist > 1 ? 18 : 19.5,
          mass: ios ? 0.82 : 1.08,
          useNativeDriver: true,
        }).start();

        const lift = (duration: number) =>
          Animated.timing(swell, {
            toValue: IOS_LIFT,
            duration,
            useNativeDriver: true,
          });
        if (ios && lifting) {
          liftUntil.current = Date.now() + TAP_LIFT_MS;
          lift(TAP_LIFT_MS).start();
        } else {
          const settle = Animated.spring(swell, {
            toValue: 1,
            stiffness: ios ? 385 : 240,
            damping: 17,
            mass: 0.85,
            useNativeDriver: true,
          });
          if (remainingLift > 0) {
            Animated.sequence([lift(remainingLift), settle]).start();
          } else {
            settle.start();
          }
        }

        if (iconPop) {
          iconPop.setValue(ios ? 0.97 : 0.9);
          Animated.spring(iconPop, {
            toValue: 1,
            stiffness: ios ? 420 : 300,
            damping: ios ? 29 : 16,
            mass: 0.76,
            useNativeDriver: true,
          }).start();
        }
      } else {
        Animated.timing(progress, {
          toValue: targetIndex,
          duration: slideDuration,
          useNativeDriver: true,
        }).start();
      }
    },
    [
      hasFluidPhysics,
      ios,
      recoil,
      iconPop,
      lagProgress,
      progress,
      reducedMotion,
      swell,
      slideDuration,
    ],
  );

  useEffect(() => {
    const prev = previousIndex.current;
    const distance = Math.abs(selectedIndex - prev);
    previousIndex.current = selectedIndex;

    if (scrubbingRef.current || pressedIndex.current !== null) {
      return;
    }

    if (distance === 0) {
      recoil.setValue(1);
      progress.stopAnimation();
      lagProgress?.stopAnimation();
      progress.setValue(selectedIndex);
      lagProgress?.setValue(selectedIndex);
      swell?.setValue(1);
      iconPop?.setValue(1);
      return;
    }

    animatePourTo(selectedIndex, distance);

    return () => {
      progress.stopAnimation();
      lagProgress?.stopAnimation();
      swell?.stopAnimation();
      recoil.stopAnimation();
      iconPop?.stopAnimation();
    };
  }, [
    animatePourTo,
    iconPop,
    lagProgress,
    progress,
    recoil,
    selectedIndex,
    swell,
  ]);

  const panStateRef = useRef({
    count,
    itemWidth,
    rtl,
    selectedIndex,
    selectTabByIndex,
    onTouchDown,
    animatePourTo,
  });
  panStateRef.current = {
    count,
    itemWidth,
    rtl,
    selectedIndex,
    selectTabByIndex,
    onTouchDown,
    animatePourTo,
  };

  const panResponder = useMemo(() => {
    if (
      (reducedMotion && !ios) ||
      !hasFluidPhysics ||
      !lagProgress ||
      !swell ||
      typeof PanResponder?.create !== 'function'
    ) {
      return null;
    }
    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: (_, gesture) =>
        panStateRef.current.itemWidth > 0 &&
        panStateRef.current.count > 1 &&
        Math.abs(gesture.dx) > 5 &&
        Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.2,
      onPanResponderGrant: () => {
        const s = panStateRef.current;
        progress.stopAnimation();
        lagProgress.stopAnimation();
        recoil.setValue(1);
        if (pressedIndex.current === null) s.onTouchDown?.();
        liftUntil.current = 0;
        edgeArrival.current = 0;
        edgeOffset.setValue(0);
        scrubbingRef.current = true;
        scrubStartIndexRef.current = pressedIndex.current ?? s.selectedIndex;
        pressedIndex.current = null;
        setScrubbing(true);
        if (reducedMotion) return;
        Animated.spring(swell, {
          toValue: ios ? IOS_LIFT : 1.055,
          stiffness: ios ? 420 : 280,
          damping: ios ? 31 : 18,
          mass: 0.75,
          useNativeDriver: true,
        }).start();
      },
      onPanResponderMove: (_, gesture) => {
        const s = panStateRef.current;
        const step = s.itemWidth + ITEM_GAP;
        if (step <= 0) {
          return;
        }
        const signedDx = s.rtl ? -gesture.dx : gesture.dx;
        const rawIndex = scrubStartIndexRef.current + signedDx / step;
        const clamped = Math.max(0, Math.min(s.count - 1, rawIndex));
        // Dragging is a preview only. Do not mount intermediate tabs.
        setPreview(Math.round(clamped));
        if (reducedMotion) return;
        progress.setValue(clamped);
        if (ios) {
          // Limit the trailing edge to a small fraction of one tab, even if
          // the finger crosses the whole bar before a spring has settled.
          const speed = (gesture.vx || 0) * (s.rtl ? -1 : 1);
          const tail = Math.max(-0.14, Math.min(0.14, speed * 0.13));
          lagProgress.setValue(
            Math.max(0, Math.min(s.count - 1, clamped - tail)),
          );
          return;
        }
        Animated.spring(lagProgress, {
          toValue: clamped,
          stiffness: 150,
          damping: 19,
          mass: 0.95,
          useNativeDriver: true,
        }).start();
      },
      onPanResponderRelease: (_, gesture) => {
        const s = panStateRef.current;
        const step = Math.max(1, s.itemWidth + ITEM_GAP);
        const signedDx = s.rtl ? -gesture.dx : gesture.dx;
        const rawIndex = scrubStartIndexRef.current + signedDx / step;
        const target = Math.max(0, Math.min(s.count - 1, Math.round(rawIndex)));
        scrubbingRef.current = false;
        setScrubbing(false);
        setPreview(null);
        releaseSpeed.current = gesture.vx || 0;
        if (target === s.selectedIndex || !s.selectTabByIndex(target)) {
          s.animatePourTo(s.selectedIndex, 1);
        }
      },
      onPanResponderTerminate: () => {
        const s = panStateRef.current;
        scrubbingRef.current = false;
        setScrubbing(false);
        setPreview(null);
        s.animatePourTo(s.selectedIndex, 1);
      },
    });
  }, [
    edgeOffset,
    hasFluidPhysics,
    ios,
    lagProgress,
    progress,
    recoil,
    reducedMotion,
    swell,
  ]);

  const indicatorTransforms: Array<Record<string, unknown>> = [];
  if (hasFluidPhysics && lagProgress && swell) {
    const centerProgress = Animated.multiply(
      Animated.add(progress, lagProgress),
      0.5,
    );
    const flowDelta = Animated.subtract(progress, lagProgress);
    const position = (ios ? progress : centerProgress).interpolate({
      inputRange: [0, Math.max(count - 1, 1)],
      outputRange,
      extrapolate: ios ? 'clamp' : 'extend',
    });
    indicatorTransforms.push(
      {
        translateX: ios ? Animated.add(position, edgeOffset) : position,
      },
      {
        scaleX: Animated.multiply(
          ios ? recoil : swell,
          flowDelta.interpolate({
            inputRange: [-2, -1, -0.45, 0, 0.45, 1, 2],
            outputRange: ios
              ? [1.075, 1.06, 1.04, 1, 1.04, 1.06, 1.075]
              : [1.46, 1.32, 1.18, 1, 1.18, 1.32, 1.46],
            extrapolate: 'clamp',
          }),
        ),
      },
      {
        scaleY: Animated.multiply(
          ios
            ? swell.interpolate({
                inputRange: [1, IOS_LIFT],
                outputRange: [1, 1.42],
                extrapolate: 'clamp',
              })
            : swell,
          flowDelta.interpolate({
            inputRange: [-2, -1, -0.45, 0, 0.45, 1, 2],
            outputRange: ios
              ? [0.97, 0.98, 0.99, 1, 0.99, 0.98, 0.97]
              : [0.88, 0.91, 0.95, 1, 0.95, 0.91, 0.88],
            extrapolate: 'clamp',
          }),
        ),
      },
    );
  } else {
    indicatorTransforms.push({
      translateX: progress.interpolate({
        inputRange: [0, Math.max(count - 1, 1)],
        outputRange,
      }),
    });
  }

  const pillHeight = Math.max(trackHeight - (ios ? 0 : 8), 0);
  const activeEmphasized = preview !== null || scrubbing;
  // The tint belongs above clear glass so a bright cover cannot wash it out.
  const lensTint = dark
    ? activeEmphasized
      ? 'rgba(0,0,0,0.34)'
      : 'rgba(0,0,0,0.655)'
    : activeEmphasized
    ? 'rgba(24,24,26,0.115)'
    : 'rgba(24,24,26,0.177)';
  const indicatorFill =
    ios && opaque
      ? dark
        ? '#09090A'
        : '#D1D1D4'
      : ios
      ? 'transparent'
      : activeEmphasized
      ? dark
        ? 'rgba(56,189,248,0.36)'
        : 'rgba(14,165,233,0.28)'
      : dark
      ? 'rgba(56,189,248,0.26)'
      : 'rgba(14,165,233,0.20)';
  const indicatorBorder =
    ios && !opaque
      ? activeEmphasized
        ? dark
          ? 'rgba(255,255,255,0.72)'
          : 'rgba(27,66,99,0.36)'
        : 'rgba(100,100,106,0.13)'
      : dark
      ? 'rgba(125,211,252,0.52)'
      : 'rgba(2,132,199,0.44)';

  return (
    <View
      testID="liquid-tab-track"
      collapsable={false}
      style={ios ? styles.iosRow : styles.row}
      {...(panResponder ? panResponder.panHandlers : null)}
      onLayout={event => {
        const { width, height } = event.nativeEvent.layout;
        setTrackWidth(width);
        setTrackHeight(height);
      }}>
      <Animated.View
        pointerEvents="none"
        testID="liquid-tab-indicator"
        style={[
          styles.indicator,
          styles.indicatorStart,
          ios && styles.iosIndicator,
          ios && activeEmphasized && styles.raised,
          itemWidth > 0 ? styles.indicatorVisible : styles.indicatorHidden,
          {
            width: itemWidth + (ios ? 4 : 0),
            height: pillHeight + (ios ? 2 : 0),
            backgroundColor: indicatorFill,
            borderColor: indicatorBorder,
            transform: indicatorTransforms as any,
          },
        ]}>
        {ios &&
          !opaque &&
          renderLens?.(
            reducedMotion
              ? undefined
              : activeEmphasized
              ? 'drag-' + visualIndex
              : 'tab-' + selectedIndex,
          )}
        {ios && !opaque && (
          <View
            pointerEvents="none"
            testID="tab-lens-tint"
            style={[styles.lensEdge, { backgroundColor: lensTint }]}
          />
        )}
        {ios && activeEmphasized && !opaque && (
          <View style={styles.lensEdge} pointerEvents="none">
            <LinearGradient
              pointerEvents="none"
              style={StyleSheet.absoluteFill}
              colors={[
                'rgba(255,255,255,0.38)',
                'rgba(52,52,55,0.045)',
                'transparent',
                'transparent',
                'rgba(255,255,255,0.24)',
                'rgba(40,40,44,0.08)',
              ]}
              locations={[0, 0.07, 0.17, 0.83, 0.95, 1]}
            />
          </View>
        )}
        <View
          pointerEvents="none"
          style={[
            styles.indicatorGlint,
            ios && activeEmphasized && styles.indicatorHidden,
            {
              backgroundColor: dark
                ? 'rgba(255,255,255,0.36)'
                : 'rgba(255,255,255,0.96)',
            },
          ]}
        />
      </Animated.View>

      <View testID="liquid-tab-ink" collapsable={false} style={styles.ink}>
        {items.map((item, index) => {
          const selected = visualIndex === index;
          const disabled = !!item.disabled;
          const onPress = () => {
            if (disabled) {
              return;
            }
            if (scrubbingRef.current) return;
            pressedIndex.current = null;
            setPreview(null);
            const accepted = selectTabByIndex(index);
            if (!accepted || index === selectedIndex) {
              animatePourTo(selectedIndex);
            }
          };
          return (
            <Pressable
              key={item.key}
              testID={item.testID}
              accessibilityRole="tab"
              accessibilityLabel={item.accessibilityLabel}
              accessibilityState={{
                selected: selectedIndex === index,
                disabled,
              }}
              disabled={disabled}
              onPress={onPress}
              onLongPress={
                !onLongPress
                  ? undefined
                  : () => {
                      if (!disabled) onLongPress(index);
                    }
              }
              onPressIn={() => {
                if (disabled || scrubbingRef.current) return;
                onTouchDown?.();
                pulseEdge(index);
                pressedIndex.current = index;
                setPreview(index);
                if (reducedMotion || !hasFluidPhysics || !swell) return;
                animatePourTo(index, Math.abs(index - selectedIndex), true);
                if (ios) return;
                Animated.spring(swell, {
                  toValue: 1.04,
                  stiffness: 370,
                  damping: 25,
                  mass: 0.72,
                  useNativeDriver: true,
                }).start();
              }}
              onPressOut={() => {
                // Pressability can send pressOut before press or when the
                // parent takes over a drag. Only unwind an abandoned press.
                if (pressedIndex.current !== index) return;
                requestAnimationFrame(() => {
                  if (pressedIndex.current !== index || scrubbingRef.current)
                    return;
                  pressedIndex.current = null;
                  setPreview(null);
                  animatePourTo(panStateRef.current.selectedIndex);
                });
              }}
              onFocus={() => setFocusedKey(item.key)}
              onBlur={() =>
                setFocusedKey(current =>
                  current === item.key ? null : current,
                )
              }
              style={({ pressed }) => [
                styles.item,
                {
                  opacity: disabled ? 0.48 : pressed && !ios ? 0.88 : 1,
                  transform: [{ scale: selected && !ios ? 1.02 : 1 }],
                },
              ]}>
              {focusedKey === item.key && (
                <View
                  pointerEvents="none"
                  style={[styles.focusRing, { borderColor: accent }]}
                />
              )}
              {renderItem(index, selected, iconPop)}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  indicatorVisible: { opacity: 1 },
  indicatorHidden: { opacity: 0 },
  iosRow: {
    flexDirection: 'row',
    margin: 3,
    minHeight: 56,
  },
  iosIndicator: {
    top: -1,
    start: -2,
    borderRadius: 29,
    borderWidth: StyleSheet.hairlineWidth,
  },
  lensEdge: {
    ...StyleSheet.absoluteFill,
    borderRadius: 29,
    overflow: 'hidden',
  },
  raised: {
    shadowColor: '#0F283E',
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 7,
    shadowOpacity: 0.18,
    overflow: 'visible',
  },
  row: {
    flexDirection: 'row',
    margin: 5,
    minHeight: 56,
  },
  ink: {
    flex: 1,
    flexDirection: 'row',
    gap: ITEM_GAP,
  },
  item: {
    flex: 1,
    minHeight: 48,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 2,
  },
  indicator: {
    position: 'absolute',
    top: 4,
    borderRadius: 26,
    borderWidth: 1,
    overflow: 'hidden',
  },
  indicatorGlint: {
    position: 'absolute',
    top: 0,
    left: 16,
    right: 16,
    height: StyleSheet.hairlineWidth,
  },
  indicatorStart: { start: 0 },
  focusRing: {
    ...StyleSheet.absoluteFill,
    borderRadius: 26,
    borderWidth: 2,
  },
});
