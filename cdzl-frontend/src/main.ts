﻿import { createApp } from 'vue'
import { createPinia } from 'pinia'
import router from './router'
import App from './App.vue'

// Element Plus（超导智联组件库）
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import * as ElementPlusIconsVue from '@element-plus/icons-vue'

// 样式
import './assets/styles/main.scss'
// 短剧工坊三页共用的明暗主题层（独立于主站主题）
import './assets/styles/drama-theme.css'
// 短剧工坊语法配色（Markdown / 代码块 / 编号 / 原著对白）
import './assets/styles/drama-code.css'

// API 初始化
import { initApiClient } from './api/config'

async function bootstrap() {
  const app = createApp(App)

  // 注册所有 Element Plus 图标为全局组件
  for (const [key, component] of Object.entries(ElementPlusIconsVue)) {
    app.component(key, component)
  }

  app.use(createPinia())
  app.use(router)
  app.use(ElementPlus)

  try {
    await initApiClient()
  } catch (err) {
    console.warn('[Init] API 客户端初始化失败（可稍后重试）:', err)
  }

  app.mount('#app')
}

void bootstrap()

