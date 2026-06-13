import {
  WebSocketGateway,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as http from 'http';
import * as ssh2 from 'ssh2';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { TerminalService } from './terminal.service';
import { WebSocket, WebSocketServer } from 'ws';

interface PersistedSession {
  sshClient: ssh2.Client;
  stream?: ssh2.ClientChannel;
  user?: { id: string; username: string; role: string };
  hostId?: string;
  lastActivity: number;
  cleanupTimer?: ReturnType<typeof setTimeout>;
}

const KNOWN_HOSTS_FILE = process.env.KNOWN_HOSTS_FILE || '/data/ssh_known_hosts.json';

interface KnownHost {
  hostname: string;
  port: number;
  keyType: string;
  fingerprint: string;
  firstSeen: string;
  lastSeen: string;
}

function loadKnownHosts(): KnownHost[] {
  try {
    if (fs.existsSync(KNOWN_HOSTS_FILE)) {
      return JSON.parse(fs.readFileSync(KNOWN_HOSTS_FILE, 'utf-8'));
    }
  } catch (e) {
    // ignore
  }
  return [];
}

function saveKnownHosts(hosts: KnownHost[]) {
  const dir = path.dirname(KNOWN_HOSTS_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(KNOWN_HOSTS_FILE, JSON.stringify(hosts, null, 2));
}

function verifyHostKey(hostname: string, port: number, key: Buffer): boolean {
  // Compute fingerprint from raw host key buffer
  const fingerprint = crypto.createHash('sha256').update(key).digest('hex');
  const hosts = loadKnownHosts();

  const existing = hosts.find(h => h.hostname === hostname && h.port === port);
  if (!existing) {
    // New host, accept and record
    hosts.push({
      hostname,
      port,
      keyType: 'unknown',
      fingerprint,
      firstSeen: new Date().toISOString(),
      lastSeen: new Date().toISOString(),
    });
    saveKnownHosts(hosts);
    return true;
  }

  if (existing.fingerprint === fingerprint) {
    // Key matches, update last seen
    existing.lastSeen = new Date().toISOString();
    saveKnownHosts(hosts);
    return true;
  }

  // Key mismatch - potential MITM attack
  return false;
}

interface TerminalSession {
  sshClient: ssh2.Client;
  stream?: ssh2.ClientChannel;
  user?: { id: string; username: string; role: string };
}

@WebSocketGateway({ path: '/ws/ssh' })
export class TerminalGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(TerminalGateway.name);
  private wss: WebSocketServer;
  private wsToSession = new Map<WebSocket, string>();
  private persistedSessions = new Map<string, PersistedSession>();
  private readonly SESSION_TIMEOUT = 30 * 60 * 1000;
  private readonly PONG_TIMEOUT = 5000;

  constructor(
    private terminalService: TerminalService,
    private jwtService: JwtService,
  ) {}

  afterInit(server: any) {
    this.wss = new WebSocketServer({ noServer: true });
    this.logger.log('Terminal WebSocket gateway initialized (raw WS)');
    setInterval(() => this.cleanupStaleSessions(), 60 * 1000);
  }

  private cleanupStaleSessions() {
    const now = Date.now();
    for (const [sessionId, session] of this.persistedSessions) {
      if (now - session.lastActivity > this.SESSION_TIMEOUT) {
        this.logger.log(`Cleaning stale session: ${sessionId}`);
        this.destroySession(sessionId);
      }
    }
  }

  handleConnection(client: WebSocket, req: http.IncomingMessage) {
    try {
      const url = new URL(req.url || '', 'http://localhost');
      const token = url.searchParams.get('token') || '';
      const sessionId = url.searchParams.get('sessionId') || '';

      if (!token) {
        this.logger.warn('Terminal WS rejected: no token');
        client.close(4001, 'No token');
        return;
      }

      const payload = this.jwtService.verify(token);
      const user = { id: payload.sub, username: payload.username, role: payload.role };

      if (sessionId && this.persistedSessions.has(sessionId)) {
        const existing = this.persistedSessions.get(sessionId)!;
        existing.lastActivity = Date.now();
        if (existing.cleanupTimer) {
          clearTimeout(existing.cleanupTimer);
          existing.cleanupTimer = undefined;
        }
        this.wsToSession.set(client, sessionId);
        this.logger.log(`Terminal WS reconnected to session: ${sessionId}`);

        if (existing.stream) {
          client.send(JSON.stringify({ type: 'connected' }));
        }
      } else {
        const newSessionId = sessionId || `sess-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
        this.persistedSessions.set(newSessionId, {
          sshClient: new ssh2.Client(),
          user,
          lastActivity: Date.now(),
        });
        this.wsToSession.set(client, newSessionId);
        this.logger.log(`Terminal WS new session: ${newSessionId}`);
      }

      client.on('message', (data: Buffer) => this.handleMessage(client, data));
      client.on('close', () => this.handleDisconnect(client));
      client.on('pong', () => this.handlePong(client));
      client.on('error', (err) => {
        this.logger.error(`Terminal WS error: ${err.message}`);
        this.detachAndScheduleCleanup(client);
      });
    } catch (err: any) {
      this.logger.warn(`Terminal WS rejected: ${err.message}`);
      client.close(4003, 'Invalid token');
    }
  }

  handleDisconnect(client: WebSocket) {
    this.logger.log('Terminal WS disconnected');
    this.detachAndScheduleCleanup(client);
  }

  handlePong(client: WebSocket) {
    const sessionId = this.wsToSession.get(client);
    if (sessionId) {
      const session = this.persistedSessions.get(sessionId);
      if (session) {
        session.lastActivity = Date.now();
        (client as any).isAlive = true;
      }
    }
  }

  private detachAndScheduleCleanup(client: WebSocket) {
    const sessionId = this.wsToSession.get(client);
    this.wsToSession.delete(client);
    if (sessionId) {
      const session = this.persistedSessions.get(sessionId);
      if (session) {
        session.lastActivity = Date.now();
        if (!session.cleanupTimer) {
          session.cleanupTimer = setTimeout(() => {
            this.logger.log(`Session ${sessionId} timed out, cleaning up`);
            this.destroySession(sessionId);
          }, this.SESSION_TIMEOUT);
        }
      }
    }
  }

  private destroySession(sessionId: string) {
    const session = this.persistedSessions.get(sessionId);
    if (session) {
      try { session.stream?.close(); } catch {}
      try { session.sshClient.end(); } catch {}
      if (session.cleanupTimer) clearTimeout(session.cleanupTimer);
      this.persistedSessions.delete(sessionId);
    }
  }

  private async handleMessage(client: WebSocket, raw: Buffer) {
    let msg: any;
    try {
      msg = JSON.parse(raw.toString('utf-8'));
    } catch {
      return;
    }

    const sessionId = this.wsToSession.get(client);
    if (!sessionId) {
      this.logger.warn('Terminal WS: no session for message');
      return;
    }

    const session = this.persistedSessions.get(sessionId);
    if (!session) {
      this.logger.warn('Terminal WS: session not found');
      return;
    }

    session.lastActivity = Date.now();

    if (msg.type === 'ping') {
      if (client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify({ type: 'pong' }));
      }
      return;
    }

    this.logger.log(`Terminal WS message: type=${msg.type} hostId=${msg.hostId || '-'}`);

    if (msg.type === 'connect') {
      await this.handleConnect(client, session, msg.hostId, sessionId);
    } else if (msg.type === 'input') {
      if (session.stream) {
        session.stream.write(msg.data);
      }
    } else if (msg.type === 'resize') {
      if (session.stream) {
        session.stream.setWindow(msg.rows, msg.cols, 0, 0);
      }
    }
  }

  private async handleConnect(client: WebSocket, session: PersistedSession, hostId: string, sessionId: string) {
    this.logger.log(`Terminal WS handleConnect: hostId=${hostId} sessionId=${sessionId}`);
    let host;
    try {
      host = await this.terminalService.findHostById(hostId);
    } catch (err: any) {
      this.logger.error(`Terminal WS: findHostById error: ${err.message}`);
      if (client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify({ type: 'error', message: `查找主机失败: ${err.message}` }));
      }
      return;
    }
    if (!host) {
      this.logger.warn(`Terminal WS: host not found for id=${hostId}`);
      if (client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify({ type: 'error', message: '主机不存在' }));
      }
      return;
    }
    this.logger.log(`Terminal WS: host found: ${host.hostname}:${host.port}, user=${host.username}, authType=${host.authType}, hasPassword=${!!host.passwordEncrypted}`);

    // Close existing SSH if any
    try { session.stream?.close(); } catch {}
    try { session.sshClient.end(); } catch {}

    const sshClient = new ssh2.Client();
    session.sshClient = sshClient;

    sshClient.on('ready', () => {
      this.logger.log(`Terminal WS: SSH ready for ${host.hostname}`);
      if (client.readyState !== WebSocket.OPEN) {
        this.logger.warn('Terminal WS: client closed before SSH ready');
        sshClient.end();
        return;
      }
      client.send(JSON.stringify({ type: 'connected' }));
      const shellOpts: ssh2.PseudoTtyOptions = { term: 'xterm-256color', cols: 120, rows: 30 };
      sshClient.shell(shellOpts, (err, stream) => {
        if (err) {
          this.logger.error(`Terminal WS: shell error: ${err.message}`);
          if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify({ type: 'error', message: err.message }));
          }
          this.cleanup(client);
          return;
        }

        session.stream = stream;

        stream.on('data', (chunk: Buffer) => {
          if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify({ type: 'output', data: chunk.toString('utf-8') }));
          }
        });

        stream.stderr.on('data', (chunk: Buffer) => {
          if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify({ type: 'output', data: chunk.toString('utf-8') }));
          }
        });

        stream.on('close', () => {
          this.logger.log(`Terminal WS: SSH stream closed for ${host.hostname}`);
          if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify({ type: 'disconnected' }));
          }
          this.cleanup(client);
        });
      });
    });

    sshClient.on('error', (err) => {
      this.logger.error(`Terminal WS: SSH error for ${host?.hostname || hostId}: ${err.message}`);
      if (client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify({ type: 'error', message: `SSH 连接失败: ${err.message}` }));
      }
      this.cleanup(client);
    });

    sshClient.on('close', () => {
      this.logger.log(`Terminal WS: SSH connection closed for ${host?.hostname || hostId}`);
    });

    const connectConfig: ssh2.ConnectConfig = {
      host: host.hostname,
      port: host.port,
      username: host.username,
      readyTimeout: 10000,
      keepaliveInterval: 10000,
      hostVerifier: (key: Buffer) => {
        const accepted = verifyHostKey(host.hostname, host.port, key);
        if (!accepted) {
          this.logger.error(
            `Host key verification failed for ${host.hostname}:${host.port}. ` +
            `Expected fingerprint differs from stored key. Possible MITM attack.`
          );
        }
        return accepted;
      },
    };

    if (host.authType === 'key' && host.keyId) {
      const key = await this.terminalService.findKeyById(host.keyId);
      if (key?.privateKeyEncrypted) {
        connectConfig.privateKey = key.privateKeyEncrypted;
      } else {
        this.logger.warn(`Terminal WS: key not found for keyId=${host.keyId}`);
        if (client.readyState === WebSocket.OPEN) {
          client.send(JSON.stringify({ type: 'error', message: 'SSH 密钥未找到' }));
        }
        return;
      }
    } else if (host.passwordEncrypted) {
      connectConfig.password = host.passwordEncrypted;
    } else {
      this.logger.warn(`Terminal WS: no auth method for host ${host.hostname}`);
      if (client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify({ type: 'error', message: '未配置认证信息' }));
      }
      return;
    }

    this.logger.log(`Terminal WS: connecting SSH to ${host.username}@${host.hostname}:${host.port}`);
    sshClient.connect(connectConfig);
  }

  private cleanup(client: WebSocket) {
    const sessionId = this.wsToSession.get(client);
    this.wsToSession.delete(client);
  }

  /** Upgrade handler for NestJS HTTP server */
  handleUpgrade(req: http.IncomingMessage, socket: any, head: Buffer) {
    const url = new URL(req.url || '', 'http://localhost');
    if (url.pathname === '/ws/ssh') {
      this.wss.handleUpgrade(req, socket, head, (ws) => {
        this.handleConnection(ws, req);
      });
    } else {
      socket.destroy();
    }
  }
}
