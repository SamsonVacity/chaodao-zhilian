import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { generateKeyPair, createPublicKey, createHash } from 'crypto';
import { promisify } from 'util';

const generateKeyPairAsync = promisify(generateKeyPair);

interface SshHost {
  id: string;
  name: string;
  hostname: string;
  port: number;
  username: string;
  authType: string;
  keyId?: string;
  passwordEncrypted?: string;
  groupName: string;
  tags: string[];
  isFavorite: boolean;
  createdBy?: string;
  remark?: string;
  createdAt: Date;
  updatedAt: Date;
}

interface SshKey {
  id: string;
  name: string;
  type: string;
  publicKey: string;
  privateKeyEncrypted?: string;
  fingerprint?: string;
  createdAt: Date;
}

@Injectable()
export class TerminalService {
  private readonly logger = new Logger(TerminalService.name);

  async findHostById(id: string): Promise<SshHost | null> {
    this.logger.log(`findHostById: id=${id}`);
    try {
      const http = require('http');
      const metricsHost = process.env.METRICS_HOST || 'cdzl-metrics';
      const metricsPort = process.env.METRICS_PORT || '18004';
      const url = `http://${metricsHost}:${metricsPort}/api/hosts`;
      this.logger.log(`findHostById: fetching from ${url}`);
      const data = await new Promise<any>((resolve, reject) => {
        const req = http.get(url, (res: any) => {
          let body = '';
          res.on('data', (chunk: Buffer) => body += chunk.toString());
          res.on('end', () => {
            if (res.statusCode !== 200) {
              this.logger.error(`findHostById: metrics service returned ${res.statusCode}: ${body.slice(0, 200)}`);
              reject(new Error(`metrics service returned ${res.statusCode}`));
              return;
            }
            try { resolve(JSON.parse(body)); } catch (e) {
              this.logger.error(`findHostById: JSON parse error: ${e}`);
              resolve(null);
            }
          });
        });
        req.on('error', (e: Error) => {
          this.logger.error(`findHostById: HTTP error: ${e.message}`);
          reject(e);
        });
        req.setTimeout(5000, () => {
          req.destroy();
          reject(new Error('metrics service timeout'));
        });
      });
      if (!data?.data) {
        this.logger.warn(`findHostById: no data from metrics service`);
        return null;
      }
      const h = data.data.find((x: any) => x.id === id);
      if (!h) {
        this.logger.warn(`findHostById: host not found in ${data.data.length} hosts, id=${id}`);
        return null;
      }
      return {
        id: h.id,
        name: h.name,
        hostname: h.hostname,
        port: h.port,
        username: h.username,
        authType: h.auth_type || h.authType || 'password',
        keyId: h.key_id || h.keyId || null,
        passwordEncrypted: h.password || h.passwordEncrypted || null,
        groupName: h.group_name || h.groupName || 'default',
        tags: h.tags || [],
        isFavorite: h.is_favorite || h.isFavorite || false,
        createdBy: h.created_by || h.createdBy || null,
        remark: h.remark || null,
        createdAt: h.created_at || h.createdAt || new Date(),
        updatedAt: h.updated_at || h.updatedAt || new Date(),
      } as SshHost;
    } catch (err) {
      this.logger.error(`获取主机失败: ${err}`);
      return null;
    }
  }

  async findKeyById(id: string): Promise<SshKey | null> {
    try {
      const http = require('http');
      const metricsHost = process.env.METRICS_HOST || 'cdzl-metrics';
      const metricsPort = process.env.METRICS_PORT || '18004';
      const url = `http://${metricsHost}:${metricsPort}/api/ssh-keys/${id}`;
      const data = await new Promise<any>((resolve, reject) => {
        const req = http.get(url, (res: any) => {
          let body = '';
          res.on('data', (chunk: Buffer) => body += chunk.toString());
          res.on('end', () => {
            if (res.statusCode !== 200) {
              this.logger.error(`findKeyById: metrics service returned ${res.statusCode}: ${body.slice(0, 200)}`);
              reject(new Error(`metrics service returned ${res.statusCode}`));
              return;
            }
            try { resolve(JSON.parse(body)); } catch { resolve(null); }
          });
        });
        req.on('error', (e: Error) => {
          this.logger.error(`findKeyById: HTTP error: ${e.message}`);
          reject(e);
        });
        req.setTimeout(5000, () => {
          req.destroy();
          reject(new Error('metrics service timeout'));
        });
      });
      if (!data?.data) return null;
      const k = data.data;
      return {
        id: k.id,
        name: k.name,
        type: k.type || 'ed25519',
        publicKey: k.public_key || k.publicKey || '',
        privateKeyEncrypted: k.private_key || k.privateKeyEncrypted || null,
        fingerprint: k.fingerprint || null,
        createdAt: k.created_at || k.createdAt || new Date(),
      } as SshKey;
    } catch (err) {
      this.logger.error(`获取密钥失败: ${err}`);
      return null;
    }
  }

