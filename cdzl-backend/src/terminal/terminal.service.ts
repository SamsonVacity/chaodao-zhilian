import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SshHost } from './entities/ssh-host.entity';
import { SshKey } from './entities/ssh-key.entity';
import { generateKeyPair, createPublicKey, createHash } from 'crypto';
import { promisify } from 'util';

const generateKeyPairAsync = promisify(generateKeyPair);

@Injectable()
export class TerminalService {
  private readonly logger = new Logger(TerminalService.name);

  constructor(
    @InjectRepository(SshHost)
    private hostRepo: Repository<SshHost>,
    @InjectRepository(SshKey)
    private keyRepo: Repository<SshKey>,
  ) {}

  async findAllHosts(): Promise<SshHost[]> {
    return this.hostRepo.find({ order: { createdAt: 'DESC' } });
  }

  async findHostById(id: string): Promise<SshHost | null> {
    return this.hostRepo.findOne({ where: { id }, select: ['id', 'name', 'hostname', 'port', 'username', 'authType', 'keyId', 'passwordEncrypted', 'groupName', 'remark', 'createdAt', 'updatedAt'] });
  }

  async createHost(data: Partial<SshHost>): Promise<SshHost> {
    const host = this.hostRepo.create(data);
    return this.hostRepo.save(host);
  }

  async updateHost(id: string, data: Partial<SshHost>): Promise<SshHost> {
    const host = await this.hostRepo.findOneBy({ id });
    if (!host) throw new NotFoundException('主机不存在');
    Object.assign(host, data);
    return this.hostRepo.save(host);
  }

  async deleteHost(id: string): Promise<{ deleted: boolean }> {
    const host = await this.hostRepo.findOneBy({ id });
    if (!host) throw new NotFoundException('主机不存在');
    await this.hostRepo.remove(host);
    return { deleted: true };
  }

  async findAllKeys(): Promise<SshKey[]> {
    return this.keyRepo.find({ order: { createdAt: 'DESC' } });
  }

  async findKeyById(id: string): Promise<SshKey | null> {
    return this.keyRepo.findOne({ where: { id }, select: ['id', 'name', 'type', 'publicKey', 'privateKeyEncrypted', 'fingerprint', 'createdAt'] });
  }

  async createKey(data: Partial<SshKey>): Promise<SshKey> {
    const key = this.keyRepo.create(data);
    return this.keyRepo.save(key);
  }

  async deleteKey(id: string): Promise<{ deleted: boolean }> {
    const key = await this.keyRepo.findOneBy({ id });
    if (!key) throw new NotFoundException('密钥不存在');
    await this.keyRepo.remove(key);
    return { deleted: true };
  }

  async generateKeyPair(type: 'ed25519' | 'rsa' = 'ed25519'): Promise<{ publicKey: string; privateKey: string; fingerprint: string }> {
    const keyType = type === 'ed25519' ? 'ed25519' : 'rsa';
    const options: any = { publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } };
    if (keyType === 'rsa') {
      options.modulusLength = 4096;
    }

    const { publicKey, privateKey } = await generateKeyPairAsync(keyType, options);

    const parsedKey = createPublicKey(publicKey);
    const sshPublicKey = parsedKey.export({ type: 'spki', format: 'der' });
    const fingerprint = createHash('sha256').update(sshPublicKey).digest('hex');

    return { publicKey, privateKey, fingerprint };
  }
}
