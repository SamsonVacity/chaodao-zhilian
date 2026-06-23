import { createRouter, createWebHistory } from 'vue-router'

// ========== PlotPilot 原版路由 (1:1 复刻) ==========
const Home = () => import('../views/Home.vue')
const Workbench = () => import('../views/Workbench.vue')
const Chapter = () => import('../views/Chapter.vue')
const Cast = () => import('../views/Cast.vue')
const CharacterGraph = () => import('../views/CharacterGraph.vue')
const LocationGraph = () => import('../views/LocationGraph.vue')
const CharacterSchedulerSimulator = () =>
  import('../components/debug/CharacterSchedulerSimulator.vue')

// ========== 超导智联主站路由 ==========
const AppHome = () => import('../views/HomeView.vue')
const LoginView = () => import('../views/LoginView.vue')
const RegisterView = () => import('../views/RegisterView.vue')
const ProductDetail = () => import('../views/ProductDetailView.vue')
const ProfileView = () => import('../views/ProfileView.vue')
const StarDetail = () => import('../views/StarDetailView.vue')

const router = createRouter({
  history: createWebHistory(),
  routes: [
    // PlotPilot 路由 (7 条，与原版一致)
    { path: '/', name: 'Home', component: Home },
    { path: '/book/:slug/workbench', name: 'Workbench', component: Workbench },
    { path: '/book/:slug/cast', name: 'Cast', component: Cast },
    { path: '/book/:slug/chapter/:id', name: 'Chapter', component: Chapter },
    { path: '/book/:slug/characters', name: 'CharacterGraph', component: CharacterGraph },
    { path: '/book/:slug/location-graph', name: 'LocationGraph', component: LocationGraph },
    {
      path: '/debug/scheduler',
      name: 'CharacterSchedulerSimulator',
      component: CharacterSchedulerSimulator,
    },

    // 超导智联主站路由
    { path: '/home', name: 'AppHome', component: AppHome },
    { path: '/login', name: 'Login', component: LoginView },
    { path: '/register', name: 'Register', component: RegisterView },
    { path: '/product/:id', name: 'ProductDetail', component: ProductDetail },
    { path: '/profile', name: 'Profile', component: ProfileView },
    { path: '/star/:id', name: 'StarDetail', component: StarDetail },
  ],
})

export default router
