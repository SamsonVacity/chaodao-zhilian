=== 管理后台 auth.controller.ts ===
/**
 * 认证控制器
 *
 * 接口列表：
 *   POST /admin/auth/login   — 管理员登录（返回 JWT Token）
 *   GET  /admin/auth/profile — 获取当前登录管理员信息
 */
import { Controller, Post, Body, Get, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { LoginDto } from './dto/login.dto';
import { UsersService } from '../users/users.service';

@ApiTags('认证')
@Controller('admin/auth')
export class AuthController {
  constructor(private svc: AuthService, private users: UsersService) {}

  /** 管理员登录：验证用户名密码，返回 accessToken */
  @Post('login')
  @ApiOperation({ summary: '管理后台登录' })
  @ApiResponse({ status: 200, description: '登录成功，返回 accessToken' })
  @ApiResponse({ status: 401, description: '用户名或密码错误 / 账号已被禁用' })
  login(@Body() body: LoginDto) {
    return this.svc.login(body.username, body.password);
  }

  /** 刷新 Token */
  @Post('refresh')
  @ApiOperation({ summary: '刷新 accessToken' })
  @ApiResponse({ status: 200, description: '返回新的 accessToken' })
  @ApiResponse({ status: 401, description: 'RefreshToken 无效或已过期' })
  refresh(@Body('refreshToken') refreshToken: string) {
    return this.svc.refreshToken(refreshToken);
  }

  /** 获取当前登录用户信息（需要 Bearer Token） */
  @Get('profile')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '获取当前管理员信息' })
  @ApiResponse({ status: 200, description: '当前登录用户信息' })
  @ApiResponse({ status: 401, description: '未登录或 Token 过期' })
  async getProfile(@Request() req: any) {
    const user = await this.users.findOne(req.user.id);
    return user;
  }
}


=== 管理后台 auth.service.ts ===
/**
 * 认证服务
 *
 * 功能：用户登录验证、JWT Token 签发
 * 安全：密码使用 pbkdf2 加密比对（与主后端统一）
 */
import { Injectable, UnauthorizedException, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import { AuditService } from '../audit/audit.service';
import { verifyPassword, hashPassword, isBcryptHash } from './password-utils';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private jwt: JwtService,
    private users: UsersService,
    private audit: AuditService,
  ) {}

  /**
   * 管理员登录
   * 1. 根据用户名查找用户
   * 2. bcrypt 比对密码
   * 3. 检查账号是否启用
   * 4. 签发 JWT Token
   */
  async login(username: string, password: string) {
    const user = await this.users.findByUsername(username).catch(() => null);
    if (!user) throw new UnauthorizedException('用户名或密码错误');

    const valid = verifyPassword(password, user.password);
    if (!valid) throw new UnauthorizedException('用户名或密码错误');

    if (!user.isActive) throw new UnauthorizedException('账号已被禁用');

    // bcrypt → pbkdf2 自动迁移
    if (isBcryptHash(user.password)) {
      const newHash = hashPassword(password);
      await this.users.update(user.id, { password: newHash } as any);
      this.logger.log(`用户 ${user.username} 密码已从 bcrypt 迁移为 pbkdf2`);
    }

    // 更新最后登录时间
    await this.users.update(user.id, { lastLoginAt: new Date() } as any).catch(() => {});

    // 记录审计日志
    await this.audit.log({
      userId: user.id,
      action: 'login',
      resource: 'auth',
      resourceId: user.id,
      details: { username: user.username, role: user.role },
    }).catch(() => {});

    // 签发 Token，payload 包含用户 ID、用户名、角色
    const payload = { sub: user.id, username: user.username, role: user.role };
    return {
      accessToken: this.jwt.sign(payload),
      refreshToken: this.jwt.sign(payload, { expiresIn: '7d' }),
      expiresIn: 86400, // 24小时
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        nickname: user.nickname,
        role: user.role,
        lastLoginAt: user.lastLoginAt,
        createdAt: user.createdAt,
      },
    };
  }

  /** 验证 Token 有效性 */
  async verifyToken(token: string) {
    try { return this.jwt.verify(token); }
    catch { throw new UnauthorizedException('Token 无效或已过期'); }
  }

  /** 刷新 Token */
  async refreshToken(refreshToken: string) {
    try {
      const payload = this.jwt.verify(refreshToken);
      const user = await this.users.findOne(payload.sub);
      if (!user || !user.isActive) throw new UnauthorizedException('用户不存在或已禁用');

      const newPayload = { sub: user.id, username: user.username, role: user.role };
      return {
        accessToken: this.jwt.sign(newPayload),
        refreshToken: this.jwt.sign(newPayload, { expiresIn: '7d' }),
        expiresIn: 86400,
      };
    } catch {
      throw new UnauthorizedException('RefreshToken 无效或已过期');
    }
  }
}


