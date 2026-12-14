/**
 * 厂商模型元数据补充表
 *
 * 为什么需要它：OpenAI 兼容的 `GET /v1/models` 不返回模型描述（SenseNova 的返回里有
 * 上下文、模态、价格，但没有 description）。描述只存在于厂商文档的表格里，所以这里
 * 内置一份「已知厂商 + 模型 ID → 描述/类型」的补充表，拉取命中时自动补全，用户仍可
 * 在模型列表里改。
 *
 * 数据来源：SenseNova 开放平台模型列表（platform.sensenova.cn，2026-12 抓取）。
 * 维护约定：新增/改名时只追加，不动历史 key，避免已有记录的描述被悄悄改掉。
 */
export interface ProviderModelMeta {
  /** 展示用中文名（可选，暂未落库） */
  displayName?: string;
  /** 官方描述，仅用于补充，不覆盖用户手写的 */
  description?: string;
  /** 与 /v1/models 的 modalities 推断结果冲突时的兜底类型 */
  type?: string;
}

/** SenseNova（token.sensenova.cn）已知模型 */
export const SENSENOVA_MODEL_META: Record<string, ProviderModelMeta> = {
  'sensenova-6.8-flash': {
    displayName: 'SenseNova 6.8 Flash',
    description:
      '日日新推出的新一代多模态智能体模型，面向办公智能与持续任务，支持跨会话协作与动态创作场景。',
  },
  'sensenova-6.8-flash-lite': {
    displayName: 'SenseNova 6.8 Flash Lite',
    description:
      '日日新推出的轻量高效的多模态智能体模型，面向真实复杂任务，适配数据分析和复杂信息呈现场景。',
  },
  'sensenova-u1.6-lite': {
    displayName: 'SenseNova U1.6 Lite',
    description:
      '日日新最新一代图片创作模型，进一步提升美学表现，让灵感成像更出彩，创作修改更可控。',
    // U1 系列是图像生成模型（/v1/images/generations），不能走 chat/completions
    type: 'image',
  },
  'deepseek-flash': {
    displayName: 'DeepSeek V4.1 Flash',
    description:
      '深度求索推出的新一代高效通用模型，兼顾推理效率与成本的同时强化推理、Agent 与多模态理解能力，适合复杂推理、代码开发、工具调用及多模态应用。版本说明：DeepSeek V4.1 Flash 1017 版。',
  },
  'glm-5.3': {
    displayName: 'GLM-5.3',
    description:
      '智谱新一代旗舰模型，全面增强编程与网络安全能力，面向复杂软件工程、长程执行及多步骤 Agent 任务。',
  },
  'kimi-k3': {
    displayName: 'Kimi K3',
    description:
      '月之暗面推出的旗舰开源原生多模态 Agent 模型，拥有 2.8T 参数、原生视觉能力与 1M 上下文，面向长程编程、知识工作及复杂推理等任务。',
  },
}

/** 按「厂商 + 模型 ID」查补充元数据；目前只有 SenseNova 有内置表 */
export function lookupProviderModelMeta(
  providerKey: string,
  modelId: string,
): ProviderModelMeta | undefined {
  const id = (modelId || '').trim().toLowerCase()
  if (!id) return undefined;
  if (providerKey === 'sensenova') return SENSENOVA_MODEL_META[id]
  return undefined;
}

/** 从 Base URL 识别是否 SenseNova */
export function providerKeyFromBaseUrl(baseUrl: string): string {
  const url = (baseUrl || '').toLowerCase()
  if (url.includes('sensenova.cn') || url.includes('sensenova.com')) return 'sensenova'
  return ''
}
