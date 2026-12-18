/**
 * 首页应用（服务）数据
 *
 * 数据来源：后端 /api/v1/admin/services/starfield/visible（由管理中心「服务管理」维护，
 * 名称/描述/入口地址/配色均可在后台改）。
 * 接口不可用或返回为空时，用这里的内置 8 个服务兜底，保证首页永远有内容可点。
 *
 * 2026-12-17 首页改版：从旧星辰组件里把数据抽出来，旧 starfield 可视化组件已删除；
 * 星辰详情页（/star/:id）仍复用这里的 defaultServices。
 */
import { getStarfieldServices } from '@/api/admin'

export interface HomeService {
  id: string
  name: string
  /** 英文副标题 */
  subtitle: string
  /** 兜底 emoji（首页卡片优先用内置线性 SVG 图标） */
  icon: string
  color: string
  color2: string
  description: string
  tags: string[]
  /** 入口地址（外链或站内路径）；为空时走 /star/:id 详情页 */
  url: string
  /**
   * 是否真实可用（在线）。
   * 首页不再给 8 张卡无脑标「在线」：只有已接入、点得开的应用才为 true；
   * 其余概念占位卡标「未上线」，详情里也不允许打开。
   */
  online?: boolean
}

/** 目前真正可用的应用（与路由/入口一致）：短剧工坊、远程终端、墨枢 */
const LIVE_SERVICE_IDS = new Set(['drama-workshop', 'webssh', 'moshu', 'meme-studio'])

export const defaultServices: HomeService[] = [
  {
    id: 'cloud-forge',
    name: '云锻造',
    subtitle: 'Cloud Forge Platform',
    icon: '🔥',
    color: '#7C3AED',
    color2: '#6D28D9',
    description: '一键部署全球基础设施。从代码到上线只需 90 秒。自动扩缩容、多云编排，成本优化一站搞定。',
    tags: ['一键部署', '90秒上线', '多云', '自动扩缩'],
    url: '',
  },
  {
    id: 'mirror-world',
    name: '镜像世界',
    subtitle: 'Mirror World Digital Twin',
    icon: '🪞',
    color: '#06B6D4',
    color2: '#0891B2',
    description: '企业数字孪生平台，1:1 映射物理世界。实时监控、模拟预测、智能决策，让每个选择都有据可依。',
    tags: ['数字孪生', '实时监控', '模拟预测', '智能决策'],
    url: '',
  },
  {
    id: 'voice-soul',
    name: '声魂',
    subtitle: 'Voice Soul TTS/STT',
    icon: '🎵',
    color: '#F59E0B',
    color2: '#D97706',
    description: '超高拟真语音合成与识别引擎。支持 50+ 语言、情感表达、方言适配。让机器开口说话，让声音变为指令。',
    tags: ['TTS', 'STT', '50+语言', '情感语音'],
    url: '',
  },
  {
    id: 'code-genie',
    name: '码灵',
    subtitle: 'Code Genie AI Assistant',
    icon: '✨',
    color: '#7C3AED',
    color2: '#A855F7',
    description: 'AI 原生开发助手。理解需求、生成代码、自动测试、持续优化。不是补全，是真正的编程伙伴。',
    tags: ['AI编程', '代码生成', '自动测试', '需求理解'],
    url: '',
  },
  {
    id: 'meme-studio',
    name: '表情工坊',
    subtitle: 'Meme Studio',
    icon: '✦',
    color: '#EC4899',
    color2: '#F43F5E',
    description: 'AI 配文 + 模板合成，填上文案就能出图，支持静态表情和 GIF 动图。',
    tags: ['AI配文', '模板合成', 'GIF动图', '一键出图'],
    url: '',
    online: true,
  },
  {
    id: 'webssh',
    name: '远程终端',
    subtitle: 'WebSSH Terminal',
    icon: '🖥️',
    color: '#7C3AED',
    color2: '#6366F1',
    description: '浏览器内 SSH 终端——连接服务器、执行命令、管理部署，无需安装客户端。',
    tags: ['SSH', '终端', '远程管理', '运维'],
    url: '',
    online: true,
  },
  {
    id: 'drama-workshop',
    name: '短剧工坊',
    subtitle: 'Drama Workshop',
    icon: '🎬',
    color: '#F59E0B',
    color2: '#DC2626',
    description: 'AI 短剧漫剧创作工坊——从剧本到分镜到视频，一站式自动化生产。',
    tags: ['AI短剧', '分镜生成', '视频制作', '自动化'],
    url: '',
    online: true,
  },
  {
    id: 'moshu',
    name: '墨枢',
    subtitle: 'PlotPilot Narrative Engine',
    icon: '✍️',
    color: '#10B981',
    color2: '#059669',
    description: 'AI 小说创作引擎——世界观、人物、剧情、章节一站式生成。',
    tags: ['AI创作', '小说', '世界观', '叙事引擎'],
    url: '',
    online: true,
  },
]

/** 拉取首页服务：接口优先，失败/为空回落内置列表；同 id 时用内置的描述与标签补齐 */
export async function loadHomeServices(): Promise<HomeService[]> {
  try {
    const res = await getStarfieldServices() as any
    const services: any[] = Array.isArray(res) ? res : []
    if (!services.length) return defaultServices
    return services.map((s: any) => {
      const id = String(s.name || s.id || '')
      const fb = defaultServices.find((d) => d.id === id)
      return {
        id,
        name: s.displayName || fb?.name || id,
        subtitle: s.starSubtitle || fb?.subtitle || id,
        icon: s.starIcon || fb?.icon || '✨',
        color: s.starColor || fb?.color || '#60a5fa',
        color2: s.starColor2 || fb?.color2 || '#3b82f6',
        description: s.description || fb?.description || '',
        tags: fb?.tags || [],
        url: s.url || '',
        online: LIVE_SERVICE_IDS.has(id),
      }
    })
  } catch {
    return defaultServices
  }
}
