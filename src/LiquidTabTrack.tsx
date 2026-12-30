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
const LIFT = 1.18;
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

// A fixed light source sweeps across the lens as the tabs slide underneath.
function DaylightLens({
  reflection,
  lifted,
}: {
  reflection: Animated.AnimatedInterpolation<number>;
  lifted: boolean;
}) {
  return (
    <View pointerEvents="none" testID="tab-lens-tint" style={styles.lensEdge}>
      <LinearGradient
        style={StyleSheet.absoluteFill}
        colors={[
          'rgba(255,255,255,0.96)',
          'rgba(162,220,255,0.32)',
          'rgba(170,227,255,0.09)',
          'rgba(177,226,255,0.05)',
          'rgba(90,188,252,0.24)',
          'rgba(232,251,255,0.88)',
        ]}
        locations={[0, 0.09, 0.38, 0.68, 0.92, 1]}
      />
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { transform: [{ translateX: reflection }] },
        ]}>
        <LinearGradient
          style={StyleSheet.absoluteFill}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0.65 }}
          colors={[
            'rgba(255,255,255,0)',
            'rgba(255,255,255,0.54)',
            'rgba(255,255,255,0)',
          ]}
          locations={[0.15, 0.45, 0.72]}
        />
      </Animated.View>
      <View style={[styles.daylightRim, lifted && styles.liftedRim]} />
      <View style={styles.capLight} />
    </View>
  );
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
      if (reducedMotion || !hasFluidPhysics || count < 2) return;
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
    [count, edgeOffset, hasFluidPhysics, itemWidth, reducedMotion, rtl],
  );

  useEffect(() => {
    liftUntil.current = 0;
    edgeOffset.setValue(0);
    return () => edgeOffset.stopAnimation();
  }, [edgeOffset, itemWidth, reducedMotion, rtl]);

  const animatePourTo = useCallback(
    (targetIndex: number, lifting = false) => {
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
        // A short touch can release in the same frame as press-in. Finish
        // lifting on the native driver while navigation commits immediately.
        const remainingLift = Math.max(0, liftUntil.current - Date.now());
        liftUntil.current = 0;
        if (!lifting) {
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
          stiffness: 495,
          damping: 31,
          mass: 0.82,
          useNativeDriver: true,
        }).start();

        Animated.spring(lagProgress, {
          toValue: targetIndex,
          stiffness: 250,
          damping: 26,
          mass: 0.82,
          useNativeDriver: true,
        }).start();

        const lift = (duration: number) =>
          Animated.timing(swell, {
            toValue: LIFT,
            duration,
            useNativeDriver: true,
          });
        if (lifting) {
          liftUntil.current = Date.now() + TAP_LIFT_MS;
          lift(TAP_LIFT_MS).start();
        } else {
          const settle = Animated.spring(swell, {
            toValue: 1,
            stiffness: 385,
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
          iconPop.setValue(0.97);
          Animated.spring(iconPop, {
            toValue: 1,
            stiffness: 420,
            damping: 29,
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

    animatePourTo(selectedIndex);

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
          toValue: LIFT,
          stiffness: 420,
          damping: 31,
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
        // Limit the trailing edge even when a drag spans the entire bar.
        const speed = (gesture.vx || 0) * (s.rtl ? -1 : 1);
        const tail = Math.max(-0.14, Math.min(0.14, speed * 0.13));
        lagProgress.setValue(
          Math.max(0, Math.min(s.count - 1, clamped - tail)),
        );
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
          s.animatePourTo(s.selectedIndex);
        }
      },
      onPanResponderTerminate: () => {
        const s = panStateRef.current;
        scrubbingRef.current = false;
        setScrubbing(false);
        setPreview(null);
        s.animatePourTo(s.selectedIndex);
      },
    });
  }, [
    edgeOffset,
    hasFluidPhysics,
    lagProgress,
    progress,
    recoil,
    reducedMotion,
    swell,
  ]);

  const indicatorTransforms: Array<Record<string, unknown>> = [];
  if (hasFluidPhysics && lagProgress && swell) {
    const flowDelta = Animated.subtract(progress, lagProgress);
    const position = progress.interpolate({
      inputRange: [0, Math.max(count - 1, 1)],
      outputRange,
      extrapolate: 'clamp',
    });
    indicatorTransforms.push(
      {
        translateX: Animated.add(position, edgeOffset),
      },
      {
        scaleX: Animated.multiply(
          recoil,
          flowDelta.interpolate({
            inputRange: [-2, -1, -0.45, 0, 0.45, 1, 2],
            outputRange: [1.075, 1.06, 1.04, 1, 1.04, 1.06, 1.075],
            extrapolate: 'clamp',
          }),
        ),
      },
      {
        scaleY: Animated.multiply(
          swell.interpolate({
            inputRange: [1, LIFT],
            outputRange: [1, 1.42],
            extrapolate: 'clamp',
          }),
          flowDelta.interpolate({
            inputRange: [-2, -1, -0.45, 0, 0.45, 1, 2],
            outputRange: [0.97, 0.98, 0.99, 1, 0.99, 0.98, 0.97],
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

  const activeEmphasized = preview !== null || scrubbing;
  const daylight = !dark && !opaque;
  const reflection = daylight && progress.interpolate({
    inputRange: [0, Math.max(1, count - 1)],
    outputRange: rtl ? [16, -16] : [-16, 16],
    extrapolate: 'clamp',
  });
  const indicatorFill = opaque
    ? dark
      ? '#09090A'
      : '#D9EDFF'
    : 'transparent';
  const indicatorBorder = opaque
    ? dark
      ? 'rgba(125,211,252,0.52)'
      : 'rgba(2,132,199,0.44)'
    : daylight
    ? 'rgba(68,145,200,0.32)'
    : activeEmphasized
    ? 'rgba(255,255,255,0.72)'
    : 'rgba(100,100,106,0.13)';

  return (
    <View
      testID="liquid-tab-track"
      collapsable={false}
      style={styles.row}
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
          daylight ? styles.daylightShadow : activeEmphasized && styles.raised,
          itemWidth > 0 ? styles.indicatorVisible : styles.indicatorHidden,
          {
            width: itemWidth + 4,
            height: trackHeight + 2,
            backgroundColor: indicatorFill,
            borderColor: indicatorBorder,
            transform: indicatorTransforms as any,
          },
        ]}>
        {!opaque &&
          renderLens?.(
            reducedMotion
              ? undefined
              : activeEmphasized
              ? 'drag-' + visualIndex
              : 'tab-' + selectedIndex,
          )}
        {reflection && (
          <DaylightLens reflection={reflection} lifted={activeEmphasized} />
        )}
        {dark && !opaque && (
          <View
            pointerEvents="none"
            testID="tab-lens-tint"
            style={[
              styles.lensEdge,
              {
                backgroundColor: activeEmphasized
                  ? 'rgba(0,0,0,0.34)'
                  : 'rgba(0,0,0,0.655)',
              },
            ]}
          />
        )}
        {dark && activeEmphasized && !opaque && (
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
            (activeEmphasized || daylight) && styles.indicatorHidden,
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
                Platform.OS === 'ios' && !disabled
                  ? undefined
                  : () => {
                      if (!disabled) onLongPress?.(index);
                    }
              }
              onPressIn={() => {
                if (disabled || scrubbingRef.current) return;
                onTouchDown?.();
                pulseEdge(index);
                pressedIndex.current = index;
                setPreview(index);
                if (reducedMotion || !hasFluidPhysics || !swell) return;
                animatePourTo(index, true);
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
              style={[styles.item, disabled && styles.disabled]}>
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
  row: {
    flexDirection: 'row',
    margin: 3,
    minHeight: 56,
  },
  disabled: { opacity: 0.48 },
  lensEdge: {
    ...StyleSheet.absoluteFill,
    borderRadius: 29,
    overflow: 'hidden',
  },
  daylightShadow: {
    overflow: 'visible',
    boxShadow: '0 2px 5px rgba(25,98,161,0.18), 0 0.5px 1px rgba(38,112,175,0.15)',
  },
  daylightRim: {
    ...StyleSheet.absoluteFill,
    borderRadius: 29,
    boxShadow:
      'inset 0.9px 1.4px 1.2px rgba(255,255,255,0.98), inset -0.8px -1px 1.4px rgba(255,255,255,0.93), inset 0 -2px 3.5px rgba(47,144,226,0.26), inset 2px 0 5px rgba(50,144,209,0.12)',
  },
  // Negative spread tapers the reflections before they reach the flat edges.
  capLight: {
    position: 'absolute',
    top: 3,
    left: 3,
    bottom: 3,
    right: 3,
    borderRadius: 26,
    boxShadow:
      'inset 4px 5px 0.6px -5.2px rgba(255,255,255,0.98), inset -3px -4px 0.8px -4.2px rgba(255,255,255,0.88)',
  },
  liftedRim: {
    borderColor: 'rgba(255,255,255,0.85)',
    borderWidth: 1,
  },
  raised: {
    shadowColor: '#0F283E',
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 7,
    shadowOpacity: 0.18,
    overflow: 'visible',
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
    top: -1,
    start: -2,
    borderRadius: 29,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  indicatorGlint: {
    position: 'absolute',
    top: 0,
    left: 16,
    right: 16,
    height: StyleSheet.hairlineWidth,
  },
  focusRing: {
    ...StyleSheet.absoluteFill,
    borderRadius: 26,
    borderWidth: 2,
  },
});
