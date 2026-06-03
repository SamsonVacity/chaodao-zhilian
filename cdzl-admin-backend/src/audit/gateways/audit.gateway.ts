import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';

@WebSocketGateway({
  namespace: '/audit',
  cors: {
    origin: true,
    credentials: true,
  },
})
export class AuditGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(AuditGateway.name);

  handleConnection(client: Socket) {
    this.logger.log(`Client connected to audit: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected from audit: ${client.id}`);
  }

  /**
   * 广播新的审计日志给所有连接的客户端
   */
  broadcastNewLog(log: any) {
    this.server.emit('newLog', {
      ...log,
      timestamp: Date.now(),
    });
  }
}
