/**
 * 应用入口
 * 初始化 Vue 实例、注册插件（Pinia、Router、Element Plus）、挂载应用
 */
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import * as ElementPlusIconsVue from '@element-plus/icons-vue'

import App from './App.vue'
import router from './router'
import installNaiveComponents from './plotpilot/plugins/naive'
import { useAppStore } from './stores/app'
import { useAuthStore } from './stores/auth'
import './assets/styles/main.scss'

const app = createApp(App)

// 注册所有 Element Plus 图标为全局组件
for (const [key, component] of Object.entries(ElementPlusIconsVue)) {
  app.component(key, component)
}

app.use(createPinia())
app.use(router)
app.use(ElementPlus)

// 注册 Naive UI 全局组件（PlotPilot/墨枢 依赖）
installNaiveComponents(app)

// 初始化 stores — 恢复主题和登录态
const appStore = useAppStore()
const authStore = useAuthStore()
appStore.init()
authStore.init()

app.mount('#app')
