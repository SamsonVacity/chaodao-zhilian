---
version: alpha
name: 超导智联-design-system
description: "A cosmic dark-mode interface built around a living starfield canvas. Deep space gradients (#0A0A1A → #1E1B4B) form the backdrop, with glassmorphism cards floating like nebulae. Indigo (#6366F1) anchors the brand, while soft lavender (#818CF8) and emerald (#059669) accents pulse through hover states and CTAs. The UI feels like piloting a spacecraft dashboard — minimal chrome, maximum depth."

colors:
  primary: "#6366F1"
  primary-light: "#818CF8"
  primary-lighter: "#A5B4FC"
  primary-dark: "#4F46E5"
  accent: "#059669"
  accent-light: "#10B981"
  success: "#10B981"
  warning: "#F59E0B"
  danger: "#EF4444"
  info: "#3B82F6"
  bg-deep: "#0A0A1A"
  bg-surface: "#1E1B4B"
  bg-card: "rgba(255, 255, 255, 0.05)"
  bg-card-hover: "rgba(255, 255, 255, 0.08)"
  bg-input: "rgba(255, 255, 255, 0.06)"
  bg-glass: "rgba(20, 20, 40, 0.6)"
  text-primary: "#FFFFFF"
  text-regular: "rgba(255, 255, 255, 0.85)"
  text-secondary: "rgba(255, 255, 255, 0.55)"
  text-muted: "rgba(255, 255, 255, 0.3)"
  border-color: "rgba(255, 255, 255, 0.08)"
  border-focus: "rgba(99, 102, 241, 0.4)"
  border-hover: "rgba(255, 255, 255, 0.15)"
  gradient-primary: "linear-gradient(135deg, #6366F1, #818CF8)"
  gradient-glow: "radial-gradient(circle, rgba(99, 102, 241, 0.15) 0%, transparent 70%)"

typography:
  font-family: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Noto Sans SC', sans-serif"
  display:
    fontSize: 36px
    fontWeight: 200
    lineHeight: 1.2
    letterSpacing: 8px
  h1:
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: 1px
  h2:
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.6
  caption:
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.5

spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  2xl: 48px

radius:
  sm: 6px
  md: 8px
  lg: 12px
  xl: 20px
  pill: 999px

shadows:
  sm: "0 2px 8px rgba(0, 0, 0, 0.2)"
  md: "0 4px 16px rgba(0, 0, 0, 0.3)"
  lg: "0 8px 32px rgba(0, 0, 0, 0.4)"
  glow: "0 0 20px rgba(99, 102, 241, 0.3)"

effects:
  glass: "background: rgba(255, 255, 255, 0.05); backdrop-filter: blur(20px); border: 1px solid rgba(255, 255, 255, 0.1);"
  hover-lift: "transform: translateY(-2px); box-shadow: 0 4px 20px rgba(99, 102, 241, 0.4);"
  gradient-text: "background: linear-gradient(135deg, #6366F1, #818CF8); -webkit-background-clip: text; -webkit-text-fill-color: transparent;"
  transition: "transition: all 300ms cubic-bezier(0.4, 0, 0.2, 1);"
---

# 超导智联 Design System

## 概述

超导智联是一个**宇宙深空主题**的智能管理平台。界面以 Canvas 星辰宇宙为背景，所有 UI 元素悬浮于星空之上，使用玻璃拟态（Glassmorphism）风格。

## 核心设计原则

1. **深空沉浸** — 深色背景 + 星辰粒子，UI 不应打破宇宙感
2. **玻璃拟态** — 半透明卡片 + 模糊效果，像悬浮在星空中
3. **靛蓝主色** — #6366F1 贯穿所有交互元素
4. **微动效** — hover 上浮、渐变过渡、脉冲提示，但不喧宾夺主
5. **最少边框** — 用透明度和阴影区分层次，不用实线边框

## 组件规范

### 按钮
- 主按钮：渐变背景 (#6366F1 → #818CF8)，hover 上浮 2px
- 次按钮：透明背景 + 靛蓝边框
- 危险按钮：#EF4444 背景

### 卡片
- 背景：rgba(255,255,255,0.05)
- 模糊：backdrop-filter: blur(20px)
- 边框：1px solid rgba(255,255,255,0.1)
- 圆角：20px

### 表格
- 背景：透明
- 行：rgba(255,255,255,0.02)
- hover：rgba(99,102,241,0.1)
- 斑马纹：rgba(255,255,255,0.03)

### 输入框
- 背景：rgba(255,255,255,0.06)
- 聚焦边框：rgba(99,102,241,0.4)
- placeholder：rgba(255,255,255,0.3)

### 导航栏
- 首页：全透明渐变（从半透明到完全透明）
- 管理后台：深色半透明 + 极淡边框

## 禁止事项

- ❌ 不使用纯白背景
- ❌ 不使用实线粗边框
- ❌ 不使用 Material Design 风格阴影
- ❌ 不使用 emoji 作为图标（用 SVG/Heroicons/Lucide）
- ❌ 不使用默认 Element Plus 主题色（蓝色/绿色）
