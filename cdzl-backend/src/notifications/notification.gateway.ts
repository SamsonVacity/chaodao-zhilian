/**
 * 通知实时推送网关
 *
 * 与 AuditGateway 共用默认命名空间 '/'（NestJS 对同命名空间的多个网关
 * 复用同一个 Server），生产 nginx 已把 /socket.io/ 代理到本服务（18002），
 * 前端用 src/utils/websocket.ts 的 wsManager 连同源地址。
 *
 * 连接鉴权：握手时带 auth.token（JWT）。验通过的用户加入专属房间
 * user:<sub>，推送只发给本人房间，不做全站广播 —— 通知是私事。
 * 未认证连接不加入私人房间。已认证连接在会话失效、令牌过期或复查超时时断开。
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
import { DataSource } from 'typeorm';
import { AccountActivity } from '../auth/account-activity';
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

  private readonly activity: AccountActivity;
  private readonly checks = new WeakMap<Socket, ReturnType<typeof setTimeout>>();
  private readonly checkIntervalMs = 30000;
  private readonly checkTimeoutMs = 5000;

  private async deviceActive(owner: string, sid: string, expires: number): Promise<boolean> {
    const remaining = expires - Date.now();
    if (remaining <= 0) return false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<boolean>(resolve => {
        timer = setTimeout(() => resolve(false), Math.min(remaining, this.checkTimeoutMs));
        timer.unref();
      });
      const valid = await Promise.race([
        this.activity.state(owner, sid).then(state => state === 'active'), timeout,
      ]);
      return valid && Date.now() < expires;
    } finally {
      clearTimeout(timer);
    }
  }

  constructor(private readonly jwtService: JwtService, db: DataSource) {
    this.activity = new AccountActivity(db);
  }

  async handleConnection(client: Socket) {
    const token: string | undefined =
      (client.handshake.auth as any)?.token ||
      (client.handshake.query as any)?.token ||
      undefined;
    if (!token) return;

    try {
      const payload: any = this.jwtService.verify(token);
      // purpose 票据（MFA 临时票）不是会话凭证，不能拿来收私人推送
      if (typeof payload?.sub !== 'string' || !payload.sub.trim() || payload.purpose ||
          (payload.tokenUse && payload.tokenUse !== 'access') ||
          typeof payload.sid !== 'string' || !payload.sid.trim() || !Number.isFinite(payload.exp)) {
        client.disconnect(true);
        return;
      }
      const { sub, sid, exp } = payload;
      const expires = exp * 1000;
      if (!Number.isSafeInteger(expires) || expires <= Date.now()) { client.disconnect(true); return; }
      const active = () => this.deviceActive(sub, sid, expires);
      if (!(await active())) {
        client.disconnect(true);
        return;
      }
      if (!client.connected) return;
      const room = `user:${payload.sub}`;
      await client.join(room);
      if (!client.connected) return;
      if (Date.now() >= expires) {
        client.disconnect(true);
        return;
      }
      (client as any).cdzlUserId = payload.sub;
      const schedule = () => {
        const delay = Math.max(0, Math.min(this.checkIntervalMs, expires - Date.now()));
        const timer = setTimeout(async () => {
          if (!client.connected) return;
          try {
            if (await active()) {
              if (client.connected) schedule();
              return;
            }
          } catch { /* Session storage unavailable: do not continue private delivery. */ }
          client.disconnect(true);
        }, delay);
        timer.unref();
        this.checks.set(client, timer);
      };
      schedule();
      this.logger.debug(`通知推送已鉴权: ${room}`);
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    clearTimeout(this.checks.get(client));
    this.checks.delete(client);
    if ((client as any).cdzlUserId) {
      client.leave(`user:${(client as any).cdzlUserId}`);
    }
  }

  /** 只推给某个用户的房间 */
  emitToUser(userId: string, notification: Notification) {
    this.server.to(`user:${userId}`).emit('notification', notification);
  }
}