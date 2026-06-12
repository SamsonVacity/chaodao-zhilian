import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SshHost } from './entities/ssh-host.entity';
import { SshKey } from './entities/ssh-key.entity';

@Injectable()
export class TerminalService {
  constructor(
    @InjectRepository(SshHost)
    private hostRepo: Repository<SshHost>,
    @InjectRepository(SshKey)
    private keyRepo: Repository<SshKey>,
  ) {}

  async findAllHosts() {
    return this.hostRepo.find({ order: { createdAt: 'DESC' } });
  }

  async findHostById(id: string) {
    return this.hostRepo.findOneBy({ id });
  }

  async createHost(data: Partial<SshHost>) {
    const host = this.hostRepo.create(data);
    return this.hostRepo.save(host);
  }

  async updateHost(id: string, data: Partial<SshHost>) {
    await this.hostRepo.update(id, data);
    return this.hostRepo.findOneBy({ id });
  }

  async deleteHost(id: string) {
    await this.hostRepo.delete(id);
  }

  async findAllKeys() {
    return this.keyRepo.find({ order: { createdAt: 'DESC' } });
  }

  async createKey(data: Partial<SshKey>) {
    const key = this.keyRepo.create(data);
    return this.keyRepo.save(key);
  }

  async deleteKey(id: string) {
    await this.keyRepo.delete(id);
  }

  async findKeyById(id: string) {
    return this.keyRepo.findOneBy({ id });
  }
}
