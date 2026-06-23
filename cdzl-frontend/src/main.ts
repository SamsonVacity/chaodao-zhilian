﻿import { createApp } from 'vue'
import { createPinia } from 'pinia'
import router from './router'
import App from './App.vue'

// Naive UI（墨枢 PlotPilot 组件库）
import installNaiveComponents from './plugins/naive'

// Element Plus（超导智联主站组件库）
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import * as ElementPlusIconsVue from '@element-plus/icons-vue'

// 样式
import './assets/styles/main.css'
import './assets/styles/tokens-layout.css'

// Tauri API 初始化（动态端口、环境检测）
import { initApiClient } from './api/config'
import { installGlobalFeedbackIncidentCapture } from './support/feedbackGlobalInstall'

async function bootstrap() {
  const app = createApp(App)
  installGlobalFeedbackIncidentCapture(app)

  // 注册所有 Element Plus 图标为全局组件
  for (const [key, component] of Object.entries(ElementPlusIconsVue)) {
    app.component(key, component)
  }

  app.use(createPinia())
  app.use(router)
  app.use(ElementPlus)                // Element Plus（主站）
  app.use(installNaiveComponents)     // Naive UI（墨枢）

  // Tauri 下须先拿到真实端口再挂路由，否则首屏请求会打到错误 origin（抽屉/广场像「没连上库」）
  try {
    await initApiClient()
  } catch (err) {
    console.warn('[Init] API 客户端初始化失败（可稍后重试）:', err)
  }

  app.mount('#app')
}

void bootstrap()

