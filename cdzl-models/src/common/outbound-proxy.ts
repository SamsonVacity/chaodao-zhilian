/**
 * 出网代理
 *
 * 为什么需要：
 *   .88 上访问外部 AI API（OpenAI / DeepSeek / 火山方舟…）必须走 sing-box 的
 *   本地代理（127.0.0.1:7890），直连会被掐断。
 *   但 Node 内置的 fetch（undici）**不读 HTTP_PROXY / HTTPS_PROXY 环境变量**，
 *   所以光在 compose 里配环境变量没用 —— 必须显式传 dispatcher。
 *
 * 关键点：本机/内网地址必须直连。
 *   本机上有 ollama（127.0.0.1:11434）、模型网关自己（127.0.0.1:18003）、
 *   授权代理（127.0.0.1:8791），绕一圈代理不仅更慢，还可能直接失败。
 *   所以按目标地址决定：外部 → 代理，本机 → 直连（不传 dispatcher）。
 */

import { Logger } from '@nestjs/common';
import { ProxyAgent } from 'undici';

/** 本机/内网网段：这些直连 */
const LOCAL_IPV4 = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, // Tailscale CGNAT 段
];

export function isLocalHostname(hostname: string): boolean {
  if (!hostname) return true;
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '::1' || h === '0.0.0.0') return true;
  if (LOCAL_IPV4.some((p) => p.test(h))) return true;
  return false;
}

let _proxyAgent: ProxyAgent | null = null;
let _proxyAgentUrl = '';

/** 惰性创建 ProxyAgent（undici 的 Agent 持有连接池，不要频繁新建） */
function getProxyAgent(url: string): ProxyAgent {
  if (!_proxyAgent || _proxyAgentUrl !== url) {
    _proxyAgent = new ProxyAgent({ uri: url, connectTimeout: 15000 });
    _proxyAgentUrl = url;
  }
  return _proxyAgent;
}

/**
 * 取 fetch 的 dispatcher：外部地址返回代理 agent，本机地址返回 undefined（直连）。
 * 用法：await fetch(url, { dispatcher: dispatcherFor(url) })
 */
export function dispatcherFor(url: string): ProxyAgent | undefined {
  try {
    const proxyUrl = (process.env.OUTBOUND_PROXY_URL || '').trim();
    if (!proxyUrl) return undefined;
    let hostname = '';
    try {
      hostname = new URL(url).hostname;
    } catch {
      return undefined;
    }
    if (isLocalHostname(hostname)) return undefined;
    return getProxyAgent(proxyUrl);
  } catch {
    return undefined;
  }
}

/**
 * 启动时检查代理配置。
 * @param proxyUrl 代理地址，形如 http://127.0.0.1:7890
 */
export function setupOutboundProxy(proxyUrl?: string): void {
  const logger = new Logger('OutboundProxy');
  const url = (proxyUrl || process.env.OUTBOUND_PROXY_URL || '').trim();

  if (!url) {
    logger.warn(
      '未配置 OUTBOUND_PROXY_URL — 访问外部 AI API 会失败（直连被掐断）。' +
        '本机地址（127.0.0.1 等）不受影响。',
    );
    return;
  }

  try {
    getProxyAgent(url);
    logger.log(`出网代理已就绪：${url}（外部地址走代理，本机地址直连）`);
  } catch (err: any) {
    logger.error(`出网代理配置失败（${err?.message || err}）— 外部 API 调用将不可用`);
  }
}

/**
 * 带代理的 fetch 包装。
 *
 * 为什么不用 `fetch(url, { dispatcher })`：
 *   Node 内置 fetch 的类型定义（lib.dom / @types/node）里没有 dispatcher 字段，
 *   直接传会编译不过；cast 一下虽然能过，但到处散落 cast 很难读。
 *   这里统一收口，调用方只管 fetchProxy(url, init)。
 */
export function fetchProxy(
  input: string,
  init: RequestInit & { dispatcher?: unknown } = {},
): Promise<Response> {
  const dispatcher = dispatcherFor(input);
  const merged = { ...init } as RequestInit & Record<string, unknown>;
  if (dispatcher) {
    merged.dispatcher = dispatcher;
  }
  return fetch(input, merged as RequestInit);
}
