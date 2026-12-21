/**
 * 用户管理服务
 *
 * 功能：用户 CRUD、分页查询、密码加密、统计、软删除
 */
import { Injectable, NotFoundException, ConflictException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { User, UserRole } from './entities/user.entity';

import { hashPassword } from '../auth/password-utils';
import { AccountActivity } from '../auth/account-activity';
import { AuditService } from '../audit/audit.service';

/**
 * 【双哈希修复 2026-11-29】
 * 本项目 hashPassword 产出 "salt:hash"（pbkdf2），bcrypt 产出 "$2a/$2b/$2y"。
 * 调用方（register / resetPassword / seed）常常已经哈希过一次再传进来，
 * 旧实现会在这里再哈希一次，导致库里存的是 hash(hash(pw))，
 * 用户永远登录不上 —— test 死号和本次改密后登录失败都是这个原因。
 * 已经是哈希格式的直接落库，只有明文才哈希。
 */
function looksHashed(v: string): boolean {
  return /^\$2[aby]\$/.test(v) || /^[0-9a-f]{32}:[0-9a-f]{128}$/.test(v);
}


@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectRepository(User) private repo: Repository<User>,
    private audit: AuditService,
  ) {}

  /**
   * 分页查询用户（管理后台）
   * 支持按角色、启用状态筛选，关键词搜索（用户名/邮箱/昵称）
   */
  async findAll(query: { page?: number; limit?: number; role?: string; roleId?: string; isActive?: boolean; search?: string; selfUserId?: string }) {
    const { page = 1, limit = 20, role, roleId, isActive, search, selfUserId } = query;
    const qb = this.repo.createQueryBuilder('user');
    qb.leftJoinAndSelect('user.roleRef', 'roleRef');
    qb.where('user.deletedAt IS NULL');

    // 非管理员只能看到自己（用于令牌下拉框等场景）
    if (selfUserId) qb.andWhere('user.id = :selfUserId', { selfUserId });
    else if (roleId) qb.andWhere('user.roleId = :roleId', { roleId });
    else if (role) qb.andWhere('user.role = :role', { role });
    if (isActive !== undefined) qb.andWhere('user.isActive = :isActive', { isActive });
    if (search) qb.andWhere('(user.username ILIKE :s OR user.email ILIKE :s OR user.nickname ILIKE :s)', { s: `%${search}%` });

    qb.orderBy('user.createdAt', 'DESC');
    qb.skip((page - 1) * limit).take(limit);

    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, limit };
  }

  /** 分页查询用户（公开 API） */
  async findUsers(params: { keyword?: string; role?: UserRole; isActive?: boolean; page: number; limit: number }) {
    const { keyword, role, isActive, page, limit } = params;
    const qb = this.repo.createQueryBuilder('user');
    qb.where('user.deletedAt IS NULL');

    if (keyword) {
      qb.andWhere('(user.username ILIKE :kw OR user.email ILIKE :kw OR user.nickname ILIKE :kw)', { kw: `%${keyword}%` });
    }
    if (role) qb.andWhere('user.role = :role', { role });
    if (isActive !== undefined) qb.andWhere('user.isActive = :isActive', { isActive });

    qb.orderBy('user.createdAt', 'DESC');
    const [items, total] = await qb.skip((page - 1) * limit).take(limit).getManyAndCount();
    return { items, total };
  }

  /** 根据 ID 查询用户 */
  async findOne(id: string) {
    const user = await this.repo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('用户不存在');
    return user;
  }

  /** 根据 ID 查询用户（别名，不抛异常） */
  async findById(id: string): Promise<User | null> {
    return this.repo.findOne({ where: { id } });
  }

  /** 根据 ID 查询用户（含密码字段，用于密码验证） */
  async findByIdWithPassword(id: string): Promise<User | null> {
    return this.repo.findOne({
      where: { id },
      select: ['id', 'username', 'email', 'password', 'nickname', 'avatar', 'role', 'roleId', 'isActive', 'mfaEnabled', 'lastLoginAt', 'createdAt', 'updatedAt'],
    });
  }

  /** 根据用户名查询（包含密码字段，用于登录验证） */
  async findByUsername(username: string) {
    const user = await this.repo.findOne({
      where: { username },
      select: ['id', 'username', 'email', 'password', 'nickname', 'avatar', 'role', 'roleId', 'isActive', 'mfaEnabled', 'lastLoginAt', 'createdAt', 'updatedAt'],
    });
    if (!user) throw new NotFoundException('用户不存在');
    return user;
  }

  /** 根据用户名查询（含密码，返回 null 而非抛异常） */
  async findByUsernameWithPassword(username: string): Promise<User | null> {
    return this.repo.findOne({
      where: { username },
      select: ['id', 'username', 'email', 'password', 'nickname', 'avatar', 'role', 'roleId', 'isActive', 'mfaEnabled', 'lastLoginAt', 'createdAt', 'updatedAt'],
    });
  }

  /**
   * 【两步验证 2026-11-29】按 ID 查询并带出 select:false 的 MFA 字段。
   * 只给认证流程内部用，不要在任何 HTTP 响应里直接返回。
   */
  async findByIdWithMfa(id: string): Promise<User | null> {
    return this.repo
      .createQueryBuilder('user')
      .addSelect(['user.mfaSecret', 'user.mfaRecoveryCodes', 'user.mfaLastStep'])
      .where('user.id = :id', { id })
      .getOne();
  }

  /** 更新 MFA 相关字段（mfaSecret / mfaEnabled / mfaRecoveryCodes / mfaLastStep） */
  async updateMfa(id: string, data: Partial<User>): Promise<void> {
    await this.repo.update(id, data as any);
  }

  /** 根据邮箱查询 */
  async findByEmail(email: string): Promise<User | null> {
    return this.repo.findOne({ where: { email } });
  }

  /** 创建用户：检查唯一性，密码 pbkdf2 加密 */
  async create(data: Partial<User>) {
    const exists = await this.repo.findOne({ where: [{ username: data.username }, { email: data.email }] });
    if (exists) throw new ConflictException('用户名或邮箱已存在');
    const user = this.repo.create(data);
    if (data.password && !looksHashed(data.password)) user.password = hashPassword(data.password);
    return this.accountView(await this.repo.save(user));
  }

  /** TypeORM save returns the input fields, including columns excluded from normal reads. */
  private accountView(saved: User): User {
    const view = Object.assign(new User(), saved);
    for (const field of ['password', 'refreshToken', 'mfaSecret', 'mfaRecoveryCodes', 'mfaLastStep'] as const) {
      Object.defineProperty(view, field, { enumerable: false, value: undefined });
    }
    return view;
  }

  private async lifecycle<T>(operation: (repo: Repository<User>) => Promise<T>): Promise<T> {
    return this.repo.manager.transaction('READ COMMITTED', async manager => {
      const repo = manager.getRepository(User);
      // Lock in stable order, then count again in a fresh statement after any wait.
      await repo.createQueryBuilder('u').select('u.id')
        .where('u.role = :role AND u.isActive = :active AND u.deletedAt IS NULL',
          { role: UserRole.ADMIN, active: true })
        .orderBy('u.id', 'ASC').setLock('pessimistic_write').getMany();
      return operation(repo);
    });
  }

  private async ensureAdminContinuity(repo: Repository<User>, user: User, nextRole?: User['role'], nextActive?: boolean): Promise<void> {
    if (!user.isActive) return;
    const remainsAdmin = (nextRole ?? user.role) === UserRole.ADMIN;
    const remainsActive = nextActive ?? user.isActive;
    if (user.role !== UserRole.ADMIN || (remainsAdmin && remainsActive)) return;
    const count = await repo.count({ where: { role: UserRole.ADMIN, isActive: true } });
    if (count <= 1) throw new ConflictException('不能移除最后一个启用中的平台管理员');
  }

  private requireAccountId(id: string): void {
    if (typeof id !== 'string' || !id.trim() || id !== id.trim()) {
      throw new ConflictException('请明确指定目标账号');
    }
  }

  /** 更新用户：如果包含密码则重新加密 */
  async update(id: string, data: Partial<User>) {
    this.requireAccountId(id);
    // Persist the same scalar lifecycle fields that were validated before waiting for locks.
    data = { ...data };
    if (data.role !== undefined && !Object.values(UserRole).some(value => value === data.role)) {
      throw new ConflictException('无效的用户角色');
    }
    if (data.isActive !== undefined && typeof data.isActive !== 'boolean') {
      throw new ConflictException('无效的账号状态');
    }
    if ((data.id !== undefined && data.id !== id) || data.deletedAt !== undefined || data.roleRef !== undefined) {
      throw new ConflictException('请使用专用的账号管理操作');
    }
    const sensitive = data.role !== undefined || data.roleId !== undefined || data.isActive !== undefined
      || data.password !== undefined;
    if (sensitive) return this.lifecycle(repo => this.saveUpdate(repo, id, data));
    // Lock only the target for profile edits so stale saves cannot undo a suspension.
    return this.repo.manager.transaction('READ COMMITTED', manager =>
      this.saveUpdate(manager.getRepository(User), id, data));
  }

  private async saveUpdate(repo: Repository<User>, id: string, data: Partial<User>) {
    const user = await repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!user) throw new NotFoundException('用户不存在');
    const roleBindingChanged = data.roleId !== undefined && data.roleId !== user.roleId;
    const roleChanged = data.role !== undefined && data.role !== user.role;
    const reactivating = !user.isActive && data.isActive === true;
    const invalidateRenewal = data.isActive === false || !user.isActive || reactivating ||
      roleChanged || roleBindingChanged || data.password !== undefined;
    await this.ensureAdminContinuity(repo, user, data.role, roleBindingChanged ? false : data.isActive);
    // An omitted field must never overwrite a locked account snapshot with undefined.
    Object.assign(user, Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)));
    if (invalidateRenewal) {
      // Resetting a password must not retain a previous device's renewal state.
      Object.assign(user, { refreshToken: null });
    }
    if (data.password && !looksHashed(data.password)) user.password = hashPassword(data.password);
    const saved = await repo.save(user);
    if (invalidateRenewal) await AccountActivity.revokeAll(repo, id);
    return this.accountView(saved);
  }

  /** 修改用户角色 */
  async updateRole(id: string, role: UserRole) {
    return this.update(id, { role });
  }

  /** 修改用户角色 (by roleId) */
  async updateRoleByRoleId(id: string, roleId: string) {
    return this.update(id, { roleId });
  }

  /** 启用/禁用用户 */
  async updateStatus(id: string, isActive: boolean) {
    return this.update(id, { isActive });
  }

  /** 更新最后登录时间 */
  async updateLastLogin(id: string): Promise<void> {
    await this.repo.update(id, { lastLoginAt: new Date() });
  }

  /** 删除用户（软删除） */
  async remove(id: string) {
    this.requireAccountId(id);
    return this.lifecycle(async repo => {
      const user = await repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!user) throw new NotFoundException('用户不存在');
      await this.ensureAdminContinuity(repo, user, undefined, false);
      // softRemove only sets the deletion timestamp. Persist suspension and clear
      // renewal in this transaction so restoring the row cannot restore login.
      Object.assign(user, { isActive: false, refreshToken: null });
      await repo.save(user);
      await AccountActivity.revokeAll(repo, id);
      await repo.softRemove(user);
      return { deleted: true };
    });
  }

  /** 批量操作 */
  async batchAction(ids: string[], action: string, value?: string) {
    const results: { id: string; success: boolean; message?: string }[] = [];

    for (const id of ids) {
      try {
        switch (action) {
          case 'enable':
            await this.updateStatus(id, true);
            results.push({ id, success: true });
            break;
          case 'disable':
            await this.updateStatus(id, false);
            results.push({ id, success: true });
            break;
          case 'delete':
            await this.remove(id);
            results.push({ id, success: true });
            break;
          case 'changeRole':
            if (!value) {
              results.push({ id, success: false, message: 'changeRole 需要 value 参数' });
            } else {
              // 支持 roleId (UUID) 或旧 role 字符串
              if (value.includes('-')) {
                await this.updateRoleByRoleId(id, value);
              } else {
                await this.updateRole(id, value as UserRole);
              }
              results.push({ id, success: true });
            }
            break;
          default:
            results.push({ id, success: false, message: `未知操作: ${action}` });
        }
      } catch (error: any) {
        results.push({ id, success: false, message: error.message });
      }
    }

    const succeeded = results.filter((r) => r.success).length;
    const failed = results.filter((r) => !r.success).length;
    return { total: ids.length, succeeded, failed, results };
  }

  /** 用户统计：返回总数、近7天活跃数、按角色分组 */
  async getStats() {
    const total = await this.repo.createQueryBuilder('user').where('user.deletedAt IS NULL').getCount();
    // 活跃用户 = 最近 7 天内登录过的用户
    const active = await this.repo.createQueryBuilder('user')
      .where('user.deletedAt IS NULL')
      .andWhere('user.lastLoginAt > NOW() - INTERVAL \'7 days\'')
      .getCount();
    const byRole = await this.repo.createQueryBuilder('user')
      .where('user.deletedAt IS NULL')
      .select('user.role', 'role').addSelect('COUNT(*)', 'count')
      .groupBy('user.role').getRawMany();
    return { total, active, byRole };
  }
}