=== 管理后台 auth.module.ts ===
/**
 * 认证模块
 *
 * 功能：JWT 认证策略、登录接口
 * 依赖：Passport（JWT 策略）、JwtModule（Token 签发）、UsersModule（用户查询）
 */
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtStrategy } from './strategies/jwt.strategy';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { UsersModule } from '../users/users.module';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [
    PassportModule,
    // JWT 异步配置，从环境变量读取密钥和过期时间
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get('JWT_SECRET', ''),
        signOptions: { expiresIn: config.get('JWT_EXPIRES_IN', '24h') },
      }),
    }),
    UsersModule,
    AuditModule,
  ],
  controllers: [AuthController],
  providers: [JwtStrategy, AuthService],
  exports: [AuthService],
})
export class AuthModule {}


=== 管理后台 app.module.ts ===
/**
 * 管理后台根模块
 *
 * 功能：组装所有子模块，配置数据库连接和全局限流
 * 数据库：PostgreSQL（NAS 服务器）
 * 端口：3100
 */
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule, TypeOrmModuleOptions } from '@nestjs/typeorm';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { RolesModule } from './roles/roles.module';
import { PermissionsModule } from './permissions/permissions.module';
import { ServicesModule } from './services/services.module';
import { AuditModule } from './audit/audit.module';
import { OpenclawModule } from './openclaw/openclaw.module';
import { ModelApiKeysModule } from './model-api-keys/model-api-keys.module';

@Module({
  imports: [
    // 全局限流：每 60 秒最多 100 个请求
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),

    // 加载 .env 环境变量
    ConfigModule.forRoot({ isGlobal: true }),

    // PostgreSQL 数据库连接配置
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService): TypeOrmModuleOptions => ({
        type: 'postgres',
        host: config.get('DB_HOST', ''),
        port: config.get<number>('DB_PORT', 5432),
        username: config.get('DB_USERNAME', 'superlink'),
        password: config.get('DB_PASSWORD', ''),
        database: config.get('DB_DATABASE', 'superlink'),
        autoLoadEntities: true,   // 自动加载实体
        synchronize: true,        // 自动同步表结构（生产环境建议关闭）
        logging: config.get('LOG_LEVEL') === 'debug',
      }),
    }),

    // 业务模块
    AuthModule,         // 认证模块（登录、JWT）
    UsersModule,        // 用户管理模块
    RolesModule,        // 角色管理模块
    PermissionsModule,  // 权限管理模块
    ServicesModule,     // 服务注册模块
    AuditModule,        // 操作审计模块
    OpenclawModule,     // OpenClaw 配置模块
    ModelApiKeysModule, // 模型 API Key 管理模块
  ],
})
export class AppModule {}


=== 管理后台 main.ts ===
/**
 * 管理后台入口文件
 *
 * 功能：启动 NestJS 应用，配置全局管道、CORS、Swagger 文档
 * 端口：3100（可通过 APP_PORT 环境变量覆盖）
 * 文档：http://localhost:3100/api/v1/docs
 */
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // 设置全局路由前缀
  app.setGlobalPrefix('api/v1');

  // 启用跨域访问
  app.enableCors();

  // 全局参数验证管道：自动转换类型、过滤未知字段
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));

  // Swagger API 文档配置
  const config = new DocumentBuilder()
    .setTitle('超导智联 - 管理后台 API')
    .setDescription('用户管理、角色权限、服务注册、操作审计')
    .setVersion('1.0')
    .addBearerAuth()  // 添加 JWT Bearer 认证
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/v1/docs', app, document);

  // 启动服务
  const port = process.env.APP_PORT || 3100;
  await app.listen(port);
  console.log(`🔧 管理后台运行在 http://localhost:${port}/api/v1`);
  console.log(`📖 Swagger 文档: http://localhost:${port}/api/v1/docs`);
}
bootstrap();


=== 管理后台 users.service.ts ===
/**
 * 用户管理服务
 *
 * 功能：用户 CRUD、分页查询、密码加密、统计
 * 安全：密码使用 bcrypt 加密存储
 */
