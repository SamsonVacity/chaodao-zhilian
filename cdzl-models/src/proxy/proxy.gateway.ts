import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as jwt from 'jsonwebtoken';
import { Token, TokenStatus } from '../tokens/token.entity';

interface WsClient {
  socket: Socket;
  tokenId?: number;
  tokenName?: string;
  userId?: string;
  authenticated: boolean;
}

@WebSocketGateway({
  cors: { origin: '*' },
  namespace: '/ws',
  transports: ['websocket', 'polling'],
})
export class ProxyGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(ProxyGateway.name);
  private readonly jwtSecret = process.env.JWT_SECRET || '';
  private clients = new Map<string, WsClient>();

  @WebSocketServer()
  server: Server;

  constructor(
    @InjectRepository(Token)
    private readonly tokenRepo: Repository<Token>,
  ) {}

  handleConnection(client: Socket) {
    this.logger.debug(`WebSocket 连接: ${client.id}`);
    this.clients.set(client.id, {
      socket: client,
      authenticated: false,
    });

    setTimeout(() => {
      const wsClient = this.clients.get(client.id);
      if (wsClient && !wsClient.authenticated) {
        client.emit('error', { message: '认证超时' });
        client.disconnect(true);
      }
    }, 10000);
  }

  handleDisconnect(client: Socket) {
    this.logger.debug(`WebSocket 断开: ${client.id}`);
    this.clients.delete(client.id);
  }

  @SubscribeMessage('auth')
  async handleAuth(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { token?: string },
  ) {
    const authKey = data?.token || client.handshake.auth?.token || client.handshake.headers?.authorization?.replace('Bearer ', '');

    if (!authKey) {
      client.emit('error', { message: '缺少认证令牌' });
      client.disconnect(true);
      return;
    }

    const isJwt = authKey.startsWith('eyJ');

    if (isJwt) {
      try {
        const payload = jwt.verify(authKey, this.jwtSecret) as any;
        const wsClient = this.clients.get(client.id);
        if (wsClient) {
          wsClient.authenticated = true;
          wsClient.userId = payload.sub || payload.userId;
          client.emit('authenticated', { userId: wsClient.userId });
        }
      } catch {
        client.emit('error', { message: 'JWT 无效或已过期' });
        client.disconnect(true);
      }
      return;
    }

    const token = await this.tokenRepo.findOne({ where: { key: authKey } });
    if (!token || token.status !== TokenStatus.ENABLED) {
      client.emit('error', { message: 'API Key 无效或已禁用' });
      client.disconnect(true);
      return;
    }

    const wsClient = this.clients.get(client.id);
    if (wsClient) {
      wsClient.authenticated = true;
      wsClient.tokenId = token.id;
      wsClient.tokenName = token.name;
      client.emit('authenticated', { tokenId: token.id, name: token.name });
    }
  }

  @SubscribeMessage('subscribe')
  handleSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { channels?: string[] },
  ) {
    const wsClient = this.clients.get(client.id);
    if (!wsClient?.authenticated) {
      client.emit('error', { message: '请先认证' });
      return;
    }

    const channels = data?.channels || ['all'];
    for (const channel of channels) {
      client.join(`channel:${channel}`);
    }
    client.emit('subscribed', { channels });
  }

  broadcastToChannel(channel: string, event: string, data: any) {
    this.server.to(`channel:${channel}`).emit(event, data);
  }

  broadcast(event: string, data: any) {
    this.server.emit(event, data);
  }

  getConnectedClients(): number {
    return this.clients.size;
  }

  getAuthenticatedClients(): number {
    return Array.from(this.clients.values()).filter(c => c.authenticated).length;
  }
}
