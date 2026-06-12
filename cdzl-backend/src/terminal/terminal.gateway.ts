import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { TerminalService } from './terminal.service';
import * as ssh2 from 'ssh2';

@WebSocketGateway({ cors: true, namespace: '/terminal' })
export class TerminalGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private sessions = new Map<string, ssh2.Client>();

  constructor(private terminalService: TerminalService) {}

  handleConnection(client: Socket) {
    console.log(`Terminal client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    console.log(`Terminal client disconnected: ${client.id}`);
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
    this.sessions.set(client.id, sshClient);

    sshClient.on('ready', () => {
      client.emit('connected');
      sshClient.shell({ term: 'xterm-256color', cols: 120, rows: 30 }, (err, stream) => {
        if (err) {
          client.emit('error', { message: err.message });
          return;
        }

        stream.on('data', (data: Buffer) => {
          client.emit('output', data.toString('utf-8'));
        });

        stream.stderr.on('data', (data: Buffer) => {
          client.emit('output', data.toString('utf-8'));
        });

        stream.on('close', () => {
          client.emit('disconnected');
          this.cleanupSession(client.id);
        });

        client.on('input', (input: string) => {
          stream.write(input);
        });

        client.on('resize', (size: { cols: number; rows: number }) => {
          stream.setWindow(size.rows, size.cols, 0, 0);
        });
      });
    });

    sshClient.on('error', (err) => {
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
    // Handled in connect via client.on('input')
  }

  @SubscribeMessage('resize')
  handleResize(@ConnectedSocket() client: Socket, @MessageBody() data: { cols: number; rows: number }) {
    // Handled in connect via client.on('resize')
  }

  private cleanupSession(clientId: string) {
    const client = this.sessions.get(clientId);
    if (client) {
      try { client.end(); } catch {}
      this.sessions.delete(clientId);
    }
  }
}
