import { Request } from 'express';

/**
 * 从请求中提取客户端真实 IP 地址
 *
 * 优先级：X-Forwarded-For（第一个）> X-Real-IP > req.ip
 * 自动去除 IPv6-mapped IPv4 前缀 ::ffff:
 */
export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  let ip: string | undefined;

  if (forwarded) {
    // X-Forwarded-For 可能有多个 IP，取第一个（离客户端最近的）
    ip = Array.isArray(forwarded) ? forwarded[0] : forwarded.split(',')[0]?.trim();
  }

  if (!ip) {
    ip = (req.headers['x-real-ip'] as string) || req.ip;
  }

  // 去除 IPv6-mapped IPv4 前缀
  return ip?.replace('::ffff:', '') || 'unknown';
}
