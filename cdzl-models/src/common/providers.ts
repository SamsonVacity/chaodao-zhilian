/**
 * 提供商 Base URL 映射表
 *
 * 参考 OneAPI channeltype/url.go，扩展至 50+ 提供商。
 * 当渠道未配置 baseUrl 时，根据 type 自动推断。
 */
export const PROVIDER_BASE_URLS: Record<string, string> = {
  // === OpenAI 生态 ===
  openai: 'https://api.openai.com',
  azure: 'https://{resource}.openai.azure.com',
  openrouter: 'https://openrouter.ai/api',
  openaisb: 'https://api.openai-sb.com',
  openaimax: 'https://api.openai-max.com',
  ohmygpt: 'https://api.ohmygpt.com',
  ails: 'https://api.ails.cn',
  aiproxy: 'https://api.aiproxy.io',
  api2d: 'https://openai.api2d.net',
  api2gpt: 'https://api.api2gpt.com',
  aigc2d: 'https://api.aigc2d.com',
  closeai: 'https://api.closeai-asia.com',
  fastgpt: 'https://api.fastgpt.in',
  custom: '',
  openai_compatible: '', // 需用户手动填

  // === 国产大模型 ===
  deepseek: 'https://api.deepseek.com',
  zhipu: 'https://open.bigmodel.cn/api/paas/v4',
  qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  baidu: 'https://aip.baidubce.com',
  baidu_v2: 'https://qianfan.baidubce.com/v2',
  minimax: 'https://api.minimax.chat',
  moonshot: 'https://api.moonshot.cn',
  xunfei: 'https://spark-api-open.xf-yun.com/v1',
  doubao: 'https://ark.cn-beijing.volces.com/api/v3',
  baichuan: 'https://api.baichuan-ai.com/v1',
  stepfun: 'https://api.stepfun.com/v1',
  lingyiwanwu: 'https://api.lingyiwanwu.com/v1',
  sensenova: 'https://api.sensenova.cn',
  alibailian: 'https://dashscope.aliyuncs.com/api/v1/services/aigc/text-generation/generation',
  siliconflow: 'https://api.siliconflow.cn/v1',

  // === 国际主流 ===
  anthropic: 'https://api.anthropic.com',
  google: 'https://generativelanguage.googleapis.com',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  palm: 'https://generativelanguage.googleapis.com/v1beta3',
  aws_claude: 'https://bedrock-runtime.{region}.amazonaws.com',
  vertex_ai: 'https://{region}-aiplatform.googleapis.com/v1',
  cohere: 'https://api.cohere.ai/v1',
  mistral: 'https://api.mistral.ai/v1',
  groq: 'https://api.groq.com/openai/v1',
  together_ai: 'https://api.together.xyz/v1',
  xai: 'https://api.x.ai/v1',
  replicate: 'https://api.replicate.com/v1',
  novita: 'https://api.novita.ai/v3/openai',

  // === 本地推理 ===
  ollama: 'http://localhost:11434',
  local: 'http://localhost:1234',
  vllm: 'http://localhost:8000/v1',
  localai: 'http://localhost:8080/v1',

  // === 其他 ===
  tencent: 'https://hunyuan.tencentcloudapi.com',
  ai360: 'https://api.360.cn/v1',
  cloudflare: 'https://api.cloudflare.com/client/v4/accounts/{account}/ai',
  deepl: 'https://api-free.deepl.com/v2',
  coze: 'https://api.coze.cn/v1',
  dummy: '',
  proxy: '',
};

/**
 * 根据渠道类型获取默认 Base URL
 */
export function getDefaultBaseUrl(type: string): string {
  const key = (type || '').toLowerCase().replace(/[^a-z0-9_]/g, '_');
  return PROVIDER_BASE_URLS[key] || '';
}


/**
 * 把渠道的「接口地址」规整成基础地址。
 *
 * 很多人会把文档里的完整接口（…/v1/chat/completions）直接填进「接口地址」，
 * 而后面拼路径的代码会再接一次 /chat/completions，请求就打到不存在的路径上，
 * 商家只回一句「404 page not found」，看不出是哪里填错。
 * 这里把结尾的 /chat/completions 去掉（/v1 留着），两种填法都能用。
 * 末尾多余的斜杠也一并去掉，避免出现 //chat/completions。
 */
export function normalizeBaseUrl(raw: string): string {
  let url = (raw || '').trim();
  url = url.replace(/\/+$/, '');
  url = url.replace(/\/chat\/completions$/i, '');
  return url;
}