import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User, UserRole } from './entities/user.entity';
import { hashPassword } from '../auth/password-utils';

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private repo: Repository<User>) {}

  /**
   * 分页查询用户
   * 支持按角色、启用状态筛选，关键词搜索（用户名/邮箱/昵称）
   */
  async findAll(query: { page?: number; limit?: number; role?: string; isActive?: boolean; search?: string }) {
    const { page = 1, limit = 20, role, isActive, search } = query;
    const qb = this.repo.createQueryBuilder('user');
    qb.where('user.deletedAt IS NULL');

    if (role) qb.andWhere('user.role = :role', { role });
    if (isActive !== undefined) qb.andWhere('user.isActive = :isActive', { isActive });
    if (search) qb.andWhere('(user.username ILIKE :s OR user.email ILIKE :s OR user.nickname ILIKE :s)', { s: `%${search}%` });

    qb.orderBy('user.createdAt', 'DESC');
    qb.skip((page - 1) * limit).take(limit);

    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, limit };
  }

  /** 根据 ID 查询用户，不存在则抛出 404 */
  async findOne(id: string) {
    const user = await this.repo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('用户不存在');
    return user;
  }

  /** 根据用户名查询（包含密码字段，用于登录验证） */
  async findByUsername(username: string) {
    const user = await this.repo.findOne({
      where: { username },
      select: ['id', 'username', 'email', 'password', 'nickname', 'avatar', 'role', 'isActive', 'lastLoginAt', 'createdAt', 'updatedAt'],
    });
    if (!user) throw new NotFoundException('用户不存在');
    return user;
  }

  /** 创建用户：检查唯一性，密码 bcrypt 加密 */
  async create(data: Partial<User>) {
    const exists = await this.repo.findOne({ where: [{ username: data.username }, { email: data.email }] });
    if (exists) throw new ConflictException('用户名或邮箱已存在');
    const user = this.repo.create(data);
    if (data.password) user.password = hashPassword(data.password);
    return this.repo.save(user);
  }

  /** 更新用户：如果包含密码则重新加密 */
  async update(id: string, data: Partial<User>) {
    const user = await this.findOne(id);
    Object.assign(user, data);
    if (data.password) user.password = hashPassword(data.password);
    return this.repo.save(user);
  }

  /** 修改用户角色 */
  async updateRole(id: string, role: UserRole) {
    const user = await this.findOne(id);
    user.role = role;
    return this.repo.save(user);
  }

  /** 启用/禁用用户 */
  async updateStatus(id: string, isActive: boolean) {
    const user = await this.findOne(id);
    user.isActive = isActive;
    return this.repo.save(user);
  }

  /** 删除用户（软删除） */
  async remove(id: string) {
    const user = await this.findOne(id);
    await this.repo.softRemove(user);
    return { deleted: true };
  }

  /** 用户统计：返回总数、活跃数、按角色分组 */
  async getStats() {
    const total = await this.repo.createQueryBuilder('user').where('user.deletedAt IS NULL').getCount();
    const active = await this.repo.createQueryBuilder('user').where('user.deletedAt IS NULL').andWhere('user.isActive = :active', { active: true }).getCount();
    const byRole = await this.repo.createQueryBuilder('user')
      .where('user.deletedAt IS NULL')
      .select('user.role', 'role').addSelect('COUNT(*)', 'count')
      .groupBy('user.role').getRawMany();
    return { total, active, byRole };
  }
}


=== 管理后台 user.entity.ts ===
/**
 * 用户实体
 *
 * 对应表：users
 * 说明：管理后台的用户信息，支持多角色
 */
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, DeleteDateColumn } from 'typeorm';

/** 用户角色枚举 */
export enum UserRole {
  ADMIN = 'admin',         // 管理员
  MAINTAINER = 'maintainer', // 维护者
  SENIOR = 'senior',       // 高级用户
  USER = 'user',           // 普通用户
  GUEST = 'guest',         // 访客
}

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 50, unique: true })
  username: string;

  @Column({ type: 'varchar', length: 255, unique: true })
  email: string;

  /** 密码（bcrypt 加密存储，查询时默认不返回） */
  @Column({ type: 'varchar', length: 255, select: false })
  password: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  nickname: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  avatar: string;

  /** 用户角色，决定权限范围 */
  @Column({ type: 'varchar', length: 20, default: UserRole.USER })
  role: UserRole;

  /** 是否启用（禁用后无法登录） */
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  /** 刷新令牌（查询时默认不返回） */
  @Column({ type: 'varchar', length: 500, nullable: true, select: false })
  refreshToken: string;

  /** 最后登录时间 */
  @Column({ type: 'timestamp', nullable: true })
  lastLoginAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  /** 软删除时间（非空表示已删除） */
  @DeleteDateColumn()
  deletedAt: Date;
}


