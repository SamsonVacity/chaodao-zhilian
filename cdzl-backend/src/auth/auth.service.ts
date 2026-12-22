import {
  Injectable,
  BadRequestException,
  UnauthorizedException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import { AuditService } from '../audit/audit.service';
import { InviteCodeService } from '../invites/invite-code.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { verifyPassword, hashPassword, isBcryptHash } from './password-utils';
import { LoginRateLimiter } from './rate-limiter';
import { validatePassword } from './password-validator';
import { TokenBlacklist } from './token-blacklist';
import { MfaService } from './mfa.service';
import { AccountActivity } from './account-activity';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
    private audit: AuditService,
    private rateLimiter: LoginRateLimiter,
    private blacklist: TokenBlacklist,
    private inviteCodeService: InviteCodeService,
    private mfaService: MfaService,
    private readonly activity: AccountActivity,
  ) {}

  async validateUser(username: string, password: string): Promise<any> {
    const user = await this.usersService.findByUsernameWithPassword(username);
    if (!user) return null;

    const ok = verifyPassword(password, user.password);
    if (!ok) return null;

    const { password: _, ...result } = user;
    return result;
  }

  async register(dto: RegisterDto) {
    // 校验邀请码
    if (!dto.inviteCode) {
      throw new ConflictException('请输入邀请码');
    }
    const invite = await this.inviteCodeService.validate(dto.inviteCode);
    await this.inviteCodeService.incrementUsage(invite.code);

    const existingUser = await this.usersService.findByUsernameWithPassword(dto.username);
    if (existingUser) throw new ConflictException('用户名已存在');

    if (dto.email) {
      const existingEmail = await this.usersService.findByEmail(dto.email);
      if (existingEmail) throw new ConflictException('邮箱已存在');
    }

    // 密码强度校验
    const validation = validatePassword(dto.password);
    if (!validation.valid) {
      throw new ConflictException(validation.errors.join('；'));
    }

    const hashedPassword = hashPassword(dto.password);
    const user = await this.usersService.create({
      username: dto.username,
      email: dto.email || '',
      nickname: dto.nickname,
      password: hashedPassword,
      role: 'user' as any,
    });

    const { password: _, ...result } = user;
    return this.startSession(result);
  }

  async login(dto: LoginDto, ip?: string, userAgent?: string) {
    // IP 限流检查（ip 已由 getClientIp 预处理，去除 ::ffff: 前缀）
    const clientIp = ip || 'unknown';
    
    if (await this.rateLimiter.isLocked(clientIp, dto.username)) {
      const remaining = await this.rateLimiter.getLockRemaining(clientIp, dto.username);
      throw new UnauthorizedException(`登录失败次数过多，请 ${Math.ceil(remaining / 60)} 分钟后再试`);
    }

    const user = await this.usersService.findByUsernameWithPassword(dto.username);
    if (!user) {
      await this.rateLimiter.recordFailure(clientIp, dto.username);
      throw new UnauthorizedException('用户名或密码错误');
    }

    const ok = verifyPassword(dto.password, user.password);
    if (!ok) {
      await this.rateLimiter.recordFailure(clientIp, dto.username);
      await this.recordRejectedLogin(user.id, 'password', ip, userAgent);
      throw new UnauthorizedException('用户名或密码错误');
    }

    if (!user.isActive) throw new UnauthorizedException('账号已被禁用');

    // 登录成功，重置限流
    await this.rateLimiter.recordSuccess(clientIp, dto.username);

    /**
     * 【两步验证 2026-11-29】
     * 密码正确但账号开了 MFA：这一步不发正式 token，也不写 cookie，
     * 只给一张 5 分钟有效的临时票据。否则未完成二次验证的会话
     * 已经能满足 Nginx auth_request，MFA 等于没开。
     * MFA_ENFORCE=false 为应急开关（登录流程出问题时临时跳过校验）。
     */
    if (user.mfaEnabled && process.env.MFA_ENFORCE !== 'false') {
      const mfaToken = this.jwtService.sign(
        { sub: user.id, username: user.username, purpose: 'mfa' },
        { expiresIn: '5m' },
      );
      await this.audit.log({
        userId: user.id,
        action: 'login_mfa_challenge',
        resource: 'auth',
        resourceId: user.id,
        details: { username: user.username },
        ip,
        userAgent,
        source: 'web',
      }).catch(() => {});
      return { mfaRequired: true as const, mfaToken, username: user.username };
    }

    return this.finishLogin(user, dto.password, ip, userAgent);
  }

  /**
   * 【两步验证】登录第二步：临时票据 + 动态码/备用码 → 正式 token。
   * 限流键在账号维度上单独加 #mfa，避免和密码阶段的计数互相干扰；
   * 失败同样计入「5 次锁 15 分钟」，防止脚本穷举 6 位码。
   */
  async completeMfaLogin(mfaToken: string, code: string, ip?: string, userAgent?: string) {
    let payload: any;
    try {
      payload = this.jwtService.verify(mfaToken, {
        secret: process.env.JWT_SECRET,
      });
    } catch {
      throw new UnauthorizedException('验证已超时，请重新登录');
    }
    if (!payload?.sub || payload.purpose !== 'mfa') {
      throw new UnauthorizedException('无效的验证请求');
    }

    const user = await this.usersService.findByUsernameWithPassword(payload.username);
    if (!user || user.id !== payload.sub) throw new UnauthorizedException('用户不存在');
    if (!user.isActive) throw new UnauthorizedException('账号已被禁用');

    const clientIp = ip || 'unknown';
    const mfaKey = `${user.username}#mfa`;

    if (await this.rateLimiter.isLocked(clientIp, mfaKey)) {
      const remaining = await this.rateLimiter.getLockRemaining(clientIp, mfaKey);
      throw new UnauthorizedException(`验证失败次数过多，请 ${Math.ceil(remaining / 60)} 分钟后再试`);
    }

    try {
      await this.mfaService.consume(user.id, code);
    } catch (e) {
      await this.rateLimiter.recordFailure(clientIp, mfaKey);
      if (e instanceof UnauthorizedException) {
        await this.recordRejectedLogin(user.id, 'mfa', ip, userAgent);
      }
      throw e;
    }
    await this.rateLimiter.recordSuccess(clientIp, mfaKey);

    return this.finishLogin(user, undefined, ip, userAgent, true);
  }

  /** 【两步验证】关闭：必须同时校验密码与当前动态码/备用码 */
  async disableMfa(userId: string, password: string, code: string) {
    const user = await this.usersService.findByIdWithPassword(userId);
    if (!user) throw new UnauthorizedException('用户不存在');
    if (!verifyPassword(password, user.password)) {
      throw new UnauthorizedException('密码不正确');
    }

    const result = await this.mfaService.disable(userId, code);
    await this.audit.log({
      userId,
      action: 'mfa_disable',
      resource: 'auth',
      resourceId: userId,
      source: 'web',
    }).catch(() => {});
    return result;
  }

  /** 登录收尾：bcrypt 迁移、更新登录时间、写审计、签发 token */
  private async finishLogin(
    user: any,
    plainPassword?: string,
    ip?: string,
    userAgent?: string,
    viaMfa = false,
  ) {
    if (plainPassword && isBcryptHash(user.password)) {
      const newHash = hashPassword(plainPassword);
      await this.usersService.update(user.id, { password: newHash } as any);
      this.logger.log(`用户 ${user.username} 密码已从 bcrypt 迁移为 pbkdf2`);
    }

    await this.usersService.updateLastLogin(user.id);

    await this.audit.log({
      userId: user.id,
      action: 'login',
      resource: 'auth',
      resourceId: user.id,
      details: { username: user.username, role: user.role, mfa: viaMfa },
      ip,
      userAgent,
      source: 'web',
    }).catch(() => {});

    const { password: _, mfaSecret: __, mfaRecoveryCodes: ___, ...safeUser } = user;
    return this.startSession(safeUser, { method: viaMfa ? 'mfa' : 'password', ip, userAgent });
  }

  async logout(userId: string, ip?: string, userAgent?: string, token?: string) {
    // 将 token 加入黑名单
    if (token) {
      this.blacklist.add(token);
      let family: string | undefined;
      try {
        const payload = this.jwtService.verify(token, { secret: process.env.JWT_SECRET });
        if (payload?.sub === userId && payload.sid) family = payload.sid;
      } catch {
        // Expired credentials are not a trusted source of a family identifier.
      }
      if (family) {
        this.blacklist.revokeFamily(family);
        await this.activity.end(userId, family);
      }
    }
    await this.audit.log({
      userId,
      action: 'logout',
      resource: 'auth',
      resourceId: userId,
      ip,
      userAgent,
      source: 'web',
    }).catch(() => {});
  }

  async refreshToken(refreshToken: string) {
    let payload: any;
    try {
      payload = this.jwtService.verify(refreshToken, { secret: process.env.JWT_SECRET });
    } catch {
      throw new UnauthorizedException('无效或已过期的刷新令牌');
    }
    if (!payload?.sub || payload.purpose || payload.tokenUse !== 'refresh' ||
        typeof payload.sid !== 'string' || !payload.sid.trim()) {
      throw new UnauthorizedException('无效的刷新令牌');
    }

    const familyId = payload.sid;
    if (this.blacklist.isFamilyRevoked(familyId)) {
      throw new UnauthorizedException('刷新令牌会话已撤销');
    }
    if (this.blacklist.isBlacklisted(refreshToken)) {
      // Parallel refreshes are rejected without logging the active session out.
      // Reuse after the grace period is treated as token theft and revokes the family.
      if (!this.blacklist.wasRecentlyBlacklisted(refreshToken)) {
        this.blacklist.revokeFamilyForToken(refreshToken, familyId);
        if (payload.sid) await this.activity.end(payload.sub, familyId);
      }
      throw new UnauthorizedException('刷新令牌已使用');
    }

    // Add synchronously before awaiting the user lookup so parallel requests
    // cannot both rotate the same refresh token in this single-backend deployment.
    this.blacklist.add(refreshToken, familyId);

    const user = await this.usersService.findById(payload.sub);
    if (!user || !user.isActive) throw new UnauthorizedException('用户不存在或已被禁用');

    const { password: _, ...safeUser } = user;
    const state = await this.activity.state(user.id, familyId);
    if (state !== 'active' || this.blacklist.isFamilyRevoked(familyId)) {
      throw new UnauthorizedException('刷新令牌会话已撤销');
    }
    const tokens = this.generateTokens(safeUser, familyId);
    const expiresAt = this.refreshExpiry(tokens.refreshToken);
    // Enrollment requires a fresh login. Rotation must never recreate an absent device.
    if (!await this.activity.renew(user.id, familyId, expiresAt)) {
      throw new UnauthorizedException('会话不再有效');
    }
    if (this.blacklist.isFamilyRevoked(familyId)) {
      await this.activity.end(user.id, familyId);
      throw new UnauthorizedException('会话已退出');
    }
    return tokens;
  }

  async getProfile(userId: string) {
    const user = await this.usersService.findById(userId);
    if (!user) throw new UnauthorizedException('用户不存在');
    const { password: _, ...safeUser } = user;
    return safeUser;
  }

  async updateProfile(userId: string, dto: { nickname?: string; email?: string; avatar?: string; phone?: string; bio?: string; location?: string; website?: string }) {
    const user = await this.usersService.findById(userId);
    if (!user) throw new UnauthorizedException('用户不存在');

    // 邮箱唯一性检查
    if (dto.email && dto.email !== user.email) {
      const existing = await this.usersService.findByEmail(dto.email);
      if (existing) throw new UnauthorizedException('该邮箱已被其他用户使用');
    }

    const updateData: any = {};
    if (dto.nickname !== undefined) updateData.nickname = dto.nickname;
    if (dto.email !== undefined) updateData.email = dto.email;
    if (dto.avatar !== undefined) updateData.avatar = dto.avatar;
    if (dto.phone !== undefined) updateData.phone = dto.phone;
    if (dto.bio !== undefined) updateData.bio = dto.bio;
    if (dto.location !== undefined) updateData.location = dto.location;
    if (dto.website !== undefined) updateData.website = dto.website;

    await this.usersService.update(userId, updateData);
    const updated = await this.usersService.findById(userId);
    if (!updated) throw new UnauthorizedException('用户不存在');
    const { password: _, ...safeUser } = updated;
    return safeUser;
  }

  async resetPassword(userId: string, oldPassword: string, newPassword: string) {
    const user = await this.usersService.findByIdWithPassword(userId);
    if (!user) throw new UnauthorizedException('用户不存在');

    if (!verifyPassword(oldPassword, user.password)) {
      throw new UnauthorizedException('原密码错误');
    }

    // 密码强度校验
    const validation = validatePassword(newPassword);
    if (!validation.valid) {
      throw new UnauthorizedException(validation.errors.join('；'));
    }

    const hashedPassword = hashPassword(newPassword);
    await this.usersService.update(userId, { password: hashedPassword, refreshToken: null } as any);
    // 【安全加固】改密即吊销 refreshToken，旧设备无法再续期
    return { message: '密码已修改' };
  }

  /**
   * 注销当前账号：本人发起，必须输入登录密码确认。
   * 复用 UsersService.remove 的软删除事务——停用、清空续期令牌、吊销全部会话、
   * 保护最后一个管理员，语义与管理员删除完全一致。
   *
   * 归属资源保留策略：不物理删除。按多用户模型，已生成的项目、素材、表情与
   * 短剧成片继续存在并作为管理员历史资产；登录与续期会因为 isActive=false 被拒，
   * 权限查询也已经限定 user.isActive AND user.deletedAt IS NULL，
   * 因此本人与他人都无法再通过这个账号访问这些资源。
   */
  async closeAccount(userId: string, password: string) {
    const user = await this.usersService.findByIdWithPassword(userId);
    if (!user) throw new UnauthorizedException('用户不存在');
    if (typeof password !== 'string' || !password) {
      throw new BadRequestException('请输入登录密码确认注销');
    }
    if (!verifyPassword(password, user.password)) {
      throw new UnauthorizedException('密码错误');
    }
    await this.usersService.remove(userId);
    return { message: '账号已注销' };
  }

  async verifyToken(token: string) {
    const payload = await this.verifiedAccess(token);
    return payload;
  }

  private async verifiedAccess(token: string) {
    const payload = await this.jwtService.verifyAsync(token).catch(() => {
      throw new UnauthorizedException('Token 无效或已过期');
    });
    if (!payload?.sub || payload.purpose || (payload.tokenUse && payload.tokenUse !== 'access')) {
      throw new UnauthorizedException('无效的访问令牌');
    }
    if (typeof payload.sid !== 'string' || !payload.sid.trim() ||
        this.blacklist.isFamilyRevoked(payload.sid) ||
        await this.activity.state(payload.sub, payload.sid) !== 'active') {
      throw new UnauthorizedException('登录会话已失效');
    }
    const user = await this.usersService.findById(payload.sub);
    if (!user || !user.isActive || user.id !== payload.sub) {
      throw new UnauthorizedException('账号不存在或已被禁用');
    }
    return { ...payload, username: user.username, role: user.role, roleId: user.roleId ?? null };
  }

  /**
   * 验证 Token 并在即将过期（剩余 < 1 小时）时自动换发新 Token
   * 用于 Nginx auth_request 滑动续期
   */
  async verifyWithRefresh(token: string): Promise<{ valid: true; user: any; newToken?: string }> {
    try {
      const payload = await this.verifiedAccess(token);
      const now = Math.floor(Date.now() / 1000);
      const timeLeft = (payload.exp || 0) - now;

      // 剩余不足 1 小时 → 换发新 Token
      if (timeLeft < 3600) {
        const newPayload = {
          sub: payload.sub,
          username: payload.username,
          role: payload.role,
          roleId: payload.roleId || null,
          tokenUse: 'access',
          sid: payload.sid,
        };
        const newToken = this.jwtService.sign(newPayload);
        return { valid: true, user: payload, newToken };
      }

      return { valid: true, user: payload };
    } catch {
      throw new UnauthorizedException('Token 无效或已过期');
    }
  }

  private async recordRejectedLogin(owner: string, method: 'password' | 'mfa', ip?: string, userAgent?: string) {
    try {
      await this.activity.failure(owner, { method, ip, userAgent });
    } catch {
      // History storage must not change the authentication error or disclose account existence.
      this.logger.warn('登录失败记录暂时无法写入');
    }
  }

  private async startSession(user: { id: string }, context?: Parameters<AccountActivity['start']>[3]) {
    const family = randomUUID();
    const tokens = this.generateTokens(user, family);
    await this.activity.start(user.id, family, this.refreshExpiry(tokens.refreshToken), context);
    return tokens;
  }

  private refreshExpiry(token: string): Date {
    const exp = this.jwtService.decode(token)?.exp;
    if (!Number.isSafeInteger(exp)) throw new Error('缺少会话截止时间');
    return new Date(exp * 1000);
  }

  private generateTokens(user: any, familyId = randomUUID()) {
    const payload = { 
      sub: user.id, 
      username: user.username, 
      role: user.role,
      roleId: user.roleId || null,
      tokenUse: 'access',
      sid: familyId,
    };
    return {
      accessToken: this.jwtService.sign(payload),
      refreshToken: this.jwtService.sign({ ...payload, tokenUse: 'refresh', jti: randomUUID() }, { expiresIn: '30d' }),
      user,
    };
  }
}
