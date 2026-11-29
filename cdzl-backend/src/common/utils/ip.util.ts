import { Request } from 'express';

/**
 * 提取客户端真实 IP。
 *
 * 链路：公网 → 47 网关 nginx（注入 X-Client-IP=$remote_addr）
 *      → frp 隧道 → .88 前端 nginx → backend
 *
 * 【2026-11-29 安全加固】旧实现无条件取 X-Forwarded-For 的第一个值，
 * 而该头完全由客户端控制。实测伪造 `X-Forwarded-For: 9.9.9.9` 后，
 * login_attempts 里记录的就是 9.9.9.9 —— 攻击者每次换一个假 IP 就能
 * 绕过「5 次失败锁 15 分钟」，审计日志也全是假 IP。
 *
 * 现在的规则：
 * 1. 只有请求来自本机回环（即同机的前端 nginx）时才信任代理头，
 *    防止内网直连 18002 伪造来源；
 * 2. 只读 X-Client-IP（网关用 proxy_set_header 覆盖注入，客户端
 *    自带的同名头会被网关覆盖），不再读 X-Forwarded-For；
 * 3. 代理头缺失时退回 socket 真实地址。
 */
export function getClientIp(req: Request): string {
  const socketIp = (req.socket?.remoteAddress || '').replace('::ffff:', '');
  const fromLocalProxy = socketIp === '127.0.0.1' || socketIp === '::1' || socketIp === '';

  let ip: string | undefined;
  if (fromLocalProxy) {
    const raw = (req.headers['x-client-ip'] || req.headers['x-real-ip']) as
      | string
      | undefined;
    if (raw) ip = raw.split(',')[0].trim();
  }

  return (ip || socketIp || 'unknown').replace('::ffff:', '');
}
