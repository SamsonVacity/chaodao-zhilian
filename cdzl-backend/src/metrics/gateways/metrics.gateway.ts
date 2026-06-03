import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';
import { MetricsService } from '../metrics.service';

@WebSocketGateway({
  namespace: '/metrics',
  cors: {
    origin: true,
    credentials: true,
  },
})
export class MetricsGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(MetricsGateway.name);
  private clientSubscriptions = new Map<string, Set<string>>();

  constructor(private metricsService: MetricsService) {}

  handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);
    this.clientSubscriptions.set(client.id, new Set());
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
    this.clientSubscriptions.delete(client.id);
  }

  @SubscribeMessage('subscribe')
  handleSubscribe(client: Socket, serverId: string) {
    const subscriptions = this.clientSubscriptions.get(client.id);
    if (subscriptions) {
      subscriptions.add(serverId);
    }
    client.join(`server:${serverId}`);
    this.logger.log(`Client ${client.id} subscribed to ${serverId}`);
    return { event: 'subscribed', data: { serverId } };
  }

  @SubscribeMessage('unsubscribe')
  handleUnsubscribe(client: Socket, serverId: string) {
    const subscriptions = this.clientSubscriptions.get(client.id);
    if (subscriptions) {
      subscriptions.delete(serverId);
    }
    client.leave(`server:${serverId}`);
    return { event: 'unsubscribed', data: { serverId } };
  }

  @SubscribeMessage('getLatest')
  async handleGetLatest(client: Socket, serverId: string) {
    const metric = await this.metricsService.getLatest(serverId);
    client.emit('metricUpdate', metric);
  }

  /**
   * 向订阅了该服务器的客户端广播指标更新
   */
  broadcastMetricUpdate(serverId: string, metric: any) {
    this.server.to(`server:${serverId}`).emit('metricUpdate', {
      serverId,
      ...metric,
      timestamp: Date.now(),
    });
  }

  /**
   * 向所有连接的客户端广播系统告警
   */
  broadcastAlert(serverId: string, alert: any) {
    this.server.to(`server:${serverId}`).emit('alert', {
      serverId,
      ...alert,
      timestamp: Date.now(),
    });
  }
}