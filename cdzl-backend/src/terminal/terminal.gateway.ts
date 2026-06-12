import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Server, Socket } from 'socket.io';
import { TerminalService } from './terminal.service';
import * as ssh2 from 'ssh2';

interface TerminalSession {
  sshClient: ssh2.Client;
  stream?: ssh2.ClientChannel;
}

@WebSocketGateway({ cors: { origin: true, credentials: true }, namespace: '/terminal' })
export class TerminalGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(TerminalGateway.name);
  private sessions = new Map<string, TerminalSession>();
  private heartbeatTimers = new Map<string, NodeJS.Timeout>();

  constructor(
    private terminalService: TerminalService,
    private jwtService: JwtService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const token = client.handshake.auth?.token || client.handshake.query?.token;
      if (!token) {
        this.logger.warn(`Terminal connection rejected: no token from ${client.id}`);
        client.emit('error', { message: '未提供认证 Token' });
        client.disconnect(true);
        return;
      }

      const payload = this.jwtService.verify(token as string);
      (client as any).user = { id: payload.sub, username: payload.username, role: payload.role };
      this.logger.log(`Terminal client connected: ${client.id} (user: ${payload.username})`);

      this.startHeartbeat(client);
    } catch (err) {
      this.logger.warn(`Terminal connection rejected: invalid token from ${client.id}`);
      client.emit('error', { message: 'Token 无效或已过期' });
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Terminal client disconnected: ${client.id}`);
    this.stopHeartbeat(client.id);
    this.cleanupSession(client.id);
  }

  @SubscribeMessage('connect')
  async handleConnect(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { hostId: string },
  ) {
    const host = await this.terminalService.findHostById(data.hostId);
    if (!host) {
      client.emit('error', { message: '主机不存在' });
      return;
    }

    this.cleanupSession(client.id);

    const sshClient = new ssh2.Client();
    const session: TerminalSession = { sshClient };
    this.sessions.set(client.id, session);

    sshClient.on('ready', () => {
      client.emit('connected');
      const shellOpts: ssh2.PseudoTtyOptions = { term: 'xterm-256color', cols: 120, rows: 30 };
      sshClient.shell(shellOpts, (err, stream) => {
        if (err) {
          client.emit('error', { message: err.message });
          this.cleanupSession(client.id);
          return;
        }

        session.stream = stream;

        stream.on('data', (chunk: Buffer) => {
          client.emit('output', chunk.toString('utf-8'));
        });

        stream.stderr.on('data', (chunk: Buffer) => {
          client.emit('output', chunk.toString('utf-8'));
        });

        stream.on('close', () => {
          client.emit('disconnected');
          this.cleanupSession(client.id);
        });
      });
    });

    sshClient.on('error', (err) => {
      this.logger.error(`SSH error for ${client.id}: ${err.message}`);
      client.emit('error', { message: err.message });
      this.cleanupSession(client.id);
    });

    const connectConfig: ssh2.ConnectConfig = {
      host: host.hostname,
      port: host.port,
      username: host.username,
      readyTimeout: 10000,
      keepaliveInterval: 10000,
    };

    if (host.authType === 'key' && host.keyId) {
      const key = await this.terminalService.findKeyById(host.keyId);
      if (key?.privateKeyEncrypted) {
        connectConfig.privateKey = key.privateKeyEncrypted;
      }
    } else if (host.passwordEncrypted) {
      connectConfig.password = host.passwordEncrypted;
    }

    sshClient.connect(connectConfig);
  }

  @SubscribeMessage('input')
  handleInput(@ConnectedSocket() client: Socket, @MessageBody() data: string) {
    const session = this.sessions.get(client.id);
    if (session?.stream) {
      session.stream.write(data);
    }
  }

  @SubscribeMessage('resize')
  handleResize(@ConnectedSocket() client: Socket, @MessageBody() data: { cols: number; rows: number }) {
    const session = this.sessions.get(client.id);
    if (session?.stream) {
      session.stream.setWindow(data.rows, data.cols, 0, 0);
    }
  }

  private startHeartbeat(client: Socket) {
    const interval = setInterval(() => {
      client.emit('ping');
    }, 30000);
    this.heartbeatTimers.set(client.id, interval);

    client.on('pong', () => {
      // client alive
    });
  }

  private stopHeartbeat(clientId: string) {
    const timer = this.heartbeatTimers.get(clientId);
    if (timer) {
      clearInterval(timer);
      this.heartbeatTimers.delete(clientId);
    }
  }

  private cleanupSession(clientId: string) {
    const session = this.sessions.get(clientId);
    if (session) {
      try { session.stream?.close(); } catch {}
      try { session.sshClient.end(); } catch {}
      this.sessions.delete(clientId);
    }
  }
}
