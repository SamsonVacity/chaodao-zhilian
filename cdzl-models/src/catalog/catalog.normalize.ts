import {
  CatalogModel,
  CatalogSource,
  OPENROUTER_BASE,
  OPENROUTER_VENDOR_BASE,
  LITELLM_PROVIDER_BASE,
} from './catalog.types';

/** 每 token 价格 → 每 1M token 价格（custom_models 的计价单位），保留 4 位小数 */
function perMillion(v: any): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n * 1_000_000 * 10000) / 10000;
}

function clampText(v: any, max = 300): string {
  const s = typeof v === 'string' ? v.trim() : '';
  return s.length > max ? s.slice(0, max) + '…' : s;
}

function num(v: any): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

// ============ OpenRouter ============

function inferOpenRouterType(m: any): string {
  const id = String(m?.id || '').toLowerCase();
  if (id.includes('embed')) return 'embedding';
  const out: string[] = Array.isArray(m?.architecture?.output_modalities)
    ? m.architecture.output_modalities.map((x: any) => String(x).toLowerCase())
    : [];
  if (out.includes('embeddings')) return 'embedding';
  if (out.length > 0 && !out.includes('text')) {
    if (out.includes('image')) return 'image';
    if (out.includes('audio')) return 'audio';
  }
  return 'chat';
}

export function normalizeOpenRouter(raw: any): CatalogModel[] {
  const list: CatalogModel[] = [];
  const seen = new Set<string>();
  const rows = Array.isArray(raw?.data) ? raw.data : [];

  for (const m of rows) {
    if (!m?.id) continue;
    const fullId = String(m.id).trim();
    const slash = fullId.indexOf('/');
    const vendor = slash > 0 ? fullId.slice(0, slash).toLowerCase() : 'openrouter';
    // 跳过 ~xxx（OpenRouter 的 latest 别名）与 :batch 之类的变体，它们不是可直接调用的模型名
    if (vendor.startsWith('~') || fullId.includes(':')) continue;
    const directBase = OPENROUTER_VENDOR_BASE[vendor];
    // 有直连地址的厂商：去掉前缀，name 就是上游真正的 model 参数
    // 没有直连地址的：保留完整 id，走 OpenRouter 转发地址
    const name = directBase ? fullId.slice(slash + 1) : fullId;
    if (!name || seen.has(name)) continue;
    seen.add(name);

    const pricing = m.pricing || {};
    const params: string[] = Array.isArray(m.supported_parameters) ? m.supported_parameters : [];

    list.push({
      name,
      vendor,
      baseUrl: directBase || OPENROUTER_BASE,
      type: inferOpenRouterType(m),
      channelType: 'openai',
      contextWindow: num(m.context_length ?? m.top_provider?.context_length),
      maxOutput: num(m.top_provider?.max_completion_tokens),
      cacheHitPrice: perMillion(pricing.input_cache_read),
      cacheMissPrice: perMillion(pricing.prompt),
      outputPrice: perMillion(pricing.completion),
      supportFunction: params.includes('tools'),
      supportStream: true,
      description: clampText(m.description),
      source: 'openrouter',
    });
  }
  return list.sort((a, b) => a.vendor.localeCompare(b.vendor) || a.name.localeCompare(b.name));
}

// ============ LiteLLM ============

const LITELLM_MODE_MAP: Record<string, string> = {
  chat: 'chat',
  responses: 'chat',
  embedding: 'embedding',
  image_generation: 'image',
  video_generation: 'video',
};

export function normalizeLiteLLM(raw: Record<string, any>): CatalogModel[] {
  const list: CatalogModel[] = [];
  const seen = new Set<string>();
  const now = Date.now();

  for (const [key, v] of Object.entries(raw || {})) {
    if (!v || typeof v !== 'object') continue;

    const provider = String(v.litellm_provider || '').toLowerCase();
    const baseUrl = LITELLM_PROVIDER_BASE[provider];
    if (!baseUrl) continue;

    const type = LITELLM_MODE_MAP[String(v.mode || '').toLowerCase()];
    if (!type) continue;

    // 已过期的模型不导入
    if (v.deprecation_date) {
      const t = new Date(v.deprecation_date).getTime();
      if (Number.isFinite(t) && t < now) continue;
    }

    if (key.split('/').length > 2) continue; // 跳过深层变体
    const name = key.split('/').pop() || '';
    if (!name || seen.has(name)) continue;
    seen.add(name);

    list.push({
      name,
      vendor: provider,
      baseUrl,
      type,
      channelType: 'openai',
      contextWindow: num(v.max_input_tokens),
      maxOutput: num(v.max_output_tokens),
      cacheHitPrice: perMillion(v.cache_read_input_token_cost),
      cacheMissPrice: perMillion(v.input_cost_per_token),
      outputPrice: perMillion(v.output_cost_per_token),
      supportFunction: !!v.supports_function_calling,
      supportStream: true,
      description: clampText(
        [v.mode, v.supports_vision ? 'vision' : '', v.supports_reasoning ? 'reasoning' : '']
          .filter(Boolean)
          .join(' / '),
      ),
      source: 'litellm',
    });
  }
  return list.sort((a, b) => a.vendor.localeCompare(b.vendor) || a.name.localeCompare(b.name));
}

export function normalizeBySource(source: CatalogSource, raw: any): CatalogModel[] {
  return source === 'openrouter' ? normalizeOpenRouter(raw) : normalizeLiteLLM(raw);
}
