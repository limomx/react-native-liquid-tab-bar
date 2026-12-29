import React, { useState } from 'react';
import { StyleSheet, Text, View, useColorScheme } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { LiquidTabBar } from '@limomx/react-native-liquid-tab-bar';

const items = [
  {
    key: 'today',
    label: 'Today',
    renderIcon: (color: string) => (
      <View style={[styles.sun, { backgroundColor: color }]} />
    ),
  },
  {
    key: 'shelf',
    label: 'Library',
    renderIcon: (color: string) => (
      <View style={styles.books}>
        {[18, 22, 16].map((height) => (
          <View
            key={height}
            style={{
              height,
              width: 5,
              borderRadius: 2,
              backgroundColor: color,
            }}
          />
        ))}
      </View>
    ),
  },
  {
    key: 'me',
    label: 'Profile',
    renderIcon: (color: string) => (
      <View style={styles.person}>
        <View style={[styles.head, { backgroundColor: color }]} />
        <View style={[styles.body, { backgroundColor: color }]} />
      </View>
    ),
  },
];

export default function App() {
  const [index, setIndex] = useState(0);
  const [taps, setTaps] = useState(0);
  const dark = useColorScheme() === 'dark';
  const color = dark ? '#EFF6FF' : '#162D46';
  return (
    <View style={styles.page}>
      <LinearGradient
        style={StyleSheet.absoluteFill}
        colors={
          dark
            ? ['#101527', '#294665', '#181D35']
            : ['#FAFAF8', '#D0EAF4', '#A3C6EF']
        }
      />
      <View style={styles.content}>
        <Text style={[styles.title, { color }]}>{items[index].label}</Text>
        <Text style={[styles.detail, { color }]}>
          Tap again or slide to another tab
        </Text>
        <Text style={[styles.counter, { color }]}>Selections · {taps}</Text>
      </View>
      <LiquidTabBar
        items={items}
        selectedIndex={index}
        onSelect={(next) => {
          setIndex(next);
          setTaps((value) => value + 1);
        }}
      />
    </View>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 24, paddingBottom: 42 },
  content: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  title: { fontSize: 46, fontWeight: '700', letterSpacing: -1.6 },
  detail: { fontSize: 16 },
  counter: { fontSize: 14, fontVariant: ['tabular-nums'], opacity: 0.72 },
  sun: { width: 21, height: 21, borderRadius: 11 },
  books: { flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
  person: { alignItems: 'center', gap: 2 },
  head: { width: 10, height: 10, borderRadius: 5 },
  body: {
    width: 22,
    height: 10,
    borderTopLeftRadius: 11,
    borderTopRightRadius: 11,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
  },
});
