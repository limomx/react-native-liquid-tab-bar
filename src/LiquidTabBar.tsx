import React, { useCallback, useEffect, useRef } from 'react';
import {
  Animated,
  I18nManager,
  Platform,
  requireNativeComponent,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import type { StyleProp, ViewProps, ViewStyle } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import LiquidTabTrack from './LiquidTabTrack';
import type { LiquidTabItem } from './LiquidTabTrack';
import { useReducedMotion, useReduceTransparency } from './accessibility';

interface GlassProps extends ViewProps {
  dark: boolean;
  interactive: boolean;
  clear?: boolean;
  glassRadius: number;
  tabLensState?: string;
  tabAccent?: string;
  tabNeutral?: string;
}

const ios = Platform.OS === 'ios';
const AndroidLens =
  Platform.OS === 'android' && Number(Platform.Version) >= 33
    ? requireNativeComponent<ViewProps & { tabAccent: string; tabNeutral: string }>(
        'RNLiquidTabLens',
      )
    : null;

let NativeGlass: React.ComponentType<GlassProps> | undefined;
function Glass(props: GlassProps) {
  NativeGlass ??= requireNativeComponent<GlassProps>('RNLiquidGlassView');
  return <NativeGlass {...props} />;
}

export interface LiquidTab extends Omit<LiquidTabItem, 'accessibilityLabel'> {
  label: string;
  accessibilityLabel?: string;
  renderIcon?: (color: string, selected: boolean) => React.ReactNode;
}

export interface LiquidTabBarProps {
  items: readonly LiquidTab[];
  selectedIndex: number;
  onSelect: (index: number) => boolean | void;
  onLongPress?: (index: number) => void;
  style?: StyleProp<ViewStyle>;
  dark?: boolean;
  accent?: string;
  neutral?: string;
  rtl?: boolean;
  reducedMotion?: boolean;
  opaque?: boolean;
}

export default function LiquidTabBar({
  items,
  selectedIndex,
  onSelect,
  onLongPress,
  style,
  dark: darkOverride,
  accent: activeColor,
  neutral: inactiveColor,
  rtl = I18nManager.isRTL,
  reducedMotion,
  opaque,
}: LiquidTabBarProps) {
  const scheme = useColorScheme();
  const dark = darkOverride ?? scheme === 'dark';
  const accent = activeColor ?? (dark ? '#60A5FF' : '#1463D6');
  const neutral = inactiveColor ?? (dark ? '#F4F4F5' : '#202126');
  const systemMotion = useReducedMotion();
  const systemOpaque = useReduceTransparency();
  const reduced = reducedMotion ?? systemMotion;
  const solid = opaque ?? systemOpaque;
  const wave = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) wave.setValue(0);
    return () => wave.stopAnimation();
  }, [reduced, wave]);
  const pulseBar = useCallback(() => {
    if (reduced) return;
    wave.stopAnimation();
    Animated.sequence([
      Animated.timing(wave, {
        toValue: 1,
        duration: 82,
        useNativeDriver: true,
      }),
      Animated.spring(wave, {
        toValue: 0,
        stiffness: 325,
        damping: 14,
        mass: 0.74,
        useNativeDriver: true,
      }),
    ]).start();
  }, [reduced, wave]);

  if (!items.length) return null;
  const fill =
    solid || !ios
      ? dark
        ? '#17171A'
        : '#F7FAFF'
      : dark
      ? 'rgba(29,29,31,0.58)'
      : 'rgba(255,255,255,0.32)';
  return (
    <View style={[style, { direction: rtl ? 'rtl' : 'ltr' }]}>
      <Animated.View
        style={[
          styles.surface,
          !reduced && {
              transform: [
                {
                  translateY: wave.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, 2.6],
                  }),
                },
                {
                  scaleX: wave.interpolate({
                    inputRange: [0, 1],
                    outputRange: [1, 1.019],
                  }),
                },
                {
                  scaleY: wave.interpolate({
                    inputRange: [0, 1],
                    outputRange: [1, 0.925],
                  }),
                },
              ],
            },
        ]}
      >
        <View
          pointerEvents="none"
          testID="liquid-tab-material"
          collapsable={false}
          style={[
            StyleSheet.absoluteFill,
            styles.material,
            { backgroundColor: solid || !ios ? fill : undefined },
          ]}
        >
          {ios && !solid && (
            <>
              <Glass
                dark={dark}
                interactive
                glassRadius={32}
                style={StyleSheet.absoluteFill}
              />
              <View
                style={[StyleSheet.absoluteFill, { backgroundColor: fill }]}
              />
              <LinearGradient
                style={StyleSheet.absoluteFill}
                colors={[
                  dark ? 'rgba(255,255,255,0.075)' : 'rgba(255,255,255,0.20)',
                  'transparent',
                  'rgba(255,255,255,0.02)',
                ]}
                locations={[0, 0.48, 1]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              />
            </>
          )}
          <View
            style={[
              StyleSheet.absoluteFill,
              styles.rim,
              {
                borderColor: dark
                  ? 'rgba(255,255,255,0.16)'
                  : 'rgba(255,255,255,0.68)',
              },
            ]}
          />
        </View>
        <LiquidTabTrack
          items={items.map((item) => ({
            ...item,
            accessibilityLabel: item.accessibilityLabel ?? item.label,
          }))}
          selectedIndex={Math.max(0, Math.min(items.length - 1, selectedIndex))}
          onSelect={(index) => onSelect(index) !== false}
          onLongPress={onLongPress}
          onTouchDown={pulseBar}
          dark={dark}
          accent={accent}
          rtl={rtl}
          reducedMotion={reduced}
          opaque={solid}
          renderLens={(motion) =>
            AndroidLens && motion ? (
              <AndroidLens
                tabAccent={accent}
                tabNeutral={neutral}
                pointerEvents="none"
                style={StyleSheet.absoluteFill}
              />
            ) : ios && (
              <Glass
                dark={dark}
                clear
                interactive
                glassRadius={30}
                tabAccent={accent}
                tabNeutral={neutral}
                tabLensState={motion}
                pointerEvents="none"
                style={StyleSheet.absoluteFill}
              />
            )
          }
          renderItem={(index, selected, scale) => {
            const item = items[index];
            const color = item.disabled
              ? '#88888A'
              : selected
              ? accent
              : neutral;
            return (
              <>
                {item.renderIcon && (
                  <Animated.View
                    style={[
                      styles.icon,
                      selected && scale ? { transform: [{ scale }] } : null,
                    ]}
                  >
                    {item.renderIcon(color, selected)}
                  </Animated.View>
                )}
                <Text
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.3}
                  style={[styles.label, { color }]}
                >
                  {item.label}
                </Text>
              </>
            );
          }}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  surface: {
    borderRadius: 32,
    shadowColor: '#0F283E',
    shadowOpacity: 0.16,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
  },
  material: { borderRadius: 32, overflow: 'hidden' },
  rim: { borderRadius: 32, borderWidth: 1 },
  icon: {
    minWidth: 32,
    minHeight: 29,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
});
