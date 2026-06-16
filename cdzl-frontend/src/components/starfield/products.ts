import type { Product } from './types'
import { getStarfieldServices } from '@/api/admin'

export const defaultProducts: Product[] = [
  { id: 'cloud-forge', name: '云锻造', subtitle: 'Cloud Forge Platform', icon: '🔥', color: '#7C3AED', color2: '#6D28D9', size: 3.0, description: '一键部署全球基础设施。从代码到上线只需 90 秒。自动扩缩容、多云编排，成本优化一站搞定。', tags: ['一键部署', '90秒上线', '多云', '自动扩缩'] },
  { id: 'mirror-world', name: '镜像世界', subtitle: 'Mirror World Digital Twin', icon: '🪞', color: '#06B6D4', color2: '#0891B2', size: 2.7, description: '企业数字孪生平台，1:1 映射物理世界。实时监控、模拟预测、智能决策，让每个选择都有据可依。', tags: ['数字孪生', '实时监控', '模拟预测', '智能决策'] },
  { id: 'voice-soul', name: '声魂', subtitle: 'Voice Soul TTS/STT', icon: '🎵', color: '#F59E0B', color2: '#D97706', size: 2.3, description: '超高拟真语音合成与识别引擎。支持 50+ 语言、情感表达、方言适配。让机器开口说话，让声音变为指令。', tags: ['TTS', 'STT', '50+语言', '情感语音'] },
  { id: 'code-genie', name: '码灵', subtitle: 'Code Genie AI Assistant', icon: '✨', color: '#7C3AED', color2: '#A855F7', size: 3.3, description: 'AI 原生开发助手。理解需求、生成代码、自动测试、持续优化。不是补全，是真正的编程伙伴。', tags: ['AI编程', '代码生成', '自动测试', '需求理解'] },
  { id: 'flow-market', name: '流市场', subtitle: 'Flow Market Data Exchange', icon: '📊', color: '#F59E0B', color2: '#EF4444', size: 2.4, description: '数据资产交易市场。企业间安全交换数据、模型、算力。隐私计算保障数据可用不可见，智能合约自动结算。', tags: ['数据交易', '隐私计算', '智能合约', '资产化'] },
  { id: 'plotpilot', name: '墨枢', subtitle: 'PlotPilot Narrative Engine', icon: '📖', color: '#06B6D4', color2: '#0EA5E9', size: 3.2, description: '开源叙事引擎内核——持久记忆、知识图谱、自动推进流水线。长篇 AI 创作的基础设施基石，让故事自己生长。', tags: ['叙事引擎', '知识图谱', 'AI创作', '开源'] },
  { id: 'webssh', name: '远程终端', subtitle: 'WebSSH Terminal', icon: '🖥️', color: '#7C3AED', color2: '#6366F1', size: 2.8, description: '浏览器内 SSH 终端——连接服务器、执行命令、管理部署，无需安装客户端。', tags: ['SSH', '终端', '远程管理', '运维'] },
  { id: 'drama-workshop', name: '短剧工坊', subtitle: 'Drama Workshop', icon: '🎬', color: '#F59E0B', color2: '#DC2626', size: 2.9, description: 'AI 短剧漫剧创作工坊——从剧本到分镜到视频，一站式自动化生产。', tags: ['AI短剧', '分镜生成', '视频制作', '自动化'] }
]

export async function loadStarfieldServices(): Promise<Product[]> {
  try {
    const res = await getStarfieldServices() as any
    const services = Array.isArray(res) ? res : (res?.data || [])
    if (services.length > 0) {
      return services.map((s: any, i: number) => ({
        id: s.id || s.name,
        name: s.displayName || s.name,
        subtitle: s.starSubtitle || s.name,
        icon: s.starIcon || '✨',
        color: s.starColor || '#60a5fa',
        color2: s.starColor2 || '#3b82f6',
        size: 2.5 + (i % 3) * 0.4,
        description: s.description || '',
        tags: [],
      }))
    }
  } catch {
    console.warn('[Starfield] 获取服务列表失败，使用默认数据')
  }
  return defaultProducts
}
