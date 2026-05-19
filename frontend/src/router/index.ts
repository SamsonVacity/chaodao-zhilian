import { createRouter, createWebHistory } from 'vue-router'
import type { RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'Home',
    component: () => import('@/views/HomeView.vue')
  },
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/LoginView.vue')
  },
  {
    path: '/forgot-password',
    name: 'ForgotPassword',
    component: () => import('@/views/ForgotPasswordView.vue')
  },
  {
    path: '/product/:id',
    name: 'ProductDetail',
    component: () => import('@/views/ProductDetailView.vue')
  },
  {
    path: '/star/:starId',
    name: 'StarDetail',
    component: () => import('@/views/StarDetailView.vue'),
    children: [
      {
        path: '',
        name: 'StarOverview',
        component: () => import('@/views/star/StarOverview.vue')
      },
      {
        path: 'lumenx',
        name: 'LumenX',
        component: () => import('@/views/star/CloudForgeLumenX.vue')
      }
      // 后续子项目在这里扩展
    ]
  }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

export default router
