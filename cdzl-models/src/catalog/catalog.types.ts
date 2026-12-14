/**
 * 模型目录（外部公共目录）相关类型与厂商映射
 *
 * 数据源：
 *   - openrouter: https://openrouter.ai/api/v1/models（聚合平台实时在售目录）
 *   - litellm   : https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json
 *                 （社区维护的价格/参数表，按厂商打标）
 */

export type CatalogSource = 'openrouter' | 'litellm';

export interface CatalogModel {
  name: string;
  vendor: string;
  baseUrl: string;
  type: string;
  channelType: string;
  contextWindow: number;
  maxOutput: number;
  cacheHitPrice: number;
  cacheMissPrice: number;
  outputPrice: number;
  supportFunction: boolean;
  supportStream: boolean;
  description: string;
  source: CatalogSource;
}

export const CATALOG_SOURCES: { id: CatalogSource; label: string; url: string; note: string }[] = [
  {
    id: 'openrouter',
    label: 'OpenRouter',
    url: 'https://openrouter.ai/api/v1/models',
    note: '主流对话模型清单，结构化最好（上下文/价格/工具调用），约 460 条',
  },
  {
    id: 'litellm',
    label: 'LiteLLM',
    url: 'https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json',
    note: '价格与参数基准库；已过滤掉云厂商/图像视频等无法直连的条目',
  },
];

export const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';

/**
 * OpenRouter 厂商前缀 → 该厂商自己的 OpenAI 兼容地址
 * 不在表里的厂商统一落到 OPENROUTER_BASE，模型名保留完整 id（如 meta-llama/xxx）
 */
export const OPENROUTER_VENDOR_BASE: Record<string, string> = {
  openai: 'https://api.openai.com/v1',
  deepseek: 'https://api.deepseek.com/v1',
  qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  moonshotai: 'https://api.moonshot.cn/v1',
  'z-ai': 'https://open.bigmodel.cn/api/paas/v4',
  'x-ai': 'https://api.x.ai/v1',
  mistralai: 'https://api.mistral.ai/v1',
  google: 'https://generativelanguage.googleapis.com/v1beta/openai',
  groq: 'https://api.groq.com/openai/v1',
  siliconflow: 'https://api.siliconflow.cn/v1',
};

/**
 * LiteLLM litellm_provider → OpenAI 兼容地址
 * 只导入表里的厂商：其余（bedrock/azure/vertex/fal_ai/replicate/databricks…）
 * 需要各家专用 SDK 或是对应图像视频生成，网关直连不了，直接丢弃
 */
export const LITELLM_PROVIDER_BASE: Record<string, string> = {
  openai: 'https://api.openai.com/v1',
  deepseek: 'https://api.deepseek.com/v1',
  dashscope: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  mistral: 'https://api.mistral.ai/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
  xai: 'https://api.x.ai/v1',
  moonshot: 'https://api.moonshot.cn/v1',
  groq: 'https://api.groq.com/openai/v1',
  together_ai: 'https://api.together.xyz/v1',
  fireworks_ai: 'https://api.fireworks.ai/inference/v1',
  deepinfra: 'https://api.deepinfra.com/v1/openai',
  novita: 'https://api.novita.ai/v3/openai',
  siliconflow: 'https://api.siliconflow.cn/v1',
};