=== 管理后台 jwt.strategy.ts ===
/**
 * JWT 策略
 *
 * 功能：从请求头提取 Bearer Token，验证签名并解析 payload
 * payload 结构：{ sub: 用户ID, username: 用户名, role: 角色 }
 */
import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get('JWT_SECRET', ''),
    });
  }

  /** Token 验证通过后，返回用户信息挂载到 request.user */
  async validate(payload: any) {
    return { id: payload.sub, username: payload.username, role: payload.role };
  }
}


=== 管理后台 jwt-auth.guard.ts ===
/**
 * JWT 认证守卫
 *
 * 功能：拦截请求，验证 Authorization 头中的 Bearer Token
 * 未通过认证时抛出 401 UnauthorizedException
 */
import { Injectable, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  canActivate(context: ExecutionContext) { return super.canActivate(context); }

  /** 认证失败时抛出统一错误信息 */
  handleRequest(err: any, user: any) {
    if (err || !user) throw err || new UnauthorizedException('请先登录');
    return user;
  }
}


=== 管理后台 login.dto.ts ===
/**
 * 登录请求 DTO
 *
 * 字段说明：
 *   username — 管理员用户名
 *   password — 密码（最少 6 位）
 */
import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ description: '用户名', example: 'admin' })
  @IsString()
  username: string;

  @ApiProperty({ description: '密码', example: 'admin123' })
  @IsString()
  @MinLength(1)
  password: string;
}


=== 管理后台 password-utils.ts ===
import * as crypto from 'crypto';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
  return salt + ':' + hash;
}

export function verifyPassword(input: string, stored: string): boolean {
  if (stored.startsWith('$2')) {
    try {
      const bcrypt = require('bcrypt');
      return bcrypt.compareSync(input, stored);
    } catch {
      return false;
    }
  }
  if (stored.includes(':')) {
    const [salt, expected] = stored.split(':');
    const computed = crypto.pbkdf2Sync(input, salt, 10000, 64, 'sha512').toString('hex');
    return computed === expected;
  }
  return false;
}

export function isBcryptHash(stored: string): boolean {
  return stored.startsWith('$2');
}




========== 主后端（正常）对比 ==========

=== 主后端 auth.controller.ts ===
import {
  Controller,
  Post,
  Get,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';

@ApiTags('认证')
@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post('register')
  @Public()
  @ApiOperation({ summary: '用户注册（普通用户）' })
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '用户登录' })
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post('refresh')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '刷新 Token' })
  async refreshToken(@Body() dto: RefreshTokenDto) {
    return this.authService.refreshToken(dto.refreshToken);
  }

  @Get('profile')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取当前用户信息' })
  async getProfile(@CurrentUser('id') userId: string) {
    return this.authService.getProfile(userId);
  }

}

