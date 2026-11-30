import { Injectable } from '@nestjs/common';
import { EventEmitter } from 'events';
import { TOKEN_REVOKED_EVENT, TokenRevokedPayload } from './token-events';

/**
 * 令牌事件总线
 *
 * 用 Node 内置 EventEmitter 而非 @nestjs/event-emitter：
 * 后者不在依赖里，装它要多一次构建期下载，没必要。
 *
 * 存在意义是打破 TokensModule 与 GrantsModule 的循环依赖 ——
 * Grants 要监听令牌失效，Tokens 又不能直接依赖 Grants。
 */
@Injectable()
export class TokenEventBus {
  private readonly emitter = new EventEmitter();

  constructor() {
    // 授权撤销是「尽力而为」的旁路动作，监听器内部自己兜错，
    // 这里不设 uncaughtException 级别，避免一个监听器炸了影响令牌主流程。
    this.emitter.setMaxListeners(20);
  }

  emitRevoked(payload: TokenRevokedPayload) {
    this.emitter.emit(TOKEN_REVOKED_EVENT, payload);
  }

  onRevoked(handler: (payload: TokenRevokedPayload) => void | Promise<void>) {
    this.emitter.on(TOKEN_REVOKED_EVENT, handler);
  }
}
