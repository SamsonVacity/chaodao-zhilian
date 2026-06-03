import { createRouter, createWebHashHistory } from 'vue-router';

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      redirect: '/cloudweave',
    },
    {
      path: '/cloudweave',
      name: 'CloudweaveHome',
      component: () => import('@/views/cloudweave/UnifiedWorkspace.vue'),
    },
    {
      path: '/cloudweave/workspace/:id',
      name: 'CloudweaveWorkspace',
      component: () => import('@/views/cloudweave/UnifiedWorkspace.vue'),
    },
  ],
});

export default router;