=== 主后端 auth.service.ts ===
import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { UsersService } from '../users/users.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { verifyPassword, hashPassword, isBcryptHash } from './password-utils';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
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
    const existingUser = await this.usersService.findByUsername(dto.username);
    if (existingUser) throw new ConflictException('用户名已存在');

    const existingEmail = await this.usersService.findByEmail(dto.email);
    if (existingEmail) throw new ConflictException('邮箱已存在');

    const hashedPassword = hashPassword(dto.password);
    const user = await this.usersService.create({
      username: dto.username,
      email: dto.email,
      nickname: dto.nickname,
      password: hashedPassword,
      role: 'user' as any, // 强制普通用户，管理员只能由数据库直接设置
    });

    const { password: _, ...result } = user;
    return this.generateTokens(result);
  }

  async login(dto: LoginDto) {
    const user = await this.usersService.findByUsernameWithPassword(dto.username);
    if (!user) throw new UnauthorizedException('用户名或密码错误');

    const ok = verifyPassword(dto.password, user.password);
    if (!ok) throw new UnauthorizedException('用户名或密码错误');

    if (!user.isActive) throw new UnauthorizedException('账号已被禁用');

    // bcrypt → pbkdf2 自动迁移
    if (isBcryptHash(user.password)) {
      const newHash = hashPassword(dto.password);
      await this.usersService.update(user.id, { password: newHash });
      this.logger.log(`用户 ${user.username} 密码已从 bcrypt 迁移为 pbkdf2`);
    }

    await this.usersService.updateLastLogin(user.id);

    const { password: _, ...safeUser } = user;
    return this.generateTokens(safeUser);
  }

  async refreshToken(refreshToken: string) {
    const payload = this.jwtService.verify(refreshToken, {
      secret: process.env.JWT_SECRET,
    });
    if (!payload) throw new UnauthorizedException('无效的刷新Token');

    const user = await this.usersService.findById(payload.sub);
    if (!user) throw new UnauthorizedException('用户不存在');

    const { password: _, ...safeUser } = user;
    return this.generateTokens(safeUser);
  }

  async getProfile(userId: string) {
    const user = await this.usersService.findById(userId);
    if (!user) throw new UnauthorizedException('用户不存在');
    const { password: _, ...safeUser } = user;
    return safeUser;
  }

  async resetPassword(userId: string, oldPassword: string, newPassword: string) {
    const user = await this.usersService.findById(userId);
    if (!user) throw new UnauthorizedException('用户不存在');
    const userWithPw = await this.usersService.findByUsernameWithPassword(user.username);
    if (!userWithPw) throw new UnauthorizedException('用户不存在');

    if (!verifyPassword(oldPassword, userWithPw.password)) {
      throw new UnauthorizedException('原密码错误');
    }

    const hashedPassword = hashPassword(newPassword);
    await this.usersService.update(userId, { password: hashedPassword });
    return { message: '密码已修改' };
  }

  private generateTokens(user: any) {
    const payload = { sub: user.id, username: user.username, role: user.role };
    return {
      accessToken: this.jwtService.sign(payload),
      refreshToken: this.jwtService.sign(payload, { expiresIn: '30d' }),
      user,
    };
  }
}


=== 主后端 auth.module.ts ===
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { LocalStrategy } from './strategies/local.strategy';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [
    UsersModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: config.get<string>('JWT_EXPIRES_IN', '24h'),
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, LocalStrategy],
  exports: [AuthService, JwtModule],
})
export class AuthModule {}

=== 主后端 app.module.ts ===
/**
 * 超导智联主后端根模块
 *
 * 功能：组装所有子模块，配置数据库连接（支持 PostgreSQL/SQLite/MySQL）
 * 数据库：优先 PostgreSQL，其次 SQLite，最后 MySQL
 */
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { ProductsModule } from './products/products.module';
import { CategoriesModule } from './categories/categories.module';
import { MetricsModule } from './metrics/metrics.module';
import { ServicesModule } from './services/services.module';
import { ApiKeysModule } from './api-keys/api-keys.module';
import { ModelApiKeysModule } from './model-api-keys/model-api-keys.module';
import { PermissionsModule } from './permissions/permissions.module';

@Module({
  imports: [
    // 全局限流：每 60 秒最多 100 个请求
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),

    // 加载环境变量（优先 .env.dev，其次 .env）
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env.dev', '.env'] }),

    // 数据库连接配置（根据 DB_TYPE 自动选择）
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const dbType = config.get<string>('DB_TYPE', 'postgres');

        // SQLite 模式（本地开发）
        if (dbType === 'sqlite') {
          return {
            type: 'better-sqlite3',
            database: config.get<string>('DB_PATH', './data/superlink.db'),
            autoLoadEntities: true,
            synchronize: true,
            logging: config.get<string>('LOG_LEVEL', 'debug') === 'debug',
          } as TypeOrmModuleOptions;
        }

        // PostgreSQL 模式（生产环境）
        if (dbType === 'postgres') {
          return {
            type: 'postgres',
            host: config.get<string>('DB_HOST', ''),
            port: config.get<number>('DB_PORT', 5432),
            username: config.get<string>('DB_USERNAME', 'superlink'),
            password: config.get<string>('DB_PASSWORD', ''),
            database: config.get<string>('DB_DATABASE', 'superlink'),
            autoLoadEntities: true,
            synchronize: true,
            logging: config.get<string>('LOG_LEVEL', 'debug') === 'debug',
          } as TypeOrmModuleOptions;
        }

        // MySQL 模式（备用）
        return {
          type: 'mysql',
          host: config.get<string>('DB_HOST', 'localhost'),
          port: config.get<number>('DB_PORT', 3306),
          username: config.get<string>('DB_USERNAME', 'superlink'),
          password: config.get<string>('DB_PASSWORD', ''),
          database: config.get<string>('DB_DATABASE', 'superlink'),
          autoLoadEntities: true,
          synchronize: true,
          logging: config.get<string>('LOG_LEVEL', 'debug') === 'debug',
          charset: 'utf8mb4',
          timezone: '+00:00',
        } as TypeOrmModuleOptions;
      },
    }),

    // 业务模块
    AuthModule,         // 认证模块
    UsersModule,        // 用户管理模块
    ProductsModule,     // 产品管理模块
    CategoriesModule,   // 分类管理模块
    MetricsModule,      // 服务器监控模块
    ServicesModule,     // 微服务管理模块
    ApiKeysModule,      // API 密钥模块
    ModelApiKeysModule, // 模型 API Key 管理模块
    PermissionsModule,  // 权限管理模块
  ],
})
export class AppModule {}