  async testConnection(id: string): Promise<{ status: string; message: string }> {
    const host = await this.findHostById(id);
    if (!host) throw new NotFoundException('主机不存在');

    const fs = require('fs');
    const path = require('path');
    const KNOWN_HOSTS_FILE = process.env.KNOWN_HOSTS_FILE || '/data/ssh_known_hosts.json';

    const loadKnownHosts = () => {
      try {
        if (fs.existsSync(KNOWN_HOSTS_FILE)) {
          return JSON.parse(fs.readFileSync(KNOWN_HOSTS_FILE, 'utf-8'));
        }
      } catch {}
      return [];
    };

    const saveKnownHosts = (hosts: any[]) => {
      const dir = path.dirname(KNOWN_HOSTS_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(KNOWN_HOSTS_FILE, JSON.stringify(hosts, null, 2));
    };

    return new Promise((resolve) => {
      const ssh = new (require('ssh2').Client)();
      const timeout = setTimeout(() => {
        ssh.end();
        resolve({ status: 'error', message: '连接超时 (10s)' });
      }, 10000);

      ssh.on('ready', () => {
        clearTimeout(timeout);
        ssh.end();
        resolve({ status: 'ok', message: '连接成功' });
      });

      ssh.on('error', (err: Error) => {
        clearTimeout(timeout);
        resolve({ status: 'error', message: err.message });
      });

      const config: any = {
        host: host.hostname,
        port: host.port,
        username: host.username,
        readyTimeout: 10000,
        hostVerifier: (key: any) => {
          const fingerprint = createHash('sha256').update(key).digest('hex');
          const hosts = loadKnownHosts();
          const existing = hosts.find((h: any) => h.hostname === host.hostname && h.port === host.port);
          if (!existing) {
            hosts.push({ hostname: host.hostname, port: host.port, keyType: key.type, fingerprint, firstSeen: new Date().toISOString(), lastSeen: new Date().toISOString() });
            saveKnownHosts(hosts);
            return true;
          }
          if (existing.fingerprint === fingerprint) {
            existing.lastSeen = new Date().toISOString();
            saveKnownHosts(hosts);
            return true;
          }
          return false;
        },
      };

      if (host.authType === 'key' && host.keyId) {
        this.findKeyById(host.keyId).then((key) => {
          if (key?.privateKeyEncrypted) config.privateKey = key.privateKeyEncrypted;
          ssh.connect(config);
        }).catch(() => {
          clearTimeout(timeout);
          resolve({ status: 'error', message: '密钥加载失败' });
        });
      } else if (host.passwordEncrypted) {
        config.password = host.passwordEncrypted;
        ssh.connect(config);
      } else {
        clearTimeout(timeout);
        resolve({ status: 'error', message: '未配置认证信息' });
      }
    });
  }

  async generateKeyPair(keyType: string = 'ed25519'): Promise<{ publicKey: string; privateKey: string; fingerprint: string }> {
    const options: any = {
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    };
    if (keyType === 'rsa') {
      options.modulusLength = 4096;
    }

    const result = await generateKeyPairAsync(keyType as any, options);
    const publicKey = result.publicKey as string;
    const privateKey = result.privateKey as string;

    const parsedKey = createPublicKey(publicKey);
    const derKey = parsedKey.export({ type: 'spki', format: 'der' });
    const fingerprint = createHash('sha256').update(derKey).digest('hex');

    return { publicKey, privateKey, fingerprint };
  }
}
