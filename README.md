# react-native-liquid-tab-bar

English · [简体中文](README.zh-CN.md)

[![CI](https://github.com/limomx/react-native-liquid-tab-bar/actions/workflows/ci.yml/badge.svg)](https://github.com/limomx/react-native-liquid-tab-bar/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/@limomx/react-native-liquid-tab-bar)](https://www.npmjs.com/package/@limomx/react-native-liquid-tab-bar)
[![npm downloads](https://img.shields.io/npm/dm/@limomx/react-native-liquid-tab-bar)](https://www.npmjs.com/package/@limomx/react-native-liquid-tab-bar)
[![react-native](https://img.shields.io/badge/react--native-%3E%3D0.86-brightgreen)](https://reactnative.dev)
[![License](https://img.shields.io/github/license/limomx/react-native-liquid-tab-bar)](https://github.com/limomx/react-native-liquid-tab-bar/blob/main/LICENSE)

A controlled tab bar for React Native. Tapping the current tab repeats its spring animation. Dragging previews the selection and changes the active tab on release. In light mode, a reflection moves across the clear lens and its ice-blue rim. On iOS and Android 13 or later, the lens refracts icons and labels along its edge. Tapping either end briefly moves the lens past the bar before it settles.

## Preview

https://github.com/user-attachments/assets/b6a8e9be-cef6-4435-985a-dd0a268a1c52

Android light mode · API 37 emulator · [View MP4](https://github.com/limomx/react-native-liquid-tab-bar/blob/v0.2.0/docs/android-demo.mp4)

| Tab bar | Interaction |
| --- | --- |
| <img src="https://raw.githubusercontent.com/limomx/react-native-liquid-tab-bar/3e0cc824ee855d3149772fd749694631f23a9982/docs/android-rest.png" width="540" alt="Today selected at rest"> | **Selection**<br>The lens rests over Today. |
| <img src="https://raw.githubusercontent.com/limomx/react-native-liquid-tab-bar/3e0cc824ee855d3149772fd749694631f23a9982/docs/android-drag.png" width="540" alt="Lens crossing the Library icon and label"> | **Drag**<br>The rim bends the Library icon and label as the lens moves across them. |
| <img src="https://raw.githubusercontent.com/limomx/react-native-liquid-tab-bar/3e0cc824ee855d3149772fd749694631f23a9982/docs/android-edge.png" width="540" alt="Lens extending above and below the bar at Profile"> | **End tap**<br>The lens expands past the top and bottom edges at Profile. |

## Installation

```sh
npm install @limomx/react-native-liquid-tab-bar react-native-linear-gradient@2.8.3
cd ios
bundle exec pod install
```

Rebuild the iOS target after installing the native dependencies. Use the iOS 26 SDK or later to compile the glass APIs. On earlier versions of iOS, the bar uses a blur material. Rebuild Android to autolink the native renderer. Android 13 and later use hardware acceleration for refraction and partial tinting. Earlier versions retain the gradient, drag gestures and spring animations.

## Example app

The example uses React Native 0.86.3, React 19.2.3 and react-native-linear-gradient 2.8.3. Run these commands from the repository root to install a local tarball into a new project.

```sh
npm pack
cd ..
npx @react-native-community/cli init LiquidDemo --version 0.86.3 --skip-install
cp react-native-liquid-tab-bar/example/App.tsx LiquidDemo/App.tsx
cd LiquidDemo
npm install react-native-linear-gradient@2.8.3 ../react-native-liquid-tab-bar/limomx-react-native-liquid-tab-bar-0.2.0.tgz
# iOS
cd ios
bundle install
bundle exec pod install
cd ..
```

For a fresh LiquidDemo template built with the iOS 27 SDK, enable the scene lifecycle before launching. Copy the [sample delegate](example/AppDelegate.swift) to `ios/LiquidDemo/AppDelegate.swift` and add the following entry inside the top-level dictionary in `ios/LiquidDemo/Info.plist`. Existing apps that already use scenes can keep their own delegates.

```xml
<key>UIApplicationSceneManifest</key>
<dict>
  <key>UIApplicationSupportsMultipleScenes</key>
  <false/>
  <key>UISceneConfigurations</key>
  <dict>
    <key>UIWindowSceneSessionRoleApplication</key>
    <array>
      <dict>
        <key>UISceneConfigurationName</key>
        <string>Default</string>
        <key>UISceneDelegateClassName</key>
        <string>LiquidDemo.SceneDelegate</string>
      </dict>
    </array>
  </dict>
</dict>
```

Run `npm run android` or `npm run ios` in LiquidDemo. The counter increments on every accepted selection, including taps on the current tab.

## Controlled selection

```tsx
import React, {useState} from 'react';
import {LiquidTabBar} from '@limomx/react-native-liquid-tab-bar';

const items = [
  {key: 'today', label: 'Today'},
  {key: 'library', label: 'Library'},
  {key: 'profile', label: 'Profile'},
];

export default function Tabs() {
  const [index, setIndex] = useState(0);
  return (
    <LiquidTabBar
      items={items}
      selectedIndex={index}
      onSelect={setIndex}
      style={{marginHorizontal: 24, marginBottom: 42}}
    />
  );
}
```

The parent sets the width, position and safe-area insets. Keep its overflow visible so the raised lens can extend beyond the bar.

- Give each item a stable `key` and a short `label`. Optional fields are `renderIcon(color, selected)`, `disabled`, `testID` and `accessibilityLabel`.
- Update `selectedIndex` in `onSelect(index)`. Return `false` to reject a selection. Taps on the current item still call the handler. A drag previews items and commits when released on a different enabled item.
- Set `accent` and `neutral` to the colors used in your icons. Single-color artwork lets the native renderer recolor the part inside the moving lens.
- `dark`, `rtl`, `reducedMotion` and `opaque` default to system settings. Reduce Motion removes the spring and refraction. Reduce Transparency switches to solid surfaces.
- `LiquidTabTrack` exposes the gesture and indicator layer for custom surfaces. Supply `renderItem` and optionally `renderLens`. Its `onSelect` must return a boolean.

## React Navigation 7

For the JavaScript bottom tab navigator, copy the [adapter](example/NavigationBar.tsx) into your app and pass it to the navigator.

```tsx
import {NavigationBar} from './NavigationBar';

<Tab.Navigator tabBar={props => <NavigationBar {...props} />}>
  <Tab.Screen name="Today" component={TodayScreen} />
  <Tab.Screen name="Library" component={LibraryScreen} />
</Tab.Navigator>
```

The adapter reads the navigator's selected index, emits a cancellable `tabPress` for every tap and targets `TabActions.jumpTo` at that tab navigator. It forwards `tabLongPress` and renders string labels and icons from screen options. React Navigation is optional.

## Verification

Build the [example](example/App.tsx), tap Today twice, alternate between the outer tabs, then drag slowly across Library. The title should change only on release. Repeat with Reduce Motion and Reduce Transparency enabled separately in iOS Accessibility settings.

Run the standalone pixel tests from the repository root.

```sh
clang++ -std=c++20 tests/refraction.cpp -o lens-test
./lens-test
```

## License

[MIT](LICENSE) © 2026 limomx.