=== 主后端 password-utils.ts ===
import * as crypto from 'crypto';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
  return salt + ':' + hash;
}

export function verifyPassword(input: string, stored: string): boolean {
  if (stored.startsWith('$2')) {
    try {
      const bcrypt = require('bcryptjs');
      return bcrypt.compareSync(input, stored);
    } catch {
      return false;
    }
  }
  if (stored.includes(':')) {
    const [salt, expected] = stored.split(':');
    const computed = crypto.pbkdf2Sync(input, salt, 10000, 64, 'sha512').toString('hex');
    return computed === expected;
  }
  return false;
}

export function isBcryptHash(stored: string): boolean {
  return stored.startsWith('$2');
}


=== 主后端 users.service.ts ===
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Like, In } from 'typeorm';
import { User, UserRole } from './entities/user.entity';

interface FindUsersParams {
  keyword?: string;
  role?: UserRole;
  isActive?: boolean;
  page: number;
  limit: number;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
  ) {}

  async findUsers(params: FindUsersParams): Promise<{ items: User[]; total: number }> {
    const { keyword, role, isActive, page, limit } = params;
    const qb = this.usersRepository.createQueryBuilder('user');

    if (keyword) {
      qb.andWhere(
        '(user.username LIKE :kw OR user.email LIKE :kw OR user.nickname LIKE :kw)',
        { kw: `%${keyword}%` },
      );
    }

    if (role) {
      qb.andWhere('user.role = :role', { role });
    }

    if (isActive !== undefined) {
      qb.andWhere('user.isActive = :isActive', { isActive });
    }

    qb.orderBy('user.createdAt', 'DESC');

    const [items, total] = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return { items, total };
  }

  async findById(id: string): Promise<User | null> {
    return this.usersRepository.findOne({ where: { id } });
  }

  async findByUsername(username: string): Promise<User | null> {
    return this.usersRepository.findOne({ where: { username } });
  }

  async findByUsernameWithPassword(username: string): Promise<User | null> {
    return this.usersRepository.findOne({
      where: { username },
      select: [
        'id',
        'username',
        'email',
        'password',
        'nickname',
        'avatar',
        'role',
        'isActive',
        'lastLoginAt',
        'createdAt',
        'updatedAt',
      ],
    });
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.usersRepository.findOne({ where: { email } });
  }

  async create(data: Partial<User>): Promise<User> {
    const user = this.usersRepository.create(data);
    return this.usersRepository.save(user);
  }

  async updateLastLogin(id: string): Promise<void> {
    await this.usersRepository.update(id, { lastLoginAt: new Date() });
  }

  async update(id: string, data: Partial<User>): Promise<User> {
    const user = await this.findById(id);
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    await this.usersRepository.update(id, data);
    return this.findById(id) as Promise<User>;
  }

  async remove(id: string): Promise<void> {
    const user = await this.findById(id);
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    await this.usersRepository.delete(id);
  }
}

=== 管理后台 users.module.ts ===
/**
 * 用户管理模块
 *
 * 功能：用户 CRUD 操作、分页查询、角色/状态管理
 */
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './entities/user.entity';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [TypeOrmModule.forFeature([User]), AuditModule],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],  // 导出给 AuthModule 使用
})
export class UsersModule {}

