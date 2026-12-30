# react-native-liquid-tab-bar

[English](README.md) · 简体中文

[![CI](https://github.com/limomx/react-native-liquid-tab-bar/actions/workflows/ci.yml/badge.svg)](https://github.com/limomx/react-native-liquid-tab-bar/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/@limomx/react-native-liquid-tab-bar)](https://www.npmjs.com/package/@limomx/react-native-liquid-tab-bar)
[![npm downloads](https://img.shields.io/npm/dm/@limomx/react-native-liquid-tab-bar)](https://www.npmjs.com/package/@limomx/react-native-liquid-tab-bar)
[![react-native](https://img.shields.io/badge/react--native-%3E%3D0.86-brightgreen)](https://reactnative.dev)
[![License](https://img.shields.io/github/license/limomx/react-native-liquid-tab-bar)](https://github.com/limomx/react-native-liquid-tab-bar/blob/main/LICENSE)

React Native 受控底栏组件。轻点当前标签可重复触发回弹。横向拖动时，指示器跟随手指移动，松手后再切换页面。浅色模式下，选中项有透明中心、冰蓝边缘和随滑动移动的反光。iOS 和 Android 13 及以上支持透镜边缘折射。轻点首尾标签时，透镜会短暂越过底栏边界再回到选中位置。

## 效果预览

https://github.com/user-attachments/assets/b6a8e9be-cef6-4435-985a-dd0a268a1c52

Android 浅色模式 · API 37 模拟器 · [查看 MP4](https://github.com/limomx/react-native-liquid-tab-bar/blob/v0.2.0/docs/android-demo.mp4)

| 底栏预览 | 交互说明 |
| --- | --- |
| <img src="https://raw.githubusercontent.com/limomx/react-native-liquid-tab-bar/3e0cc824ee855d3149772fd749694631f23a9982/docs/android-rest.png" width="540" alt="选中 Today 时的透镜"> | **静止**<br>透镜停在 Today 上，图标和文字呈蓝色。 |
| <img src="https://raw.githubusercontent.com/limomx/react-native-liquid-tab-bar/3e0cc824ee855d3149772fd749694631f23a9982/docs/android-drag.png" width="540" alt="透镜边缘经过 Library 图标和文字"> | **拖动**<br>拖向 Library 时，透镜边缘的图标和文字发生折射。 |
| <img src="https://raw.githubusercontent.com/limomx/react-native-liquid-tab-bar/3e0cc824ee855d3149772fd749694631f23a9982/docs/android-edge.png" width="540" alt="透镜在 Profile 处向上下两侧伸展"> | **轻点末项**<br>点按 Profile 时，透镜向上下两侧伸出底栏。 |

## 安装

在现有 React Native 工程根目录执行以下命令。

```sh
npm install @limomx/react-native-liquid-tab-bar react-native-linear-gradient@2.8.3
cd ios
bundle exec pod install
```

安装后重新编译 iOS 工程。原生模块通过 CocoaPods 自动链接。编译需要 iOS 26 或更高版本的 SDK。iOS 26 及以上使用系统玻璃材质，较早版本使用模糊材质。Android 重新构建后自动链接。Android 13 及以上使用硬件加速绘制局部分色和折射。较早版本保留渐变、拖动和回弹。

## 运行独立示例

示例使用 React Native 0.86.3、React 19.2.3 和 react-native-linear-gradient 2.8.3。以下命令从组件仓库根目录开始，在同级目录创建 LiquidDemo 并安装本地压缩包。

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

使用 iOS 27 SDK 构建新建的 LiquidDemo 时，先启用场景生命周期。将[示例代理](example/AppDelegate.swift)复制到 `ios/LiquidDemo/AppDelegate.swift`，再将以下配置加入 `ios/LiquidDemo/Info.plist` 的顶层字典。这里的模块名对应 LiquidDemo。已配置场景生命周期的应用可沿用现有代理。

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

在 LiquidDemo 根目录运行 `npm run android` 或 `npm run ios`。每次选中标签时，页面上的计数器都会加一，包括重复轻点当前标签。

## 控制选中项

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

父容器负责底栏宽度、位置和安全区间距。底栏在按压时会向外伸展，父容器需要允许内容超出边界。

| 属性 | 用法 |
| --- | --- |
| `items` | 每项提供稳定的 `key` 和短文本 `label`。可选字段包括 `renderIcon(color, selected)`、`disabled`、`testID` 和 `accessibilityLabel`。 |
| `selectedIndex` | 当前选中项的索引，从 0 开始。 |
| `onSelect(index)` | 在回调中更新选中项。返回 `false` 时指示器回到原位。重复轻点当前项也会触发回调。拖动经过中间项时只预览，松手落在其他可用项上才提交切换。 |
| `onLongPress(index)` | 长按可用标签时触发。 |
| `accent`、`neutral` | 分别指定选中和普通状态的颜色。图标使用这两种单色时，支持折射的设备可以对移动透镜覆盖的部分单独着色。 |
| `dark`、`rtl` | 默认跟随系统外观和书写方向。 |
| `reducedMotion`、`opaque` | 默认跟随系统辅助功能设置。减弱动态效果时关闭弹簧动画和折射，降低透明度时使用不透明底色。 |

需要自定义底栏材质时，可以直接使用 `LiquidTabTrack`。通过 `renderItem` 绘制标签，通过可选的 `renderLens` 绘制透镜。该组件的 `onSelect` 需要返回布尔值。

## 接入 React Navigation 7

使用 JavaScript 版底部标签导航器时，将[适配器](example/NavigationBar.tsx)复制到应用中，传给导航器的 `tabBar` 属性。

```tsx
import {NavigationBar} from './NavigationBar';

<Tab.Navigator tabBar={props => <NavigationBar {...props} />}>
  <Tab.Screen name="Today" component={TodayScreen} />
  <Tab.Screen name="Library" component={LibraryScreen} />
</Tab.Navigator>
```

适配器读取导航器的选中索引。每次轻点都会发送可取消的 `tabPress` 事件。事件通过且目标不同于当前页时，适配器向当前标签导航器发送 `TabActions.jumpTo`。长按触发 `tabLongPress`。文字标签和图标取自各页面的配置。独立示例可直接使用组件自身的选中状态。

## 验证

运行[独立示例](example/App.tsx)，连续轻点两次 Today，检查计数是否递增。再交替轻点两端，观察边缘回弹。慢速拖过 Library 并松手，检查标题是否在松手时切换。在 iOS 辅助功能中分别打开「减弱动态效果」和「降低透明度」，重复上述操作。

在组件仓库根目录运行像素折射测试。

```sh
clang++ -std=c++20 tests/refraction.cpp -o lens-test
./lens-test
```

## 许可证

[MIT](LICENSE) © 2026 limomx.
