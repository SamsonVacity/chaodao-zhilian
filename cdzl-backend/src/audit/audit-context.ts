/**
 * 审计上下文（AsyncLocalStorage）
 *
 * 目的：让任意深度的业务代码（controller / service）都能把「这次操作到底是什么意思」
 * 标注到当前 HTTP 请求上，而不用把 req 一路透传下去。
 *
 * 工作方式：
 *   AuditInterceptor 在处理每个可审计请求时建立上下文，
 *   AuditService.log() 检测到上下文存在 → 只把业务语义记进 ctx.meta（不落库），
 *   请求结束后由拦截器把「请求事实（方法/路径/状态码/耗时/IP/UA/失败原因）」
 *   与「业务语义（action/resource/变更前后快照）」合并成一条完整记录落库。
 *
 * 没有请求上下文时（定时任务、启动种子、脚本），AuditService.log() 退回直接落库，
 * 保证这两类场景也不丢日志。
 */
import { AsyncLocalStorage } from 'node:async_hooks';

export interface AuditContext {
  /** 请求唯一标识，同一次操作的所有相关记录共用 */
  requestId: string;
  /** 业务层标注的语义 */
  meta: Record<string, any>;
  /** 业务层是否显式记录过（用于判断是否需要推断兜底） */
  hasBusinessLog: boolean;
  /** 请求开始时间戳 */
  startAt: number;
  /** 处理过程中抛出的错误，由拦截器捕获后写入 */
  error?: any;
}

export const auditAls = new AsyncLocalStorage<AuditContext>();

/** 读取当前请求的审计上下文 */
export function getAuditContext(): AuditContext | undefined {
  return auditAls.getStore();
}
