/**
 * 全局审计拦截器
 *
 * 存在的意义：审计日志最大的问题从来不是「字段不够多」，而是「漏记」。
 * 以前靠每个 controller 手写 audit.log()，30 多个写接口只覆盖了 8 个，
 * 剩下的删除用户、改权限、删邀请码这些高危操作全是黑的。
 *
 * 现在改成：所有写请求自动进审计，业务层只需要补充「业务语义」（可选的 before/after）。
 *   1. 请求进来建立 AsyncLocalStorage 上下文
 *   2. 业务代码里的 audit.log() 检测到上下文 → 只标注，不落库
 *   3. 响应完成（成功或失败）→ 合并请求事实与业务语义，写一条完整记录
 *
 * 好处：一次操作只有一条记录，既有路径/状态码/耗时，也有业务含义和变更对比。
 */
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { randomUUID } from 'node:crypto';
import { AuditService } from './audit.service';
import { AuditContext, auditAls } from './audit-context';
import { shouldAudit } from './audit-rules';

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly audit: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    // WebSocket / RPC 不走这里
    if (context.getType() !== 'http') return next.handle();

    const req: any = context.switchToHttp().getRequest();
    const res: any = context.switchToHttp().getResponse();

    if (!shouldAudit(req.method, req.originalUrl || req.url, req.body)) {
      return next.handle();
    }

    const ctx: AuditContext = {
      requestId: (req.headers?.['x-request-id'] as string) || randomUUID(),
      meta: {},
      hasBusinessLog: false,
      startAt: Date.now(),
    };

    // 挂到 req 上，方便业务层在极端情况下直接读
    req.audit = ctx;

    return new Observable(subscriber => {
      // 必须在 run() 内部发起订阅，AsyncLocalStorage 才能沿 handler 的异步链传播下去
      auditAls.run(ctx, () => {
        next
          .handle()
          .pipe(
            catchError((err: any) => {
              ctx.error = err;
              throw err;
            }),
          )
          .subscribe({
            next: v => subscriber.next(v),
            error: e => {
              ctx.error = ctx.error || e;
              // 响应已经发出去了，落库放在这里做，避免影响异常处理链路
              void this.audit.persistFromRequest(req, res, ctx);
              subscriber.error(e);
            },
            complete: () => {
              void this.audit.persistFromRequest(req, res, ctx);
              subscriber.complete();
            },
          });
      });
    });
  }
}
