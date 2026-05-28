import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User, UserRole } from './entities/user.entity';
import * as bcrypt from 'bcrypt';

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private repo: Repository<User>) {}

  async findAll(query: { page?: number; limit?: number; role?: string; isActive?: boolean; search?: string }) {
    const { page = 1, limit = 20, role, isActive, search } = query;
    const qb = this.repo.createQueryBuilder('user');

    if (role) qb.andWhere('user.role = :role', { role });
    if (isActive !== undefined) qb.andWhere('user.isActive = :isActive', { isActive });
    if (search) qb.andWhere('(user.username ILIKE :s OR user.email ILIKE :s OR user.nickname ILIKE :s)', { s: `%${search}%` });

    qb.orderBy('user.createdAt', 'DESC');
    qb.skip((page - 1) * limit).take(limit);

    const [items, total] = await qb.getManyAndCount();
    return { items, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async findOne(id: string) {
    const user = await this.repo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('用户不存在');
    return user;
  }

  async findByUsername(username: string) {
    const user = await this.repo.findOne({ where: { username }, select: ['id', 'username', 'email', 'password', 'nickname', 'avatar', 'role', 'isActive', 'lastLoginAt', 'createdAt', 'updatedAt'] });
    if (!user) throw new NotFoundException('用户不存在');
    return user;
  }

  async create(data: Partial<User>) {
    const exists = await this.repo.findOne({ where: [{ username: data.username }, { email: data.email }] });
    if (exists) throw new ConflictException('用户名或邮箱已存在');
    const user = this.repo.create(data);
    if (data.password) user.password = await bcrypt.hash(data.password, 10);
    return this.repo.save(user);
  }

  async update(id: string, data: Partial<User>) {
    const user = await this.findOne(id);
    Object.assign(user, data);
    if (data.password) user.password = await bcrypt.hash(data.password, 10);
    return this.repo.save(user);
  }

  async updateRole(id: string, role: UserRole) {
    const user = await this.findOne(id);
    user.role = role;
    return this.repo.save(user);
  }

  async updateStatus(id: string, isActive: boolean) {
    const user = await this.findOne(id);
    user.isActive = isActive;
    return this.repo.save(user);
  }

  async remove(id: string) {
    const user = await this.findOne(id);
    await this.repo.remove(user);
    return { deleted: true };
  }

  async getStats() {
    const total = await this.repo.count();
    const active = await this.repo.count({ where: { isActive: true } });
    const byRole = await this.repo.createQueryBuilder('user')
      .select('user.role', 'role').addSelect('COUNT(*)', 'count')
      .groupBy('user.role').getRawMany();
    return { total, active, byRole };
  }
}
