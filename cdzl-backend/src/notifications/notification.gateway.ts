/**
 * 通知实时推送网关
 *
 * 与 AuditGateway 共用默认命名空间 '/'（NestJS 对同命名空间的多个网关
 * 复用同一个 Server），生产 nginx 已把 /socket.io/ 代理到本服务（18002），
 * 前端用 src/utils/websocket.ts 的 wsManager 连同源地址。
 *
 * 连接鉴权：握手时带 auth.token（JWT）。验通过的用户加入专属房间
 * user:<sub>，推送只发给本人房间，不做全站广播 —— 通知是私事。
 * 验不过的连接保持挂着但不进任何房间，收不到私人事件。
 */
import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Notification } from './notification.entity';

@Injectable()
@WebSocketGateway({
  cors: {
    origin: true,
    credentials: true,
  },
})
export class NotificationGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(NotificationGateway.name);

  constructor(private readonly jwtService: JwtService) {}

  handleConnection(client: Socket) {
    const token: string | undefined =
      (client.handshake.auth as any)?.token ||
      (client.handshake.query as any)?.token ||
      undefined;
    if (!token) return;

    try {
      const payload: any = this.jwtService.verify(token);
      // purpose 票据（MFA 临时票）不是会话凭证，不能拿来收私人推送
      if (!payload?.sub || payload.purpose) return;
      const room = `user:${payload.sub}`;
      client.join(room);
      (client as any).cdzlUserId = payload.sub;
      this.logger.debug(`通知推送已鉴权: ${room}`);
    } catch {
      // 验不过就挂着不进房间；前端会在重新登录后重建连接
    }
  }

  handleDisconnect(client: Socket) {
    if ((client as any).cdzlUserId) {
      client.leave(`user:${(client as any).cdzlUserId}`);
    }
  }

  /** 只推给某个用户的房间 */
  emitToUser(userId: string, notification: Notification) {
    this.server.to(`user:${userId}`).emit('notification', notification);
  }
}