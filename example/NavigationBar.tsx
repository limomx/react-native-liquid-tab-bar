import React from 'react';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { TabActions } from '@react-navigation/native';
import { LiquidTabBar } from '@limomx/react-native-liquid-tab-bar';

export function NavigationBar({
  state,
  descriptors,
  navigation,
  insets,
}: BottomTabBarProps) {
  return (
    <LiquidTabBar
      style={{
        marginLeft: insets.left + 24,
        marginRight: insets.right + 24,
        marginBottom: Math.max(insets.bottom, 8),
      }}
      items={state.routes.map((route) => {
        const { options } = descriptors[route.key];
        const label =
          typeof options.tabBarLabel === 'string'
            ? options.tabBarLabel
            : options.title ?? route.name;
        return {
          key: route.key,
          label,
          testID: options.tabBarButtonTestID,
          accessibilityLabel: options.tabBarAccessibilityLabel ?? label,
          renderIcon: (color, focused) =>
            options.tabBarIcon?.({ focused, color, size: 26 }),
        };
      })}
      selectedIndex={state.index}
      onSelect={(index) => {
        const route = state.routes[index];
        const event = navigation.emit({
          type: 'tabPress',
          target: route.key,
          canPreventDefault: true,
        });
        if (event.defaultPrevented) return false;
        if (index !== state.index) {
          navigation.dispatch({
            ...TabActions.jumpTo(route.name, route.params),
            target: state.key,
          });
        }
        return true;
      }}
      onLongPress={(index) =>
        navigation.emit({
          type: 'tabLongPress',
          target: state.routes[index].key,
        })
      }
    />
  );
}
