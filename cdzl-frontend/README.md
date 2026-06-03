# 超导智联 - 个人超级管理系统

> 📖 核心理念：一本打开的书 — 知识汇聚，智慧互联

## 技术栈

- **前端框架**: Vue 3.4+ (Composition API)
- **构建工具**: Vite 5
- **类型系统**: TypeScript 5
- **UI 组件库**: Element Plus
- **状态管理**: Pinia
- **路由**: Vue Router 4
- **样式**: SCSS

## 项目结构

```
src/
├── assets/
│   └── styles/
│       ├── main.scss       # 全局样式 & 主题变量
│       └── _variables.scss  # SCSS 变量
├── components/
│   ├── book/
│   │   ├── BookCover.vue    # 📕 书本封面组件（未登录状态）
│   │   └── BookLayout.vue  # 📖 书本展开布局（登录后）
│   └── monitor/
│       └── ServerMonitorPanel.vue  # 📊 服务器监控面板
├── router/
│   └── index.ts             # 路由配置
├── stores/
│   ├── app.ts               # 应用状态（主题、书状态）
│   ├── auth.ts              # 认证状态（登录、Token）
│   └── product.ts           # 产品目录数据
├── types/
│   └── index.ts             # TypeScript 类型定义
└── views/
    ├── HomeView.vue         # 首页（整合所有组件）
    ├── LoginView.vue        # 登录页
    ├── RegisterView.vue     # 注册页
    ├── ForgotPasswordView.vue  # 找回密码
    └── ProductDetailView.vue   # 产品详情页
```

## 核心功能

### 1. 书本 UI 系统 📖

#### BookCover.vue - 封面组件
- **状态**: 未登录时显示
- **元素**: 书名、图标、登录按钮
- **动画**: 悬浮效果、按钮点击动效
- **书脊**: 左侧装饰条带文字

#### BookLayout.vue - 展开布局
- **左侧书页**: 产品目录导航
- **书脊**: 渐变装饰条
- **右侧书页**: 内容展示区
- **动画**: 展开缩放渐入效果

### 2. 左侧目录组件

| 功能 | 说明 |
|------|------|
| 分类列表 | 支持多级分类展示 |
| 折叠展开 | 点击分类标题切换 |
| 搜索过滤 | 实时搜索产品 |
| 选中高亮 | 当前选中项特殊样式 |

### 3. 服务器监控面板

- **位置**: 右下角悬浮
- **最小化**: 显示状态点 + 图标
- **展开**: 显示 CPU/内存/磁盘/网络进度条
- **自动更新**: 每 5 秒刷新数据
- **状态指示**: 绿/黄/红 颜色标识

### 4. 登录模块

| 页面 | 功能 |
|------|------|
| 登录页 | 用户名密码登录、记住我、跳转注册 |
| 注册页 | 用户名邮箱密码注册 |
| 找回密码 | 邮箱验证重置链接 |

## 主题系统

### 变量定义 (`main.scss`)

```scss
:root {
  --book-bg: #f5f0e8;      // 书本背景
  --book-page: #fff9f0;     // 书页颜色
  --book-spine: #8b7355;    // 书脊颜色
  --primary-color: #409eff; // 主色
}

[data-theme="dark"] {
  --book-bg: #1a1a2e;      // 深色背景
  --book-page: #16213e;    // 深色书页
}
```

### 切换方式
```typescript
appStore.toggleTheme()  // Pinia action
```

## 路由配置

| 路径 | 组件 | 说明 |
|------|------|------|
| `/` | HomeView | 首页 |
| `/login` | LoginView | 登录页 |
| `/register` | RegisterView | 注册页 |
| `/forgot-password` | ForgotPasswordView | 找回密码 |
| `/product/:id` | ProductDetailView | 产品详情 |

## 运行项目

```bash
# 安装依赖
npm install

# 开发模式
npm run dev

# 构建生产版本
npm run build

# 类型检查
npm run type-check
```

## 组件文档

### BookCover.vue

**Props:**
| 属性 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| isOpening | `boolean` | `false` | 是否处于翻开动画状态 |

**Events:**
| 事件名 | 参数 | 说明 |
|--------|------|------|
| open | - | 点击登录按钮时触发 |

**示例:**
```vue
<BookCover @open="handleOpen" />
```

---

### BookLayout.vue

无 Props/Events，直接使用，自动读取 Pinia store 中的数据。

---

### ServerMonitorPanel.vue

无 Props/Events，独立的监控面板组件。

**数据更新频率:** 5 秒

**进度条颜色:**
- 0-60%: 绿色 `#67c23a`
- 60-80%: 黄色 `#e6a23c`
- 80-100%: 红色 `#f56c6c`

## 待完成功能

- [ ] WebSocket 真实连接
- [ ] 产品详情页完整实现
- [ ] 移动端响应式适配
- [ ] 国际化（i18n）
- [ ] 单元测试
- [ ] E2E 测试

## 设计规范

- **中文字体**: 思源黑体 / Noto Sans SC
- **英文字体**: Inter
- **图标库**: Element Plus Icons
- **动画**: cubic-bezier 缓动曲线
- **圆角**: 8px / 12px
- **阴影**: 多层柔和阴影

---

*最后更新: 2024-05-14*
