
============================================================
=== cdzl-backend/src ===
============================================================

--- cdzl-backend/src/api-keys/api-key.entity.ts ---
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn, Index } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';
import { User } from '../users/entities/user.entity';

@Entity('api_keys')
export class ApiKey {
  @ApiProperty({ description: '密钥 ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: '所属用户 ID' })
  @Column({ type: 'uuid' })
  @Index()
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @ApiProperty({ description: '密钥名称' })
  @Column({ type: 'varchar', length: 100 })
  keyName: string;

  @ApiProperty({ description: '密钥前缀（用于展示）' })
  @Column({ type: 'varchar', length: 20 })
  keyPrefix: string;

  @Column({ type: 'varchar', length: 255, unique: true, select: false })
  keyHash: string;

  @ApiProperty({ description: '权限范围' })
  @Column({ type: 'varchar', length: 500, default: 'read' })
  scopes: string;

  @ApiProperty({ description: '每分钟请求限制' })
  @Column({ type: 'int', default: 100 })
  rateLimit: number;

  @Column({ type: 'timestamp', nullable: true })
  expiresAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  lastUsedAt: Date;

  @ApiProperty({ description: '是否激活' })
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}


--- cdzl-backend/src/api-keys/api-keys.controller.ts ---
import { Controller, Get, Post, Delete, Param, Body, UseGuards, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ApiKeysService } from './api-keys.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@ApiTags('API 密钥管理')
@Controller('api-keys')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ApiKeysController {
  constructor(private readonly apiKeysService: ApiKeysService) {}

  @Get()
  @ApiOperation({ summary: '获取所有 API 密钥' })
  async findAll() {
    return this.apiKeysService.findAll();
  }

  @Get('mine')
  @ApiOperation({ summary: '获取当前用户的 API 密钥' })
  async findMine(@Req() req: any) {
    return this.apiKeysService.findAll(req.user.id);
  }

  @Post()
  @ApiOperation({ summary: '创建新的 API 密钥' })
  async create(@Req() req: any, @Body() dto: { keyName: string; scopes?: string; rateLimit?: number }) {
    const result = await this.apiKeysService.create(req.user.id, dto);
    return {
      id: result.id,
      keyName: result.keyName,
      keyPrefix: result.keyPrefix,
      apiKey: (result as any).rawKey,
      scopes: result.scopes,
      rateLimit: result.rateLimit,
      message: '请保存此密钥，关闭后将无法再次查看完整密钥',
    };
  }

  @Post(':id/revoke')
  @ApiOperation({ summary: '撤销 API 密钥' })
  async revoke(@Param('id') id: string) {
    return this.apiKeysService.revoke(id);
  }

  @Post(':id/regenerate')
  @ApiOperation({ summary: '重新生成 API 密钥' })
  async regenerate(@Param('id') id: string) {
    const result = await this.apiKeysService.regenerate(id);
    return {
      id: result.id,
      keyName: result.keyName,
      keyPrefix: result.keyPrefix,
      apiKey: (result as any).rawKey,
    };
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除 API 密钥' })
  async delete(@Param('id') id: string) {
    await this.apiKeysService.delete(id);
    return { message: '已删除' };
  }
}


--- cdzl-backend/src/api-keys/api-keys.module.ts ---
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiKey } from './api-key.entity';
import { ApiKeysService } from './api-keys.service';
import { ApiKeysController } from './api-keys.controller';

@Module({
  imports: [TypeOrmModule.forFeature([ApiKey])],
  controllers: [ApiKeysController],
  providers: [ApiKeysService],
  exports: [ApiKeysService],
})
export class ApiKeysModule {}


--- cdzl-backend/src/api-keys/api-keys.service.ts ---
import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApiKey } from './api-key.entity';
import * as crypto from 'crypto';
import * as bcrypt from 'bcryptjs';

@Injectable()
export class ApiKeysService {
  constructor(
    @InjectRepository(ApiKey)
    private readonly repo: Repository<ApiKey>,
  ) {}

  async create(userId: string, dto: { keyName: string; scopes?: string; rateLimit?: number; expiresAt?: Date }) {
    const rawKey = `sl_${crypto.randomBytes(24).toString('hex')}`;
    const keyHash = await bcrypt.hash(rawKey, 10);

    const key = this.repo.create({
      userId,
      keyName: dto.keyName,
      keyPrefix: rawKey.substring(0, 10),
      keyHash,
      scopes: dto.scopes || 'read',
      rateLimit: dto.rateLimit || 100,
      expiresAt: dto.expiresAt || undefined,
    });

    await this.repo.save(key);
    return { ...key, rawKey }; // 只返回一次原始密钥
  }

  async findAll(userId?: string) {
    const where: any = {};
    if (userId) where.userId = userId;
    return this.repo.find({ where, order: { createdAt: 'DESC' } });
  }

  async findOne(id: string) {
    const key = await this.repo.findOne({ where: { id } });
    if (!key) throw new NotFoundException('API 密钥不存在');
    return key;
  }

  async revoke(id: string) {
    const key = await this.findOne(id);
    key.isActive = false;
    return this.repo.save(key);
  }

  async regenerate(id: string) {
    const key = await this.findOne(id);
    const rawKey = `sl_${crypto.randomBytes(24).toString('hex')}`;
    key.keyHash = await bcrypt.hash(rawKey, 10);
    key.keyPrefix = rawKey.substring(0, 10);
    await this.repo.save(key);
    return { ...key, rawKey };
  }

  async validateApiKey(rawKey: string): Promise<ApiKey | null> {
    const prefix = rawKey.substring(0, 10);
    const keys = await this.repo.find({ where: { keyPrefix: prefix, isActive: true } });
    for (const key of keys) {
      const keyWithHash = await this.repo.findOne({ where: { id: key.id }, select: ['id', 'keyHash', 'userId', 'scopes', 'rateLimit'] });
      if (keyWithHash && await bcrypt.compare(rawKey, keyWithHash.keyHash)) {
        await this.repo.update(key.id, { lastUsedAt: new Date() });
        return key;
      }
    }
    return null;
  }

  async delete(id: string) {
    const result = await this.repo.delete(id);
    if (result.affected === 0) throw new NotFoundException('API 密钥不存在');
  }
}


--- cdzl-backend/src/app.module.ts ---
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


--- cdzl-backend/src/auth/auth.controller.ts ---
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

--- cdzl-backend/src/auth/auth.module.ts ---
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

--- cdzl-backend/src/auth/auth.service.ts ---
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


--- cdzl-backend/src/auth/dto/login.dto.ts ---
import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength, MaxLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ description: '用户名', example: 'admin' })
  @IsString()
  @MinLength(3)
  @MaxLength(50)
  username: string;

  @ApiProperty({ description: '密码', example: 'password123' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password: string;
}

--- cdzl-backend/src/auth/dto/refresh-token.dto.ts ---
import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class RefreshTokenDto {
  @ApiProperty({ description: '刷新令牌' })
  @IsString()
  refreshToken: string;
}

--- cdzl-backend/src/auth/dto/register.dto.ts ---
import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsEmail,
  MinLength,
  MaxLength,
  IsOptional,
} from 'class-validator';

export class RegisterDto {
  @ApiProperty({ description: '用户名', example: 'newuser' })
  @IsString()
  @MinLength(3)
  @MaxLength(50)
  username: string;

  @ApiProperty({ description: '邮箱', example: 'user@example.com' })
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiProperty({ description: '密码', example: 'password123' })
  @IsString()
  @MinLength(6)
  @MaxLength(128)
  password: string;

  @ApiProperty({ description: '昵称', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  nickname?: string;

  @ApiProperty({ description: '角色', required: false, enum: ['admin', 'user'] })
  @IsOptional()
  @IsString()
  role?: string;
}

--- cdzl-backend/src/auth/password-utils.ts ---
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


--- cdzl-backend/src/auth/strategies/jwt.strategy.ts ---
import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';

interface JwtPayload {
  sub: string;
  username: string;
  role: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload) {
    return {
      id: payload.sub,
      username: payload.username,
      role: payload.role,
    };
  }
}

--- cdzl-backend/src/auth/strategies/local.strategy.ts ---
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-local';
import { AuthService } from '../auth.service';

@Injectable()
export class LocalStrategy extends PassportStrategy(Strategy) {
  constructor(private authService: AuthService) {
    super({
      usernameField: 'username',
      passwordField: 'password',
    });
  }

  async validate(username: string, password: string): Promise<any> {
    const user = await this.authService.validateUser(username, password);
    if (!user) {
      throw new UnauthorizedException('用户名或密码错误');
    }
    return user;
  }
}

--- cdzl-backend/src/categories/categories.controller.ts ---
import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Public } from '../common/decorators/public.decorator';

@ApiTags('分类')
@Controller('categories')
export class CategoriesController {
  constructor(private categoriesService: CategoriesService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '创建分类' })
  async create(@Body() dto: CreateCategoryDto) {
    return this.categoriesService.create(dto);
  }

  @Get()
  @Public()
  @ApiOperation({ summary: '获取所有分类（树形结构）' })
  async findAll() {
    return this.categoriesService.findAll();
  }

  @Get(':id')
  @Public()
  @ApiOperation({ summary: '获取分类详情' })
  async findOne(@Param('id') id: string) {
    return this.categoriesService.findById(id);
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '更新分类' })
  async update(@Param('id') id: string, @Body() dto: UpdateCategoryDto) {
    return this.categoriesService.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '删除分类' })
  async remove(@Param('id') id: string) {
    await this.categoriesService.remove(id);
  }
}

--- cdzl-backend/src/categories/categories.module.ts ---
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';
import { Category } from './entities/category.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Category])],
  controllers: [CategoriesController],
  providers: [CategoriesService],
  exports: [CategoriesService],
})
export class CategoriesModule {}

--- cdzl-backend/src/categories/categories.service.ts ---
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Category } from './entities/category.entity';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@Injectable()
export class CategoriesService {
  constructor(
    @InjectRepository(Category)
    private categoriesRepository: Repository<Category>,
  ) {}

  async create(dto: CreateCategoryDto): Promise<Category> {
    const category = this.categoriesRepository.create(dto);
    return this.categoriesRepository.save(category);
  }

  async findAll(): Promise<Category[]> {
    return this.categoriesRepository.find({
      relations: ['children'],
      order: { sortOrder: 'ASC', name: 'ASC' },
    });
  }

  async findById(id: string): Promise<Category> {
    const category = await this.categoriesRepository.findOne({
      where: { id },
      relations: ['children', 'products'],
    });
    if (!category) {
      throw new NotFoundException('分类不存在');
    }
    return category;
  }

  async update(id: string, dto: UpdateCategoryDto): Promise<Category> {
    const category = await this.findById(id);
    Object.assign(category, dto);
    return this.categoriesRepository.save(category);
  }

  async remove(id: string): Promise<void> {
    const category = await this.findById(id);
    await this.categoriesRepository.remove(category);
  }
}

--- cdzl-backend/src/categories/dto/create-category.dto.ts ---
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsBoolean, IsNumber, MaxLength } from 'class-validator';

export class CreateCategoryDto {
  @ApiProperty({ description: '分类名称' })
  @IsString()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ description: '分类描述' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ description: '父分类 ID' })
  @IsOptional()
  @IsString()
  parentId?: string;

  @ApiPropertyOptional({ description: '排序权重' })
  @IsOptional()
  @IsNumber()
  sortOrder?: number;

  @ApiPropertyOptional({ description: '是否启用' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

--- cdzl-backend/src/categories/dto/update-category.dto.ts ---
import { PartialType } from '@nestjs/swagger';
import { CreateCategoryDto } from './create-category.dto';

export class UpdateCategoryDto extends PartialType(CreateCategoryDto) {}

--- cdzl-backend/src/categories/entities/category.entity.ts ---
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  OneToMany,
  Index,
} from 'typeorm';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Product } from '../../products/entities/product.entity';

@Entity('categories')
export class Category {
  @ApiProperty({ description: '分类 ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: '分类名称' })
  @Index()
  @Column({ type: 'varchar', length: 100 })
  name: string;

  @ApiPropertyOptional({ description: '分类描述' })
  @Column({ type: 'varchar', length: 500, nullable: true })
  description: string;

  @ApiPropertyOptional({ description: '父分类 ID' })
  @Column({ type: 'uuid', nullable: true })
  parentId: string;

  @ApiProperty({ description: '排序权重' })
  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  @ApiProperty({ description: '是否启用' })
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @ApiPropertyOptional({ description: '子分类' })
  @OneToMany(() => Category, (category) => category.parent)
  children: Category[];

  @ApiPropertyOptional({ description: '父分类' })
  @ManyToOne(() => Category, (category) => category.children, {
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'parentId' })
  parent: Category;

  @ApiPropertyOptional({ description: '产品列表' })
  @OneToMany(() => Product, (product) => product.category)
  products: Product[];

  @ApiProperty({ description: '创建时间' })
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty({ description: '更新时间' })
  @UpdateDateColumn()
  updatedAt: Date;
}

--- cdzl-backend/src/common/decorators/current-user.decorator.ts ---
import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export const CurrentUser = createParamDecorator(
  (data: string | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user;

    return data ? user?.[data] : user;
  },
);

--- cdzl-backend/src/common/decorators/public.decorator.ts ---
import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

--- cdzl-backend/src/common/dto/pagination.dto.ts ---
import { IsOptional, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class PaginationDto {
  @ApiPropertyOptional({ description: '页码', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ description: '每页数量', default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}

export interface PaginatedResult<T> {
  items: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export function paginate<T>(
  items: T[],
  total: number,
  page: number,
  limit: number,
): PaginatedResult<T> {
  return {
    items,
    meta: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}

--- cdzl-backend/src/common/filters/http-exception.filter.ts ---
import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let errors: any = null;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (typeof exceptionResponse === 'object') {
        const resp = exceptionResponse as any;
        message = resp.message || exception.message;
        errors = resp.errors || null;

        // class-validator 返回的 message 可能是数组
        if (Array.isArray(message)) {
          errors = message;
          message = 'Validation failed';
        }
      }
    } else if (exception instanceof Error) {
      message = exception.message;
      this.logger.error(
        `Unhandled error: ${exception.message}`,
        exception.stack,
      );
    }

    this.logger.warn(
      `${request.method} ${request.url} → ${status} ${message}`,
    );

    response.status(status).json({
      code: status,
      message,
      errors,
      timestamp: Date.now(),
      path: request.url,
    });
  }
}

--- cdzl-backend/src/common/guards/jwt-auth.guard.ts ---
import { Injectable, ExecutionContext } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    return super.canActivate(context);
  }
}

--- cdzl-backend/src/common/interceptors/logging.interceptor.ts ---
import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const ctx = context.switchToHttp();
    const request = ctx.getRequest();
    const { method, url } = request;
    const now = Date.now();

    return next.handle().pipe(
      tap(() => {
        const response = ctx.getResponse();
        const statusCode = response.statusCode;
        const duration = Date.now() - now;
        this.logger.log(`${method} ${url} ${statusCode} ${duration}ms`);
      }),
    );
  }
}

--- cdzl-backend/src/common/interceptors/transform.interceptor.ts ---
import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface ApiResponse<T> {
  code: number;
  message: string;
  data: T;
  timestamp: number;
}

@Injectable()
export class TransformInterceptor<T>
  implements NestInterceptor<T, ApiResponse<T>>
{
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiResponse<T>> {
    const ctx = context.switchToHttp();
    const response = ctx.getResponse();
    const statusCode = response.statusCode;

    return next.handle().pipe(
      map((data) => ({
        code: statusCode,
        message: 'success',
        data: data ?? null,
        timestamp: Date.now(),
      })),
    );
  }
}

--- cdzl-backend/src/main.ts ---
/**
 * 超导智联主后端入口文件
 *
 * 功能：启动 NestJS 应用，配置全局管道、过滤器、拦截器、CORS、Swagger
 * 端口：9000（可通过 APP_PORT 环境变量覆盖）
 * 前缀：/api/v1（可通过 APP_PREFIX 环境变量覆盖）
 */
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);
  const logger = new Logger('Bootstrap');

  // 全局路由前缀
  const prefix = configService.get<string>('APP_PREFIX', '/api/v1');
  app.setGlobalPrefix(prefix);

  // 全局参数验证管道：自动类型转换、隐式转换
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // 全局异常过滤器：统一错误响应格式
  app.useGlobalFilters(new HttpExceptionFilter());

  // 全局拦截器：日志记录 + 响应格式转换
  app.useGlobalInterceptors(new LoggingInterceptor(), new TransformInterceptor());

  // CORS 跨域配置
  app.enableCors({
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  // Swagger API 文档
  const swaggerConfig = new DocumentBuilder()
    .setTitle('超导智联 API')
    .setDescription('超导智联平台后端接口文档')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup(`${prefix}/docs`, app, document);

  // 启动服务
  const port = configService.get<number>('APP_PORT', 3000);
  await app.listen(port);
  logger.log(`Application running on http://localhost:${port}${prefix}`);
  logger.log(`Swagger docs at http://localhost:${port}${prefix}/docs`);
}
bootstrap();


--- cdzl-backend/src/metrics/dto/query-metric.dto.ts ---
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsEnum } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class QueryMetricDto extends PaginationDto {
  @ApiPropertyOptional({ description: '服务器标识' })
  @IsOptional()
  @IsString()
  serverId?: string;

  @ApiPropertyOptional({ description: '统计周期', enum: ['1h', '24h', '7d'] })
  @IsOptional()
  @IsEnum(['1h', '24h', '7d'])
  period?: '1h' | '24h' | '7d';
}

--- cdzl-backend/src/metrics/dto/record-metric.dto.ts ---
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsNumber } from 'class-validator';

export class RecordMetricDto {
  @ApiProperty({ description: '服务器标识' })
  @IsString()
  serverId: string;

  @ApiPropertyOptional({ description: '服务器名称' })
  @IsOptional()
  @IsString()
  serverName?: string;

  @ApiPropertyOptional({ description: 'CPU 使用率 (%)' })
  @IsOptional()
  @IsNumber()
  cpuUsage?: number;

  @ApiPropertyOptional({ description: 'CPU 核心数' })
  @IsOptional()
  @IsNumber()
  cpuCores?: number;

  @ApiPropertyOptional({ description: 'CPU 负载 (1min)' })
  @IsOptional()
  @IsNumber()
  loadAverage1m?: number;

  @ApiPropertyOptional({ description: 'CPU 负载 (5min)' })
  @IsOptional()
  @IsNumber()
  loadAverage5m?: number;

  @ApiPropertyOptional({ description: 'CPU 负载 (15min)' })
  @IsOptional()
  @IsNumber()
  loadAverage15m?: number;

  @ApiPropertyOptional({ description: '内存总量 (bytes)' })
  @IsOptional()
  @IsNumber()
  memoryTotal?: number;

  @ApiPropertyOptional({ description: '内存已用 (bytes)' })
  @IsOptional()
  @IsNumber()
  memoryUsed?: number;

  @ApiPropertyOptional({ description: '内存使用率 (%)' })
  @IsOptional()
  @IsNumber()
  memoryUsagePercent?: number;

  @ApiPropertyOptional({ description: '磁盘总量 (bytes)' })
  @IsOptional()
  @IsNumber()
  diskTotal?: number;

  @ApiPropertyOptional({ description: '磁盘已用 (bytes)' })
  @IsOptional()
  @IsNumber()
  diskUsed?: number;

  @ApiPropertyOptional({ description: '磁盘使用率 (%)' })
  @IsOptional()
  @IsNumber()
  diskUsagePercent?: number;

  @ApiPropertyOptional({ description: '网络接收 (bytes/s)' })
  @IsOptional()
  @IsNumber()
  networkRxBytes?: number;

  @ApiPropertyOptional({ description: '网络发送 (bytes/s)' })
  @IsOptional()
  @IsNumber()
  networkTxBytes?: number;

  @ApiPropertyOptional({ description: '服务器运行时间 (秒)' })
  @IsOptional()
  @IsNumber()
  uptime?: number;
}

--- cdzl-backend/src/metrics/entities/server-metric.entity.ts ---
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('server_metrics')
@Index(['serverId', 'recordedAt'])
export class ServerMetric {
  @ApiProperty({ description: '记录 ID' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: '服务器标识' })
  @Index()
  @Column({ type: 'varchar', length: 100 })
  serverId: string;

  @ApiProperty({ description: '服务器名称' })
  @Column({ type: 'varchar', length: 200, nullable: true })
  serverName: string;

  // CPU
  @ApiProperty({ description: 'CPU 使用率 (%)' })
  @Column({ type: 'float', nullable: true })
  cpuUsage: number;

  @ApiProperty({ description: 'CPU 核心数' })
  @Column({ type: 'int', nullable: true })
  cpuCores: number;

  @ApiProperty({ description: 'CPU 负载 (1min)' })
  @Column({ type: 'float', nullable: true })
  loadAverage1m: number;

  @ApiProperty({ description: 'CPU 负载 (5min)' })
  @Column({ type: 'float', nullable: true })
  loadAverage5m: number;

  @ApiProperty({ description: 'CPU 负载 (15min)' })
  @Column({ type: 'float', nullable: true })
  loadAverage15m: number;

  // Memory
  @ApiProperty({ description: '内存总量 (bytes)' })
  @Column({ type: 'bigint', nullable: true })
  memoryTotal: number;

  @ApiProperty({ description: '内存已用 (bytes)' })
  @Column({ type: 'bigint', nullable: true })
  memoryUsed: number;

  @ApiProperty({ description: '内存使用率 (%)' })
  @Column({ type: 'float', nullable: true })
  memoryUsagePercent: number;

  // Disk
  @ApiProperty({ description: '磁盘总量 (bytes)' })
  @Column({ type: 'bigint', nullable: true })
  diskTotal: number;

  @ApiProperty({ description: '磁盘已用 (bytes)' })
  @Column({ type: 'bigint', nullable: true })
  diskUsed: number;

  @ApiProperty({ description: '磁盘使用率 (%)' })
  @Column({ type: 'float', nullable: true })
  diskUsagePercent: number;

  // Network
  @ApiProperty({ description: '网络接收 (bytes/s)' })
  @Column({ type: 'bigint', nullable: true })
  networkRxBytes: number;

  @ApiProperty({ description: '网络发送 (bytes/s)' })
  @Column({ type: 'bigint', nullable: true })
  networkTxBytes: number;

  @ApiProperty({ description: '服务器运行时间 (秒)' })
  @Column({ type: 'int', nullable: true })
  uptime: number;

  @ApiProperty({ description: '记录时间' })
  @CreateDateColumn()
  recordedAt: Date;
}

--- cdzl-backend/src/metrics/gateways/metrics.gateway.ts ---
import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';
import { MetricsService } from '../metrics.service';

@WebSocketGateway({
  namespace: '/metrics',
  cors: {
    origin: true,
    credentials: true,
  },
})
export class MetricsGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(MetricsGateway.name);
  private clientSubscriptions = new Map<string, Set<string>>();

  constructor(private metricsService: MetricsService) {}

  handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);
    this.clientSubscriptions.set(client.id, new Set());
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
    this.clientSubscriptions.delete(client.id);
  }

  @SubscribeMessage('subscribe')
  handleSubscribe(client: Socket, serverId: string) {
    const subscriptions = this.clientSubscriptions.get(client.id);
    if (subscriptions) {
      subscriptions.add(serverId);
    }
    client.join(`server:${serverId}`);
    this.logger.log(`Client ${client.id} subscribed to ${serverId}`);
    return { event: 'subscribed', data: { serverId } };
  }

  @SubscribeMessage('unsubscribe')
  handleUnsubscribe(client: Socket, serverId: string) {
    const subscriptions = this.clientSubscriptions.get(client.id);
    if (subscriptions) {
      subscriptions.delete(serverId);
    }
    client.leave(`server:${serverId}`);
    return { event: 'unsubscribed', data: { serverId } };
  }

  @SubscribeMessage('getLatest')
  async handleGetLatest(client: Socket, serverId: string) {
    const metric = await this.metricsService.getLatest(serverId);
    client.emit('metricUpdate', metric);
  }

  /**
   * 向订阅了该服务器的客户端广播指标更新
   */
  broadcastMetricUpdate(serverId: string, metric: any) {
    this.server.to(`server:${serverId}`).emit('metricUpdate', {
      serverId,
      ...metric,
      timestamp: Date.now(),
    });
  }

  /**
   * 向所有连接的客户端广播系统告警
   */
  broadcastAlert(serverId: string, alert: any) {
    this.server.to(`server:${serverId}`).emit('alert', {
      serverId,
      ...alert,
      timestamp: Date.now(),
    });
  }
}

--- cdzl-backend/src/metrics/metrics.controller.ts ---
import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { MetricsService } from './metrics.service';
import { RecordMetricDto } from './dto/record-metric.dto';
import { QueryMetricDto } from './dto/query-metric.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Public } from '../common/decorators/public.decorator';

@ApiTags('服务器监控')
@Controller('metrics')
export class MetricsController {
  constructor(private metricsService: MetricsService) {}

  @Post('record')
  @Public()
  @ApiOperation({ summary: '上报服务器指标数据（由 agent 调用）' })
  async record(@Body() data: RecordMetricDto) {
    return this.metricsService.record(data);
  }

  @Get('servers')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取所有服务器列表' })
  async getServers() {
    return this.metricsService.getServersList();
  }

  @Get('latest/:serverId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取服务器最新指标' })
  async getLatest(@Param('serverId') serverId: string) {
    return this.metricsService.getLatest(serverId);
  }

  @Get('history/:serverId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取服务器历史指标' })
  async getHistory(
    @Param('serverId') serverId: string,
    @Query() query: QueryMetricDto,
  ) {
    return this.metricsService.getHistory(serverId, undefined, undefined, query.limit);
  }

  @Get('stats/:serverId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取服务器统计概览' })
  async getStats(
    @Param('serverId') serverId: string,
    @Query('period') period: '1h' | '24h' | '7d' = '24h',
  ) {
    return this.metricsService.getStats(serverId, period);
  }
}

--- cdzl-backend/src/metrics/metrics.module.ts ---
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MetricsController } from './metrics.controller';
import { MetricsService } from './metrics.service';
import { MetricsGateway } from './gateways/metrics.gateway';
import { ServerMetric } from './entities/server-metric.entity';

@Module({
  imports: [TypeOrmModule.forFeature([ServerMetric])],
  controllers: [MetricsController],
  providers: [MetricsService, MetricsGateway],
  exports: [MetricsService, MetricsGateway],
})
export class MetricsModule {}

--- cdzl-backend/src/metrics/metrics.service.ts ---
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, LessThanOrEqual, MoreThanOrEqual } from 'typeorm';
import { ServerMetric } from './entities/server-metric.entity';

@Injectable()
export class MetricsService {
  private readonly logger = new Logger(MetricsService.name);

  constructor(
    @InjectRepository(ServerMetric)
    private metricsRepository: Repository<ServerMetric>,
  ) {}

  async record(data: Partial<ServerMetric>): Promise<ServerMetric> {
    const metric = this.metricsRepository.create(data);
    return this.metricsRepository.save(metric);
  }

  async getLatest(serverId: string): Promise<ServerMetric | null> {
    return this.metricsRepository.findOne({
      where: { serverId },
      order: { recordedAt: 'DESC' },
    });
  }

  async getHistory(
    serverId: string,
    startTime?: Date,
    endTime?: Date,
    limit = 100,
  ): Promise<ServerMetric[]> {
    const where: any = { serverId };

    if (startTime && endTime) {
      where.recordedAt = Between(startTime, endTime);
    } else if (startTime) {
      where.recordedAt = MoreThanOrEqual(startTime);
    } else if (endTime) {
      where.recordedAt = LessThanOrEqual(endTime);
    }

    return this.metricsRepository.find({
      where,
      order: { recordedAt: 'DESC' },
      take: limit,
    });
  }

  async getServersList(): Promise<string[]> {
    const result = await this.metricsRepository
      .createQueryBuilder('m')
      .select('DISTINCT m.serverId', 'serverId')
      .getRawMany();

    return result.map((r) => r.serverId);
  }

  async cleanup(before: Date): Promise<number> {
    const result = await this.metricsRepository.delete({
      recordedAt: LessThanOrEqual(before),
    });
    return result.affected || 0;
  }

  async getStats(serverId: string, period: '1h' | '24h' | '7d' = '24h') {
    const now = new Date();
    let startTime: Date;

    switch (period) {
      case '1h':
        startTime = new Date(now.getTime() - 60 * 60 * 1000);
        break;
      case '7d':
        startTime = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      default:
        startTime = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    }

    const metrics = await this.getHistory(serverId, startTime, now, 1000);

    if (metrics.length === 0) {
      return null;
    }

    const latest = metrics[0];

    return {
      serverId,
      period,
      current: {
        cpuUsage: latest.cpuUsage,
        memoryUsagePercent: latest.memoryUsagePercent,
        diskUsagePercent: latest.diskUsagePercent,
        uptime: latest.uptime,
      },
      average: {
        cpuUsage: this.average(metrics.map((m) => m.cpuUsage)),
        memoryUsagePercent: this.average(metrics.map((m) => m.memoryUsagePercent)),
      },
      max: {
        cpuUsage: Math.max(...metrics.map((m) => m.cpuUsage ?? 0)),
        memoryUsagePercent: Math.max(...metrics.map((m) => m.memoryUsagePercent ?? 0)),
      },
      dataPoints: metrics.length,
      timeRange: {
        start: startTime,
        end: now,
      },
    };
  }

  private average(values: (number | undefined | null)[]): number {
    const valid = values.filter((v): v is number => v != null);
    if (valid.length === 0) return 0;
    return valid.reduce((a, b) => a + b, 0) / valid.length;
  }
}

--- cdzl-backend/src/model-api-keys/model-api-key.entity.ts ---
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('model_api_keys')
export class ModelApiKey {
  @ApiProperty({ description: 'ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: '模型供应商名称', examples: ['mimo', 'deepseek', 'openai', 'minimax', 'volcengine'] })
  @Column({ type: 'varchar', length: 50 })
  providerName: string;

  @ApiProperty({ description: 'API Key（加密存储）' })
  @Column({ type: 'text', select: false })
  apiKey: string;

  @ApiProperty({ description: 'API Base URL' })
  @Column({ type: 'varchar', length: 500, default: '' })
  baseUrl: string;

  @ApiProperty({ description: '模型名称（可选，区分同一 provider 不同模型）' })
  @Column({ type: 'varchar', length: 100, nullable: true })
  modelName: string;

  @ApiProperty({ description: '最后验证时间' })
  @Column({ type: 'timestamp', nullable: true })
  lastVerifiedAt: Date;

  @ApiProperty({ description: '验证状态', enum: ['pending', 'valid', 'invalid', 'error'] })
  @Column({ type: 'varchar', length: 20, default: 'pending' })
  verificationStatus: string;

  @ApiProperty({ description: '是否启用' })
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @ApiProperty({ description: '过期时间' })
  @Column({ type: 'timestamp', nullable: true })
  expiresAt: Date;

  @ApiProperty({ description: '备注' })
  @Column({ type: 'varchar', length: 500, default: '' })
  remark: string;

  @ApiProperty({ description: '优先级（同 provider 多 Key 时，数字越小优先级越高）' })
  @Column({ type: 'int', default: 0 })
  priority: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}


--- cdzl-backend/src/model-api-keys/model-api-keys.controller.ts ---
import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { ModelApiKeysService } from './model-api-keys.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ModelApiKey } from './model-api-key.entity';

@ApiTags('模型 API Key 管理')
@Controller('model-api-keys')
export class ModelApiKeysController {
  constructor(private readonly service: ModelApiKeysService) {}

  /**
   * 子服务查询可用 Key（无需 JWT 认证，按 providerName 过滤）
   * 任何服务都可以调用此接口获取可用的模型 Key
   */
  @Get('available')
  @ApiOperation({ summary: '【开放】查询可用模型 Key（供子服务调用）' })
  @ApiQuery({ name: 'providerName', required: false })
  async getAvailableKeys(@Query('providerName') providerName?: string) {
    return this.service.getAvailableKeys(providerName);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取所有模型 API Key（管理员）' })
  @ApiQuery({ name: 'providerName', required: false })
  @ApiQuery({ name: 'isActive', required: false })
  async findAll(
    @Query('providerName') providerName?: string,
    @Query('isActive') isActive?: string,
  ) {
    return this.service.findAll({
      providerName,
      isActive: isActive !== undefined ? isActive === 'true' : undefined,
    });
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取单个模型 API Key' })
  async findOne(@Param('id') id: string) {
    return this.service.findById(id);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '创建模型 API Key' })
  async create(@Body() dto: Partial<ModelApiKey>) {
    return this.service.create(dto);
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '更新模型 API Key' })
  async update(@Param('id') id: string, @Body() dto: Partial<ModelApiKey>) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '删除模型 API Key' })
  async delete(@Param('id') id: string) {
    return this.service.delete(id);
  }

  @Post(':id/toggle')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '启用/禁用模型 API Key' })
  async toggle(@Param('id') id: string, @Body('isActive') isActive: boolean) {
    return this.service.toggleActive(id, isActive);
  }

  @Post(':id/verify')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '验证单个 Key 连通性' })
  async verifyKey(@Param('id') id: string) {
    return this.service.verifyKey(id);
  }

  @Post('verify-all')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '批量验证所有活跃 Key 连通性' })
  async verifyAllKeys() {
    return this.service.verifyAllKeys();
  }
}


--- cdzl-backend/src/model-api-keys/model-api-keys.module.ts ---
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ModelApiKey } from './model-api-key.entity';
import { ModelApiKeysService } from './model-api-keys.service';
import { ModelApiKeysController } from './model-api-keys.controller';

@Module({
  imports: [TypeOrmModule.forFeature([ModelApiKey])],
  controllers: [ModelApiKeysController],
  providers: [ModelApiKeysService],
  exports: [ModelApiKeysService],
})
export class ModelApiKeysModule {}


--- cdzl-backend/src/model-api-keys/model-api-keys.service.ts ---
import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindOptionsWhere } from 'typeorm';
import { ModelApiKey } from './model-api-key.entity';

@Injectable()
export class ModelApiKeysService {
  private readonly logger = new Logger(ModelApiKeysService.name);

  constructor(
    @InjectRepository(ModelApiKey)
    private readonly repo: Repository<ModelApiKey>,
  ) {}

  /** 查询所有（管理员） */
  async findAll(filter?: { providerName?: string; isActive?: boolean }) {
    const where: FindOptionsWhere<ModelApiKey> = {};
    if (filter?.providerName) where.providerName = filter.providerName;
    if (filter?.isActive !== undefined) where.isActive = filter.isActive;
    return this.repo.find({ where, order: { priority: 'ASC', createdAt: 'DESC' } });
  }

  /** 按 ID 查询（包含 apiKey，因为 column 设置了 select: false） */
  async findById(id: string) {
    const key = await this.repo.findOne({
      where: { id },
      select: ['id', 'providerName', 'apiKey', 'baseUrl', 'modelName', 'isActive',
               'expiresAt', 'remark', 'priority', 'verificationStatus', 'lastVerifiedAt',
               'createdAt', 'updatedAt'],
    });
    if (!key) throw new NotFoundException(`模型 API Key ${id} 不存在`);
    return key;
  }

  /** 创建 */
  async create(dto: Partial<ModelApiKey>) {
    const entity = this.repo.create(dto);
    const saved = await this.repo.save(entity);
    this.logger.log(`创建模型 API Key: ${saved.providerName} (${saved.id})`);
    return saved;
  }

  /** 更新 */
  async update(id: string, dto: Partial<ModelApiKey>) {
    const key = await this.findById(id);
    Object.assign(key, dto);
    const saved = await this.repo.save(key);
    this.logger.log(`更新模型 API Key: ${saved.providerName} (${saved.id})`);
    return saved;
  }

  /** 删除 */
  async delete(id: string) {
    const key = await this.findById(id);
    await this.repo.remove(key);
    this.logger.log(`删除模型 API Key: ${key.providerName} (${id})`);
    return { message: '已删除' };
  }

  /** 启用/禁用 */
  async toggleActive(id: string, isActive: boolean) {
    const key = await this.findById(id);
    key.isActive = isActive;
    return this.repo.save(key);
  }

  /**
   * 获取所有活跃且未过期的 Key（供子服务查询用）
   * 子服务按 providerName 过滤即可获取可用 Key
   */
  async getAvailableKeys(providerName?: string) {
    const where: FindOptionsWhere<ModelApiKey> = { isActive: true };
    if (providerName) where.providerName = providerName;

    const keys = await this.repo.find({
      where,
      order: { priority: 'ASC' },
      select: ['id', 'providerName', 'apiKey', 'baseUrl', 'modelName', 'priority', 'expiresAt', 'lastVerifiedAt', 'verificationStatus'],
    });

    // 过滤已过期的 Key
    const now = new Date();
    return keys.filter(k => !k.expiresAt || k.expiresAt > now);
  }

  /**
   * 验证单个 Key 的连通性
   * 调用对应 provider 的真实 API 发一个最小请求
   */
  async verifyKey(id: string): Promise<{ success: boolean; latencyMs?: number; error?: string }> {
    const key = await this.findById(id);
    const startTime = Date.now();

    try {
      const result = await this.pingProvider(key);
      const latencyMs = Date.now() - startTime;

      key.lastVerifiedAt = new Date();
      key.verificationStatus = result.success ? 'valid' : 'invalid';
      await this.repo.save(key);

      this.logger.log(`验证 Key ${key.providerName} (${id}): ${result.success ? '有效' : '无效'} (${latencyMs}ms)`);
      return { success: result.success, latencyMs, error: result.error };
    } catch (err: any) {
      const latencyMs = Date.now() - startTime;
      key.lastVerifiedAt = new Date();
      key.verificationStatus = 'error';
      await this.repo.save(key);

      this.logger.warn(`验证 Key ${key.providerName} (${id}) 出错: ${err.message}`);
      return { success: false, latencyMs, error: err.message };
    }
  }

  /**
   * 批量验证所有活跃 Key
   */
  async verifyAllKeys(): Promise<{ total: number; valid: number; invalid: number; errors: number }> {
    const keys = await this.repo.find({ where: { isActive: true } });
    let valid = 0, invalid = 0, errors = 0;

    for (const key of keys) {
      try {
        const result = await this.verifyKey(key.id);
        if (result.success) valid++;
        else invalid++;
      } catch {
        errors++;
      }
    }

    this.logger.log(`批量验证完成: 总计=${keys.length}, 有效=${valid}, 无效=${invalid}, 错误=${errors}`);
    return { total: keys.length, valid, invalid, errors };
  }

  /**
   * 向 provider 发送最小请求验证 Key 是否有效
   * 根据协议类型选择验证策略：
   * - OpenAI 兼容：GET /models → POST /chat/completions
   * - Anthropic 兼容：POST /messages
   */
  private async pingProvider(key: ModelApiKey): Promise<{ success: boolean; error?: string }> {
    const baseUrl = key.baseUrl?.replace(/\/+$/, '') || this.getDefaultBaseUrl(key.providerName);
    const apiKey = key.apiKey;
    const provider = key.providerName?.toLowerCase() || '';

    // 判断协议类型
    const isAnthropicProtocol = provider === 'anthropic' || provider === 'anthropic-compatible';
    const isGoogleProtocol = provider === 'google';

    if (isAnthropicProtocol) {
      return this.pingAnthropicProvider(baseUrl, apiKey, key.modelName);
    }
    if (isGoogleProtocol) {
      return this.pingGoogleProvider(baseUrl, apiKey);
    }

    // OpenAI 兼容协议：GET /models → POST /chat/completions
    return this.pingOpenAICompatibleProvider(baseUrl, apiKey, key.modelName);
  }

  /** 验证 OpenAI 兼容协议的 Key */
  private async pingOpenAICompatibleProvider(
    baseUrl: string, apiKey: string, modelName?: string | null,
  ): Promise<{ success: boolean; error?: string }> {
    // 方法1：GET /models
    {
      const url = `${baseUrl}/models`;
      try {
        const resp = await fetch(url, {
          method: 'GET',
          headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(10000),
        });
        if (resp.ok) return { success: true };
        this.logger.warn(`GET ${url} 返回 ${resp.status}，尝试 POST /chat/completions`);
      } catch (err: any) {
        this.logger.warn(`GET ${url} 失败: ${err.message}，尝试 POST /chat/completions`);
      }
    }

    // 方法2：POST /chat/completions
    {
      const url = `${baseUrl}/chat/completions`;
      try {
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: modelName || 'gpt-3.5-turbo',
            messages: [{ role: 'user', content: 'hi' }],
            max_tokens: 1,
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (resp.ok) return { success: true };
        const body = await resp.text().catch(() => '');
        if (resp.status === 401 || resp.status === 403) {
          return { success: false, error: `认证失败 (${resp.status}): ${body.slice(0, 200)}` };
        }
        return { success: false, error: `HTTP ${resp.status}: ${body.slice(0, 200)}` };
      } catch (err: any) {
        if (err.name === 'TimeoutError' || err.message?.includes('timeout')) {
          return { success: false, error: '连接超时 (15s)' };
        }
        return { success: false, error: `网络错误: ${err.message}` };
      }
    }
  }

  /** 验证 Google Gemini Key（x-goog-api-key header，GET /models） */
  private async pingGoogleProvider(
    baseUrl: string, apiKey: string,
  ): Promise<{ success: boolean; error?: string }> {
    // Google Gemini 使用 GET /models + x-goog-api-key header
    const url = `${baseUrl}/models`;
    try {
      const resp = await fetch(url, {
        method: 'GET',
        headers: {
          'x-goog-api-key': apiKey,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(10000),
      });
      if (resp.ok) return { success: true };
      const body = await resp.text().catch(() => '');
      if (resp.status === 401 || resp.status === 403) {
        return { success: false, error: `认证失败 (${resp.status}): ${body.slice(0, 200)}` };
      }
      return { success: false, error: `HTTP ${resp.status}: ${body.slice(0, 200)}` };
    } catch (err: any) {
      if (err.name === 'TimeoutError' || err.message?.includes('timeout')) {
        return { success: false, error: '连接超时 (10s)' };
      }
      return { success: false, error: `网络错误: ${err.message}` };
    }
  }

  /** 验证 Anthropic 协议的 Key（POST /messages） */
  private async pingAnthropicProvider(
    baseUrl: string, apiKey: string, modelName?: string | null,
  ): Promise<{ success: boolean; error?: string }> {
    const url = `${baseUrl}/messages`;
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: modelName || 'claude-sonnet-4-20250514',
          max_tokens: 1,
          messages: [{ role: 'user', content: 'hi' }],
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (resp.ok) return { success: true };
      const body = await resp.text().catch(() => '');
      if (resp.status === 401 || resp.status === 403) {
        return { success: false, error: `认证失败 (${resp.status}): ${body.slice(0, 200)}` };
      }
      return { success: false, error: `HTTP ${resp.status}: ${body.slice(0, 200)}` };
    } catch (err: any) {
      if (err.name === 'TimeoutError' || err.message?.includes('timeout')) {
        return { success: false, error: '连接超时 (15s)' };
      }
      return { success: false, error: `网络错误: ${err.message}` };
    }
  }

  /** 获取 provider 默认 Base URL */
  /** 获取 provider 默认 Base URL */
  private getDefaultBaseUrl(providerName: string): string {
    const defaults: Record<string, string> = {
      // 原生模型供应商
      openai: 'https://api.openai.com/v1',
      anthropic: 'https://api.anthropic.com/v1',
      google: 'https://generativelanguage.googleapis.com/v1beta',
      deepseek: 'https://api.deepseek.com/v1',
      mimo: 'https://api.xiaomimimo.com/v1',
      mistral: 'https://api.mistral.ai/v1',
      xai: 'https://api.x.ai/v1',
      minimax: 'https://api.minimax.chat/v1',
      qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      glm: 'https://open.bigmodel.cn/api/paas/v4',
      // 兼容接口（留空，用户自行填写）
      'openai-compatible': '',
      'anthropic-compatible': '',
      // 保留旧名
      volcengine: 'https://ark.cn-beijing.volces.com/api/v3',
    };
    return defaults[providerName.toLowerCase()] || '';
  }
}


--- cdzl-backend/src/permissions/dto/upsert-permission.dto.ts ---
import { IsUUID, IsEnum, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { PermissionLevel } from '../entities/service-permission.entity';

export class UpsertPermissionDto {
  @ApiProperty({ description: '用户 ID' })
  @IsUUID()
  userId: string;

  @ApiProperty({ description: '服务 ID' })
  @IsUUID()
  serviceId: string;

  @ApiProperty({ description: '权限级别', enum: PermissionLevel })
  @IsEnum(PermissionLevel)
  level: PermissionLevel;
}

export class BatchUpsertPermissionDto {
  @ApiProperty({ description: '用户 ID' })
  @IsUUID()
  userId: string;

  @ApiProperty({ description: '权限列表' })
  permissions: {
    serviceId: string;
    level: PermissionLevel;
  }[];
}


--- cdzl-backend/src/permissions/entities/service-permission.entity.ts ---
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';
import { User } from '../../users/entities/user.entity';
import { Service } from '../../services/services.entity';

export enum PermissionLevel {
  READ = 'read',
  WRITE = 'write',
  ADMIN = 'admin',
}

@Entity('service_permissions')
@Index(['userId', 'serviceId'], { unique: true })
export class ServicePermission {
  @ApiProperty({ description: '权限 ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: '用户 ID' })
  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @ApiProperty({ description: '服务 ID' })
  @Column({ type: 'uuid' })
  serviceId: string;

  @ManyToOne(() => Service, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'serviceId' })
  service: Service;

  @ApiProperty({ description: '权限级别', enum: PermissionLevel })
  @Column({
    type: 'varchar',
    length: 20,
    default: PermissionLevel.READ,
  })
  level: PermissionLevel;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}


--- cdzl-backend/src/permissions/permissions.controller.ts ---
import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { PermissionsService } from './permissions.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { UpsertPermissionDto, BatchUpsertPermissionDto } from './dto/upsert-permission.dto';

@ApiTags('权限管理')
@Controller('permissions')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class PermissionsController {
  constructor(private readonly permissionsService: PermissionsService) {}

  @Get()
  @ApiOperation({ summary: '获取所有权限记录' })
  @ApiQuery({ name: 'userId', required: false, description: '按用户 ID 筛选' })
  @ApiQuery({ name: 'serviceId', required: false, description: '按服务 ID 筛选' })
  async findAll(
    @Query('userId') userId?: string,
    @Query('serviceId') serviceId?: string,
  ) {
    if (userId) {
      return this.permissionsService.findByUser(userId);
    }
    if (serviceId) {
      return this.permissionsService.findByService(serviceId);
    }
    return this.permissionsService.findAll();
  }

  @Get('check/:userId/:serviceId')
  @ApiOperation({ summary: '检查用户对服务的权限级别' })
  async check(
    @Param('userId') userId: string,
    @Param('serviceId') serviceId: string,
  ) {
    const level = await this.permissionsService.getUserPermissionForService(userId, serviceId);
    return { userId, serviceId, level };
  }

  @Post()
  @ApiOperation({ summary: '创建或更新单条权限' })
  async upsert(@Body() dto: UpsertPermissionDto) {
    return this.permissionsService.upsert(dto.userId, dto.serviceId, dto.level);
  }

  @Post('batch')
  @ApiOperation({ summary: '批量更新用户权限' })
  async batchUpsert(@Body() dto: BatchUpsertPermissionDto) {
    return this.permissionsService.batchUpsert(dto.userId, dto.permissions);
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除权限记录' })
  async remove(@Param('id') id: string) {
    await this.permissionsService.remove(id);
    return { message: '权限已删除' };
  }

  @Delete('revoke/:userId/:serviceId')
  @ApiOperation({ summary: '撤销用户对指定服务的权限' })
  async revoke(
    @Param('userId') userId: string,
    @Param('serviceId') serviceId: string,
  ) {
    await this.permissionsService.removeByUserAndService(userId, serviceId);
    return { message: '权限已撤销' };
  }
}


--- cdzl-backend/src/permissions/permissions.module.ts ---
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PermissionsController } from './permissions.controller';
import { PermissionsService } from './permissions.service';
import { ServicePermission } from './entities/service-permission.entity';

@Module({
  imports: [TypeOrmModule.forFeature([ServicePermission])],
  controllers: [PermissionsController],
  providers: [PermissionsService],
  exports: [PermissionsService],
})
export class PermissionsModule {}


--- cdzl-backend/src/permissions/permissions.service.ts ---
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ServicePermission, PermissionLevel } from './entities/service-permission.entity';

@Injectable()
export class PermissionsService {
  constructor(
    @InjectRepository(ServicePermission)
    private readonly permRepo: Repository<ServicePermission>,
  ) {}

  async findAll(): Promise<ServicePermission[]> {
    return this.permRepo.find({
      relations: ['user', 'service'],
      order: { createdAt: 'DESC' },
    });
  }

  async findByUser(userId: string): Promise<ServicePermission[]> {
    return this.permRepo.find({
      where: { userId },
      relations: ['service'],
      order: { createdAt: 'DESC' },
    });
  }

  async findByService(serviceId: string): Promise<ServicePermission[]> {
    return this.permRepo.find({
      where: { serviceId },
      relations: ['user'],
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(userId: string, serviceId: string): Promise<ServicePermission | null> {
    return this.permRepo.findOne({
      where: { userId, serviceId },
      relations: ['user', 'service'],
    });
  }

  async getUserPermissionForService(userId: string, serviceId: string): Promise<PermissionLevel | null> {
    const perm = await this.permRepo.findOne({ where: { userId, serviceId } });
    return perm?.level ?? null;
  }

  async upsert(userId: string, serviceId: string, level: PermissionLevel): Promise<ServicePermission> {
    const existing = await this.permRepo.findOne({ where: { userId, serviceId } });
    if (existing) {
      existing.level = level;
      return this.permRepo.save(existing);
    }
    return this.permRepo.save(this.permRepo.create({ userId, serviceId, level }));
  }

  async remove(id: string): Promise<void> {
    const result = await this.permRepo.delete(id);
    if (result.affected === 0) throw new NotFoundException('权限记录不存在');
  }

  async removeByUserAndService(userId: string, serviceId: string): Promise<void> {
    await this.permRepo.delete({ userId, serviceId });
  }

  async batchUpsert(
    userId: string,
    permissions: { serviceId: string; level: PermissionLevel }[],
  ): Promise<ServicePermission[]> {
    // Delete existing permissions for this user that are not in the new list
    const newServiceIds = permissions.map(p => p.serviceId);
    if (newServiceIds.length > 0) {
      await this.permRepo
        .createQueryBuilder()
        .delete()
        .where('userId = :userId', { userId })
        .andWhere('serviceId NOT IN (:...ids)', { ids: newServiceIds })
        .execute();
    } else {
      await this.permRepo.delete({ userId });
    }

    const results: ServicePermission[] = [];
    for (const p of permissions) {
      results.push(await this.upsert(userId, p.serviceId, p.level));
    }
    return results;
  }
}


--- cdzl-backend/src/products/dto/create-product.dto.ts ---
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsNumber,
  IsEnum,
  MinLength,
  MaxLength,
  Min,
} from 'class-validator';
import { ProductStatus } from '../entities/product.entity';

export class CreateProductDto {
  @ApiProperty({ description: '产品名称' })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional({ description: '产品描述' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ description: '产品编号' })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  sku: string;

  @ApiPropertyOptional({ description: '产品状态', enum: ProductStatus })
  @IsOptional()
  @IsEnum(ProductStatus)
  status?: ProductStatus;

  @ApiPropertyOptional({ description: '产品价格' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  price?: number;

  @ApiPropertyOptional({ description: '产品图片 URL' })
  @IsOptional()
  @IsString()
  imageUrl?: string;

  @ApiPropertyOptional({ description: '分类 ID' })
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional({ description: '排序权重' })
  @IsOptional()
  @IsNumber()
  sortOrder?: number;
}

--- cdzl-backend/src/products/dto/query-product.dto.ts ---
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsEnum } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { ProductStatus } from '../entities/product.entity';

export class QueryProductDto extends PaginationDto {
  @ApiPropertyOptional({ description: '搜索关键词' })
  @IsOptional()
  @IsString()
  keyword?: string;

  @ApiPropertyOptional({ description: '分类 ID' })
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional({ description: '产品状态', enum: ProductStatus })
  @IsOptional()
  @IsEnum(ProductStatus)
  status?: ProductStatus;
}

--- cdzl-backend/src/products/dto/update-product.dto.ts ---
import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsOptional, IsString, IsEnum } from 'class-validator';
import { CreateProductDto } from './create-product.dto';
import { ProductStatus } from '../entities/product.entity';

export class UpdateProductDto extends PartialType(CreateProductDto) {
  @ApiPropertyOptional({ description: '产品状态', enum: ProductStatus })
  @IsOptional()
  @IsEnum(ProductStatus)
  status?: ProductStatus;
}

--- cdzl-backend/src/products/entities/product.entity.ts ---
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Category } from '../../categories/entities/category.entity';

export enum ProductStatus {
  DRAFT = 'draft',
  PUBLISHED = 'published',
  ARCHIVED = 'archived',
}

@Entity('products')
export class Product {
  @ApiProperty({ description: '产品 ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: '产品名称' })
  @Index()
  @Column({ type: 'varchar', length: 200 })
  name: string;

  @ApiPropertyOptional({ description: '产品描述' })
  @Column({ type: 'text', nullable: true })
  description: string;

  @ApiProperty({ description: '产品编号' })
  @Column({ type: 'varchar', length: 100, unique: true })
  sku: string;

  @ApiProperty({ description: '产品状态', enum: ProductStatus })
  @Column({
    type: 'varchar',
    length: 20,
    default: ProductStatus.DRAFT,
  })
  status: ProductStatus;

  @ApiPropertyOptional({ description: '产品价格' })
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true })
  price: number;

  @ApiPropertyOptional({ description: '产品图片 URL' })
  @Column({ type: 'varchar', length: 500, nullable: true })
  imageUrl: string;

  @ApiPropertyOptional({ description: '排序权重' })
  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  @ApiProperty({ description: '所属分类 ID' })
  @Column({ type: 'uuid', nullable: true })
  categoryId: string;

  @ApiPropertyOptional({ description: '所属分类' })
  @ManyToOne(() => Category, (category) => category.products, {
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'categoryId' })
  category: Category;

  @ApiProperty({ description: '创建人 ID' })
  @Column({ type: 'uuid' })
  createdBy: string;

  @ApiProperty({ description: '创建时间' })
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty({ description: '更新时间' })
  @UpdateDateColumn()
  updatedAt: Date;
}

--- cdzl-backend/src/products/products.controller.ts ---
import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ProductsService } from './products.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { QueryProductDto } from './dto/query-product.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';

@ApiTags('产品')
@Controller('products')
export class ProductsController {
  constructor(private productsService: ProductsService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '创建产品' })
  async create(@Body() dto: CreateProductDto, @CurrentUser('id') userId: string) {
    return this.productsService.create(dto, userId);
  }

  @Get()
  @Public()
  @ApiOperation({ summary: '查询产品列表' })
  async findAll(@Query() query: QueryProductDto) {
    return this.productsService.findAll(query);
  }

  @Get(':id')
  @Public()
  @ApiOperation({ summary: '获取产品详情' })
  async findOne(@Param('id') id: string) {
    return this.productsService.findById(id);
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '更新产品' })
  async update(@Param('id') id: string, @Body() dto: UpdateProductDto) {
    return this.productsService.update(id, dto);
  }

  @Patch(':id/status')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '更新产品状态' })
  async updateStatus(
    @Param('id') id: string,
    @Body('status') status: string,
  ) {
    return this.productsService.updateStatus(id, status);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '删除产品' })
  async remove(@Param('id') id: string) {
    await this.productsService.remove(id);
  }
}

--- cdzl-backend/src/products/products.module.ts ---
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { Product } from './entities/product.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Product])],
  controllers: [ProductsController],
  providers: [ProductsService],
  exports: [ProductsService],
})
export class ProductsModule {}

--- cdzl-backend/src/products/products.service.ts ---
import {
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Like } from 'typeorm';
import { Product } from './entities/product.entity';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { QueryProductDto } from './dto/query-product.dto';
import { paginate } from '../common/dto/pagination.dto';

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  constructor(
    @InjectRepository(Product)
    private productsRepository: Repository<Product>,
  ) {}

  async create(dto: CreateProductDto, userId: string): Promise<Product> {
    const product = this.productsRepository.create({
      ...dto,
      createdBy: userId,
    });
    return this.productsRepository.save(product);
  }

  async findAll(query: QueryProductDto) {
    const { page = 1, limit = 20, keyword, categoryId, status } = query;
    const where: any = {};

    if (keyword) {
      where.name = Like(`%${keyword}%`);
    }
    if (categoryId) {
      where.categoryId = categoryId;
    }
    if (status) {
      where.status = status;
    }

    const [items, total] = await this.productsRepository.findAndCount({
      where,
      relations: ['category'],
      order: { sortOrder: 'ASC', createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return paginate(items, total, page, limit);
  }

  async findById(id: string): Promise<Product> {
    const product = await this.productsRepository.findOne({
      where: { id },
      relations: ['category'],
    });
    if (!product) {
      throw new NotFoundException('产品不存在');
    }
    return product;
  }

  async update(id: string, dto: UpdateProductDto): Promise<Product> {
    const product = await this.findById(id);
    Object.assign(product, dto);
    return this.productsRepository.save(product);
  }

  async updateStatus(id: string, status: string): Promise<Product> {
    const product = await this.findById(id);
    product.status = status as any;
    return this.productsRepository.save(product);
  }

  async remove(id: string): Promise<void> {
    const product = await this.findById(id);
    await this.productsRepository.remove(product);
  }
}

--- cdzl-backend/src/seed.ts ---
/**
 * 超导智联 - 种子数据脚本
 * 运行: npx ts-node src/seed.ts
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ProductsService } from './products/products.service';
import { CategoriesService } from './categories/categories.service';
import { UsersService } from './users/users.service';
import { hashPassword } from './auth/password-utils';

async function seed() {
  const app = await NestFactory.createApplicationContext(AppModule);

  const usersService = app.get(UsersService);
  const categoriesService = app.get(CategoriesService);
  const productsService = app.get(ProductsService);

  // Create admin user if not exists (使用 pbkdf2，与主后端统一)
  let admin = await usersService.findByUsername('admin');
  if (!admin) {
    const hashedPassword = hashPassword('admin123');
    admin = await usersService.create({
      username: 'admin',
      email: 'admin@superlink.dev',
      password: hashedPassword,
      nickname: '管理员',
      role: 'admin' as any,
    });
    console.log('✅ Admin user created (role=admin, pw=pbkdf2)');
  } else if (admin.role !== 'admin') {
    await usersService.update(admin.id, { role: 'admin' as any });
    console.log('✅ Admin user role updated to admin');
  } else {
    console.log('ℹ️  Admin user already exists');
  }

  // Create categories
  const catData = [
    { name: '计算设备', description: '服务器、工作站等计算设备', sortOrder: 1 },
    { name: '网络设备', description: '路由器、交换机、防火墙', sortOrder: 2 },
    { name: '存储设备', description: 'NAS、SAN、硬盘阵列', sortOrder: 3 },
    { name: '监控设备', description: '摄像头、传感器、IoT 设备', sortOrder: 4 },
    { name: '配件耗材', description: '线缆、电源、支架等', sortOrder: 5 },
  ];

  const categories: any[] = [];
  for (const cat of catData) {
    const existing = await categoriesService.findAll();
    const found = existing.find((c: any) => c.name === cat.name);
    if (found) {
      categories.push(found);
      console.log(`ℹ️  Category "${cat.name}" already exists`);
    } else {
      const created = await categoriesService.create(cat);
      categories.push(created);
      console.log(`✅ Category "${cat.name}" created`);
    }
  }

  // Create products
  const productData = [
    { name: '超导智联计算主机 H100', sku: 'SL-CMP-H100', price: 159999.00, categoryId: categories[0]?.id, status: 'published', description: '高性能 AI 训练服务器，搭载 NVIDIA H100 GPU' },
    { name: '超导智联计算主机 A100', sku: 'SL-CMP-A100', price: 89999.00, categoryId: categories[0]?.id, status: 'published', description: '通用 AI 推理服务器，搭载 NVIDIA A100 GPU' },
    { name: '超导智联边缘节点 E200', sku: 'SL-CMP-E200', price: 29999.00, categoryId: categories[0]?.id, status: 'published', description: '边缘计算节点，适用于工厂/园区部署' },
    { name: '超导智联核心交换机 S5000', sku: 'SL-NET-S5000', price: 45999.00, categoryId: categories[1]?.id, status: 'published', description: '48口万兆核心交换机，支持 SDN' },
    { name: '超导智联接入交换机 S1000', sku: 'SL-NET-S1000', price: 5999.00, categoryId: categories[1]?.id, status: 'published', description: '24口千兆接入交换机' },
    { name: '超导智联防火墙 FW-2000', sku: 'SL-NET-FW2000', price: 19999.00, categoryId: categories[1]?.id, status: 'published', description: '下一代防火墙，支持 IPS/IDS' },
    { name: '超导智联全闪存储 SF-100', sku: 'SL-STR-SF100', price: 129999.00, categoryId: categories[2]?.id, status: 'published', description: '100TB 全闪存存储阵列' },
    { name: '超导智联混合存储 SH-500', sku: 'SL-STR-SH500', price: 59999.00, categoryId: categories[2]?.id, status: 'published', description: '500TB 混合存储（SSD + HDD）' },
    { name: '超导智联智能摄像头 IC-4K', sku: 'SL-MON-IC4K', price: 2999.00, categoryId: categories[3]?.id, status: 'published', description: '4K 智能摄像头，支持 AI 识别' },
    { name: '超导智联环境传感器 ES-200', sku: 'SL-MON-ES200', price: 599.00, categoryId: categories[3]?.id, status: 'published', description: '温湿度/烟雾/振动多功能传感器' },
    { name: '超导智联理线架 CM-100', sku: 'SL-ACC-CM100', price: 199.00, categoryId: categories[4]?.id, status: 'published', description: '机柜理线架，1U 标准' },
    { name: '超导智联电源模块 PSU-2000', sku: 'SL-ACC-PSU2000', price: 2999.00, categoryId: categories[4]?.id, status: 'published', description: '2000W 冗余电源模块' },
  ];

  for (const prod of productData) {
    try {
      await productsService.create({ ...prod, status: 'published' as any }, admin.id);
      console.log(`✅ Product "${prod.name}" created`);
    } catch (err: any) {
      if (err.code === '23505' || err.message?.includes('duplicate')) {
        console.log(`ℹ️  Product "${prod.name}" already exists`);
      } else {
        console.log(`❌ Failed to create "${prod.name}": ${err.message}`);
      }
    }
  }

  // Create default services
  const { ServicesService } = await import('./services/services.service');
  const servicesService = app.get(ServicesService);
  const serviceData = [
    { name: 'superlink-main', displayName: '超导智联主站', url: 'https://www.cdzl.cloud', status: 'active' },
    { name: 'superlink-admin', displayName: '管理后台', url: 'https://www.cdzl.cloud/admin', status: 'active' },
  ];
  for (const svc of serviceData) {
    await servicesService.upsert(svc as any);
    console.log(`✅ Service "${svc.displayName}" upserted`);
  }

  // Create default roles (roles 表是 admin-backend 的 entity，用原生 SQL)
  const ds = app.get(require('typeorm').DataSource);
  const defaultRoles = [
    { name: 'admin', displayName: '管理员', description: '系统管理员', permissions: JSON.stringify(['*']), sortOrder: 1 },
    { name: 'user', displayName: '普通用户', description: '基础权限', permissions: JSON.stringify(['read:own', 'write:own']), sortOrder: 2 },
    { name: 'moderator', displayName: '审核员', description: '内容审核', permissions: JSON.stringify(['read:all', 'write:own', 'moderate']), sortOrder: 3 },
  ];
  for (const role of defaultRoles) {
    const exists = await ds.query(`SELECT 1 FROM roles WHERE name = $1`, [role.name]);
    if (exists.length === 0) {
      await ds.query(
        `INSERT INTO roles (name, "displayName", description, permissions, "sortOrder") VALUES ($1, $2, $3, $4, $5)`,
        [role.name, role.displayName, role.description, role.permissions, role.sortOrder],
      );
      console.log(`✅ Role "${role.displayName}" created`);
    } else {
      console.log(`ℹ️  Role "${role.displayName}" already exists`);
    }
  }

  console.log('\n🎉 Seed complete!');
  await app.close();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});

--- cdzl-backend/src/services/services.controller.ts ---
import { Controller, Get, Post, Patch, Delete, Param, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ServicesService } from './services.service';
import { Service } from './services.entity';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Public } from '../common/decorators/public.decorator';

@ApiTags('微服务管理')
@Controller('services')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ServicesController {
  constructor(private readonly servicesService: ServicesService) {}

  @Get()
  @Public()
  @ApiOperation({ summary: '获取所有微服务列表' })
  async findAll(): Promise<Service[]> {
    return this.servicesService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: '获取单个微服务详情' })
  async findOne(@Param('id') id: string): Promise<Service> {
    return this.servicesService.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: '注册微服务' })
  async register(@Body() dto: { name: string; displayName?: string; url: string; status?: string; healthCheckUrl?: string }): Promise<Service> {
    return this.servicesService.upsert(dto);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: '更新微服务状态' })
  async updateStatus(@Param('id') id: string, @Body('status') status: string): Promise<Service> {
    return this.servicesService.updateStatus(id, status);
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除微服务' })
  async remove(@Param('id') id: string): Promise<{ message: string }> {
    await this.servicesService.remove(id);
    return { message: '服务已删除' };
  }
}


--- cdzl-backend/src/services/services.entity.ts ---
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('services')
export class Service {
  @ApiProperty({ description: '服务 ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: '服务标识名' })
  @Column({ type: 'varchar', length: 100, unique: true })
  name: string;

  @ApiProperty({ description: '显示名称' })
  @Column({ type: 'varchar', length: 200, nullable: true })
  displayName: string;

  @ApiProperty({ description: '服务 URL' })
  @Column({ type: 'varchar', length: 500 })
  url: string;

  @ApiProperty({ description: '状态', enum: ['active', 'inactive', 'pending', 'error'] })
  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: string;

  @ApiProperty({ description: '健康检查 URL' })
  @Column({ type: 'varchar', length: 500, nullable: true })
  healthCheckUrl: string;

  @Column({ type: 'timestamp', nullable: true })
  lastHealthCheck: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}


--- cdzl-backend/src/services/services.module.ts ---
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Service } from './services.entity';
import { ServicesService } from './services.service';
import { ServicesController } from './services.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Service])],
  controllers: [ServicesController],
  providers: [ServicesService],
  exports: [ServicesService],
})
export class ServicesModule {}


--- cdzl-backend/src/services/services.service.ts ---
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Service } from './services.entity';

@Injectable()
export class ServicesService {
  constructor(
    @InjectRepository(Service)
    private readonly serviceRepo: Repository<Service>,
  ) {}

  async findAll(): Promise<Service[]> {
    return this.serviceRepo.find({ order: { createdAt: 'ASC' } });
  }

  async findOne(id: string): Promise<Service> {
    const service = await this.serviceRepo.findOne({ where: { id } });
    if (!service) throw new NotFoundException('服务不存在');
    return service;
  }

  async findByName(name: string): Promise<Service | null> {
    return this.serviceRepo.findOne({ where: { name } });
  }

  async upsert(dto: { name: string; displayName?: string; url: string; status?: string; healthCheckUrl?: string }): Promise<Service> {
    const existing = await this.serviceRepo.findOne({ where: { name: dto.name } });
    if (existing) {
      Object.assign(existing, dto);
      return this.serviceRepo.save(existing);
    }
    return this.serviceRepo.save(this.serviceRepo.create(dto));
  }

  async updateStatus(id: string, status: string): Promise<Service> {
    const service = await this.findOne(id);
    service.status = status;
    return this.serviceRepo.save(service);
  }

  async remove(id: string): Promise<void> {
    const result = await this.serviceRepo.delete(id);
    if (result.affected === 0) throw new NotFoundException('服务不存在');
  }
}


--- cdzl-backend/src/users/entities/user.entity.ts ---
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

export enum UserRole {
  ADMIN = 'admin',           // 管理员 — 全部权限
  MAINTAINER = 'maintainer', // 维护者 — 指定星辰管理
  SENIOR = 'senior',          // 高级用户 — 全部星辰访问
  USER = 'user',              // 普通用户 — 指定星辰读写
  GUEST = 'guest',            // 访客 — 指定星辰只读
}

@Entity('users')
export class User {
  @ApiProperty({ description: '用户 ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: '用户名' })
  @Column({ type: 'varchar', length: 50, unique: true })
  username: string;

  @ApiProperty({ description: '邮箱' })
  @Column({ type: 'varchar', length: 255, unique: true })
  email: string;

  @Column({ type: 'varchar', length: 255, select: false })
  password: string;

  @ApiProperty({ description: '昵称' })
  @Column({ type: 'varchar', length: 100, nullable: true })
  nickname: string;

  @ApiProperty({ description: '头像 URL' })
  @Column({ type: 'varchar', length: 500, nullable: true })
  avatar: string;

  @ApiProperty({ description: '角色', enum: UserRole })
  @Column({
    type: 'varchar',
    length: 20,
    default: UserRole.USER,
  })
  role: UserRole;

  @ApiProperty({ description: '是否激活' })
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @ApiProperty({ description: '刷新令牌' })
  @Column({ type: 'varchar', length: 500, nullable: true, select: false })
  refreshToken: string;

  @ApiProperty({ description: '最后登录时间' })
  @Column({ type: 'timestamp', nullable: true })
  lastLoginAt: Date;

  @ApiProperty({ description: '创建时间' })
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty({ description: '更新时间' })
  @UpdateDateColumn()
  updatedAt: Date;
}

--- cdzl-backend/src/users/users.controller.ts ---
import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserRole } from './entities/user.entity';
import { PaginationDto, paginate, PaginatedResult } from '../common/dto/pagination.dto';

class UpdateUserDto {
  nickname?: string;
  avatar?: string;
  role?: UserRole;
  isActive?: boolean;
}

@ApiTags('用户管理')
@Controller('users')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class UsersController {
  constructor(private usersService: UsersService) {}

  private requireAdmin(user: any) {
    if (!user || user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('仅管理员可执行此操作');
    }
  }

  @Get()
  @ApiOperation({ summary: '获取用户列表（管理员）' })
  @ApiQuery({ name: 'keyword', required: false, description: '搜索关键词（用户名/邮箱/昵称）' })
  @ApiQuery({ name: 'role', required: false, enum: UserRole })
  @ApiQuery({ name: 'isActive', required: false, type: Boolean })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async findAll(
    @Query() pagination: PaginationDto,
    @Query('keyword') keyword?: string,
    @Query('role') role?: UserRole,
    @Query('isActive') isActive?: string,
    @CurrentUser() currentUser?: any,
  ): Promise<PaginatedResult<any>> {
    this.requireAdmin(currentUser);

    const { page = 1, limit = 20 } = pagination;
    const isActiveBool = isActive === 'true' ? true : isActive === 'false' ? false : undefined;

    const result = await this.usersService.findUsers({
      keyword,
      role,
      isActive: isActiveBool,
      page,
      limit,
    });

    return paginate(result.items, result.total, page, limit);
  }

  @Get(':id')
  @ApiOperation({ summary: '获取用户信息' })
  async getUser(
    @Param('id') id: string,
    @CurrentUser() currentUser?: any,
  ) {
    // Admin can see anyone; users can see themselves
    if (currentUser?.role !== UserRole.ADMIN && currentUser?.id !== id) {
      throw new ForbiddenException('无权查看其他用户信息');
    }

    const user = await this.usersService.findById(id);
    if (!user) {
      throw new ForbiddenException('用户不存在');
    }

    const { password, refreshToken, ...safeUser } = user as any;
    return safeUser;
  }

  @Put(':id')
  @ApiOperation({ summary: '更新用户信息（管理员）' })
  async updateUser(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() currentUser?: any,
  ) {
    this.requireAdmin(currentUser);

    const user = await this.usersService.update(id, dto);
    const { password, refreshToken, ...safeUser } = user as any;
    return safeUser;
  }

  @Patch(':id/role')
  @ApiOperation({ summary: '更新用户角色（管理员）' })
  async updateRole(
    @Param('id') id: string,
    @Body('role') role: UserRole,
    @CurrentUser() currentUser?: any,
  ) {
    this.requireAdmin(currentUser);
    return this.usersService.update(id, { role } as any);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: '启用/禁用用户（管理员）' })
  async toggleStatus(
    @Param('id') id: string,
    @Body('isActive') isActive: boolean,
    @CurrentUser() currentUser?: any,
  ) {
    this.requireAdmin(currentUser);
    return this.usersService.update(id, { isActive } as any);
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除用户（管理员）' })
  async deleteUser(
    @Param('id') id: string,
    @CurrentUser() currentUser?: any,
  ) {
    this.requireAdmin(currentUser);

    if (currentUser.id === id) {
      throw new ForbiddenException('不能删除自己');
    }

    await this.usersService.remove(id);
    return { message: '用户已删除' };
  }
}


--- cdzl-backend/src/users/users.module.ts ---
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { User } from './entities/user.entity';

@Module({
  imports: [TypeOrmModule.forFeature([User])],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}

--- cdzl-backend/src/users/users.service.ts ---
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

============================================================
=== cdzl-admin-backend/src ===
============================================================

--- cdzl-admin-backend/src/app.module.ts ---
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


--- cdzl-admin-backend/src/audit/audit.controller.ts ---
/**
 * 操作审计控制器
 *
 * 接口列表（需要 JWT 认证）：
 *   GET /admin/audit — 操作日志列表（分页）
 */
import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { AuditService } from './audit.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { QueryAuditDto } from './dto/audit.dto';

@ApiTags('操作审计')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('admin/audit')
export class AuditController {
  constructor(private svc: AuditService) {}

  /** 操作日志列表：支持按用户、操作类型、资源类型筛选 */
  @Get()
  @ApiOperation({ summary: '操作日志列表（分页）' })
  @ApiResponse({ status: 200, description: '返回操作日志列表及分页信息' })
  findAll(@Query() query: QueryAuditDto) { return this.svc.findAll(query); }
}


--- cdzl-admin-backend/src/audit/audit.module.ts ---
/**
 * 操作审计模块
 *
 * 功能：操作日志记录和查询
 */
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog } from './entities/audit-log.entity';
import { AuditService } from './audit.service';
import { AuditController } from './audit.controller';
import { AuditGateway } from './gateways/audit.gateway';

@Module({
  imports: [TypeOrmModule.forFeature([AuditLog])],
  controllers: [AuditController],
  providers: [AuditService, AuditGateway],
  exports: [AuditService, AuditGateway],
})
export class AuditModule {}


--- cdzl-admin-backend/src/audit/audit.service.ts ---
/**
 * 操作审计服务
 *
 * 功能：操作日志记录、分页查询
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from './entities/audit-log.entity';
import { AuditGateway } from './gateways/audit.gateway';

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog) private repo: Repository<AuditLog>,
    private auditGateway: AuditGateway,
  ) {}

  /** 记录操作日志 */
  async log(data: Partial<AuditLog>) {
    const log = await this.repo.save(this.repo.create(data));
    // 广播新日志给所有连接的客户端
    this.auditGateway.broadcastNewLog(log);
    return log;
  }

  /** 分页查询操作日志（支持按用户、操作类型、资源类型筛选） */
  async findAll(query: { page?: number; limit?: number; userId?: string; action?: string; resource?: string }) {
    const { page = 1, limit = 50, userId, action, resource } = query;
    const qb = this.repo.createQueryBuilder('log').leftJoinAndSelect('log.user', 'user');
    if (userId) qb.andWhere('log.userId = :userId', { userId });
    if (action) qb.andWhere('log.action = :action', { action });
    if (resource) qb.andWhere('log.resource = :resource', { resource });
    qb.orderBy('log.createdAt', 'DESC').skip((page - 1) * limit).take(limit);
    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, limit };
  }
}


--- cdzl-admin-backend/src/audit/dto/audit.dto.ts ---
/**
 * 操作审计 DTO
 *
 * QueryAuditDto — 查询操作日志参数
 */
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsNumber } from 'class-validator';

/** 查询操作日志 DTO */
export class QueryAuditDto {
  @ApiPropertyOptional({ description: '页码', default: 1 })
  @IsOptional()
  page?: number;

  @ApiPropertyOptional({ description: '每页条数', default: 50 })
  @IsOptional()
  limit?: number;

  @ApiPropertyOptional({ description: '按用户 UUID 筛选' })
  @IsOptional()
  @IsString()
  userId?: string;

  @ApiPropertyOptional({ description: '按操作类型筛选', example: 'create' })
  @IsOptional()
  @IsString()
  action?: string;

  @ApiPropertyOptional({ description: '按资源类型筛选', example: 'user' })
  @IsOptional()
  @IsString()
  resource?: string;
}


--- cdzl-admin-backend/src/audit/entities/audit-log.entity.ts ---
/**
 * 操作审计日志实体
 *
 * 对应表：audit_logs
 * 说明：记录所有管理操作，用于安全审计和问题追溯
 */
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Entity('audit_logs')
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 操作人 UUID（可为空，用户删除后保留日志） */
  @Column({ type: 'uuid', nullable: true })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'userId' })
  user: User;

  /** 操作类型（如 create、update、delete、login） */
  @Column({ type: 'varchar', length: 50 })
  action: string;

  /** 操作资源（如 user、role、service） */
  @Column({ type: 'varchar', length: 100 })
  resource: string;

  /** 操作资源 ID */
  @Column({ type: 'varchar', length: 100, nullable: true })
  resourceId: string;

  /** 操作详情（JSON 格式存储变更内容） */
  @Column({ type: 'json', nullable: true })
  details: any;

  /** 操作人 IP 地址 */
  @Column({ type: 'varchar', length: 45, nullable: true })
  ip: string;

  /** 操作人浏览器 UA */
  @Column({ type: 'varchar', length: 500, nullable: true })
  userAgent: string;

  @CreateDateColumn()
  createdAt: Date;
}


--- cdzl-admin-backend/src/audit/gateways/audit.gateway.ts ---
import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';

@WebSocketGateway({
  namespace: '/audit',
  cors: {
    origin: true,
    credentials: true,
  },
})
export class AuditGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(AuditGateway.name);

  handleConnection(client: Socket) {
    this.logger.log(`Client connected to audit: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected from audit: ${client.id}`);
  }

  /**
   * 广播新的审计日志给所有连接的客户端
   */
  broadcastNewLog(log: any) {
    this.server.emit('newLog', {
      ...log,
      timestamp: Date.now(),
    });
  }
}


--- cdzl-admin-backend/src/auth/auth.controller.ts ---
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


--- cdzl-admin-backend/src/auth/auth.module.ts ---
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


--- cdzl-admin-backend/src/auth/auth.service.ts ---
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
    let user;
    try {
      user = await this.users.findByUsername(username);
    } catch (err) {
      this.logger.error(`登录查询用户失败: ${username}`, err.message);
      throw new UnauthorizedException('用户名或密码错误');
    }

    const valid = verifyPassword(password, user.password);
    if (!valid) {
      this.logger.warn(`登录失败: ${username} (密码不匹配)`);
      throw new UnauthorizedException('用户名或密码错误');
    }

    if (!user.isActive) {
      this.logger.warn(`登录失败: ${username} (账号已禁用)`);
      throw new UnauthorizedException('账号已被禁用');
    }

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


--- cdzl-admin-backend/src/auth/dto/login.dto.ts ---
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


--- cdzl-admin-backend/src/auth/guards/jwt-auth.guard.ts ---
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


--- cdzl-admin-backend/src/auth/password-utils.ts ---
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


--- cdzl-admin-backend/src/auth/strategies/jwt.strategy.ts ---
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


--- cdzl-admin-backend/src/main.ts ---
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


--- cdzl-admin-backend/src/model-api-keys/model-api-key.entity.ts ---
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('model_api_keys')
export class ModelApiKey {
  @ApiProperty({ description: 'ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: '模型供应商名称', examples: ['mimo', 'deepseek', 'openai', 'minimax', 'volcengine'] })
  @Column({ type: 'varchar', length: 50 })
  providerName: string;

  @ApiProperty({ description: 'API Key（加密存储）' })
  @Column({ type: 'text', select: false })
  apiKey: string;

  @ApiProperty({ description: 'API Base URL' })
  @Column({ type: 'varchar', length: 500, default: '' })
  baseUrl: string;

  @ApiProperty({ description: '模型名称（可选，区分同一 provider 不同模型）' })
  @Column({ type: 'varchar', length: 100, nullable: true })
  modelName: string;

  @ApiProperty({ description: '最后验证时间' })
  @Column({ type: 'timestamp', nullable: true })
  lastVerifiedAt: Date;

  @ApiProperty({ description: '验证状态', enum: ['pending', 'valid', 'invalid', 'error'] })
  @Column({ type: 'varchar', length: 20, default: 'pending' })
  verificationStatus: string;

  @ApiProperty({ description: '是否启用' })
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @ApiProperty({ description: '过期时间' })
  @Column({ type: 'timestamp', nullable: true })
  expiresAt: Date;

  @ApiProperty({ description: '备注' })
  @Column({ type: 'varchar', length: 500, default: '' })
  remark: string;

  @ApiProperty({ description: '优先级（同 provider 多 Key 时，数字越小优先级越高）' })
  @Column({ type: 'int', default: 0 })
  priority: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}


--- cdzl-admin-backend/src/model-api-keys/model-api-keys.controller.ts ---
import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { ModelApiKeysService } from './model-api-keys.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModelApiKey } from './model-api-key.entity';

@ApiTags('模型 API Key 管理')
@Controller('model-api-keys')
export class ModelApiKeysController {
  constructor(private readonly service: ModelApiKeysService) {}

  /**
   * 子服务查询可用 Key（无需 JWT 认证，按 providerName 过滤）
   * 任何服务都可以调用此接口获取可用的模型 Key
   */
  @Get('available')
  @ApiOperation({ summary: '【开放】查询可用模型 Key（供子服务调用）' })
  @ApiQuery({ name: 'providerName', required: false })
  async getAvailableKeys(@Query('providerName') providerName?: string) {
    return this.service.getAvailableKeys(providerName);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取所有模型 API Key（管理员）' })
  @ApiQuery({ name: 'providerName', required: false })
  @ApiQuery({ name: 'isActive', required: false })
  async findAll(
    @Query('providerName') providerName?: string,
    @Query('isActive') isActive?: string,
  ) {
    return this.service.findAll({
      providerName,
      isActive: isActive !== undefined ? isActive === 'true' : undefined,
    });
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取单个模型 API Key' })
  async findOne(@Param('id') id: string) {
    return this.service.findById(id);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '创建模型 API Key' })
  async create(@Body() dto: Partial<ModelApiKey>) {
    return this.service.create(dto);
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '更新模型 API Key' })
  async update(@Param('id') id: string, @Body() dto: Partial<ModelApiKey>) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '删除模型 API Key' })
  async delete(@Param('id') id: string) {
    return this.service.delete(id);
  }

  @Post(':id/toggle')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '启用/禁用模型 API Key' })
  async toggle(@Param('id') id: string, @Body('isActive') isActive: boolean) {
    return this.service.toggleActive(id, isActive);
  }

  @Post(':id/verify')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '验证单个 Key 连通性' })
  async verifyKey(@Param('id') id: string) {
    return this.service.verifyKey(id);
  }

  @Post('verify-all')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '批量验证所有活跃 Key 连通性' })
  async verifyAllKeys() {
    return this.service.verifyAllKeys();
  }
}


--- cdzl-admin-backend/src/model-api-keys/model-api-keys.module.ts ---
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ModelApiKey } from './model-api-key.entity';
import { ModelApiKeysService } from './model-api-keys.service';
import { ModelApiKeysController } from './model-api-keys.controller';

@Module({
  imports: [TypeOrmModule.forFeature([ModelApiKey])],
  controllers: [ModelApiKeysController],
  providers: [ModelApiKeysService],
  exports: [ModelApiKeysService],
})
export class ModelApiKeysModule {}


--- cdzl-admin-backend/src/model-api-keys/model-api-keys.service.ts ---
import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindOptionsWhere } from 'typeorm';
import { ModelApiKey } from './model-api-key.entity';

@Injectable()
export class ModelApiKeysService {
  private readonly logger = new Logger(ModelApiKeysService.name);

  constructor(
    @InjectRepository(ModelApiKey)
    private readonly repo: Repository<ModelApiKey>,
  ) {}

  /** 查询所有（管理员） */
  async findAll(filter?: { providerName?: string; isActive?: boolean }) {
    const where: FindOptionsWhere<ModelApiKey> = {};
    if (filter?.providerName) where.providerName = filter.providerName;
    if (filter?.isActive !== undefined) where.isActive = filter.isActive;
    return this.repo.find({ where, order: { priority: 'ASC', createdAt: 'DESC' } });
  }

  /** 按 ID 查询（包含 apiKey，因为 column 设置了 select: false） */
  async findById(id: string) {
    const key = await this.repo.findOne({
      where: { id },
      select: ['id', 'providerName', 'apiKey', 'baseUrl', 'modelName', 'isActive',
               'expiresAt', 'remark', 'priority', 'verificationStatus', 'lastVerifiedAt',
               'createdAt', 'updatedAt'],
    });
    if (!key) throw new NotFoundException(`模型 API Key ${id} 不存在`);
    return key;
  }

  /** 创建 */
  async create(dto: Partial<ModelApiKey>) {
    const entity = this.repo.create(dto);
    const saved = await this.repo.save(entity);
    this.logger.log(`创建模型 API Key: ${saved.providerName} (${saved.id})`);
    return saved;
  }

  /** 更新 */
  async update(id: string, dto: Partial<ModelApiKey>) {
    const key = await this.findById(id);
    Object.assign(key, dto);
    const saved = await this.repo.save(key);
    this.logger.log(`更新模型 API Key: ${saved.providerName} (${saved.id})`);
    return saved;
  }

  /** 删除 */
  async delete(id: string) {
    const key = await this.findById(id);
    await this.repo.remove(key);
    this.logger.log(`删除模型 API Key: ${key.providerName} (${id})`);
    return { message: '已删除' };
  }

  /** 启用/禁用 */
  async toggleActive(id: string, isActive: boolean) {
    const key = await this.findById(id);
    key.isActive = isActive;
    return this.repo.save(key);
  }

  /**
   * 获取所有活跃且未过期的 Key（供子服务查询用）
   * 子服务按 providerName 过滤即可获取可用 Key
   */
  async getAvailableKeys(providerName?: string) {
    const where: FindOptionsWhere<ModelApiKey> = { isActive: true };
    if (providerName) where.providerName = providerName;

    const keys = await this.repo.find({
      where,
      order: { priority: 'ASC' },
      select: ['id', 'providerName', 'apiKey', 'baseUrl', 'modelName', 'priority', 'expiresAt', 'lastVerifiedAt', 'verificationStatus'],
    });

    // 过滤已过期的 Key
    const now = new Date();
    return keys.filter(k => !k.expiresAt || k.expiresAt > now);
  }

  /**
   * 验证单个 Key 的连通性
   * 调用对应 provider 的真实 API 发一个最小请求
   */
  async verifyKey(id: string): Promise<{ success: boolean; latencyMs?: number; error?: string }> {
    const key = await this.findById(id);
    const startTime = Date.now();

    try {
      const result = await this.pingProvider(key);
      const latencyMs = Date.now() - startTime;

      key.lastVerifiedAt = new Date();
      key.verificationStatus = result.success ? 'valid' : 'invalid';
      await this.repo.save(key);

      this.logger.log(`验证 Key ${key.providerName} (${id}): ${result.success ? '有效' : '无效'} (${latencyMs}ms)`);
      return { success: result.success, latencyMs, error: result.error };
    } catch (err: any) {
      const latencyMs = Date.now() - startTime;
      key.lastVerifiedAt = new Date();
      key.verificationStatus = 'error';
      await this.repo.save(key);

      this.logger.warn(`验证 Key ${key.providerName} (${id}) 出错: ${err.message}`);
      return { success: false, latencyMs, error: err.message };
    }
  }

  /**
   * 批量验证所有活跃 Key
   */
  async verifyAllKeys(): Promise<{ total: number; valid: number; invalid: number; errors: number }> {
    const keys = await this.repo.find({ where: { isActive: true } });
    let valid = 0, invalid = 0, errors = 0;

    for (const key of keys) {
      try {
        const result = await this.verifyKey(key.id);
        if (result.success) valid++;
        else invalid++;
      } catch {
        errors++;
      }
    }

    this.logger.log(`批量验证完成: 总计=${keys.length}, 有效=${valid}, 无效=${invalid}, 错误=${errors}`);
    return { total: keys.length, valid, invalid, errors };
  }

  /**
   * 向 provider 发送最小请求验证 Key 是否有效
   * 根据协议类型选择验证策略：
   * - OpenAI 兼容：GET /models → POST /chat/completions
   * - Anthropic 兼容：POST /messages
   */
  private async pingProvider(key: ModelApiKey): Promise<{ success: boolean; error?: string }> {
    const baseUrl = key.baseUrl?.replace(/\/+$/, '') || this.getDefaultBaseUrl(key.providerName);
    const apiKey = key.apiKey;
    const provider = key.providerName?.toLowerCase() || '';

    // 判断协议类型
    const isAnthropicProtocol = provider === 'anthropic' || provider === 'anthropic-compatible';
    const isGoogleProtocol = provider === 'google';

    if (isAnthropicProtocol) {
      return this.pingAnthropicProvider(baseUrl, apiKey, key.modelName);
    }
    if (isGoogleProtocol) {
      return this.pingGoogleProvider(baseUrl, apiKey);
    }

    // OpenAI 兼容协议：GET /models → POST /chat/completions
    return this.pingOpenAICompatibleProvider(baseUrl, apiKey, key.modelName);
  }

  /** 验证 OpenAI 兼容协议的 Key */
  private async pingOpenAICompatibleProvider(
    baseUrl: string, apiKey: string, modelName?: string | null,
  ): Promise<{ success: boolean; error?: string }> {
    // 方法1：GET /models
    {
      const url = `${baseUrl}/models`;
      try {
        const resp = await fetch(url, {
          method: 'GET',
          headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(10000),
        });
        if (resp.ok) return { success: true };
        this.logger.warn(`GET ${url} 返回 ${resp.status}，尝试 POST /chat/completions`);
      } catch (err: any) {
        this.logger.warn(`GET ${url} 失败: ${err.message}，尝试 POST /chat/completions`);
      }
    }

    // 方法2：POST /chat/completions
    {
      const url = `${baseUrl}/chat/completions`;
      try {
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: modelName || 'gpt-3.5-turbo',
            messages: [{ role: 'user', content: 'hi' }],
            max_tokens: 1,
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (resp.ok) return { success: true };
        const body = await resp.text().catch(() => '');
        if (resp.status === 401 || resp.status === 403) {
          return { success: false, error: `认证失败 (${resp.status}): ${body.slice(0, 200)}` };
        }
        return { success: false, error: `HTTP ${resp.status}: ${body.slice(0, 200)}` };
      } catch (err: any) {
        if (err.name === 'TimeoutError' || err.message?.includes('timeout')) {
          return { success: false, error: '连接超时 (15s)' };
        }
        return { success: false, error: `网络错误: ${err.message}` };
      }
    }
  }

  /** 验证 Google Gemini Key（x-goog-api-key header，GET /models） */
  private async pingGoogleProvider(
    baseUrl: string, apiKey: string,
  ): Promise<{ success: boolean; error?: string }> {
    // Google Gemini 使用 GET /models + x-goog-api-key header
    const url = `${baseUrl}/models`;
    try {
      const resp = await fetch(url, {
        method: 'GET',
        headers: {
          'x-goog-api-key': apiKey,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(10000),
      });
      if (resp.ok) return { success: true };
      const body = await resp.text().catch(() => '');
      if (resp.status === 401 || resp.status === 403) {
        return { success: false, error: `认证失败 (${resp.status}): ${body.slice(0, 200)}` };
      }
      return { success: false, error: `HTTP ${resp.status}: ${body.slice(0, 200)}` };
    } catch (err: any) {
      if (err.name === 'TimeoutError' || err.message?.includes('timeout')) {
        return { success: false, error: '连接超时 (10s)' };
      }
      return { success: false, error: `网络错误: ${err.message}` };
    }
  }

  /** 验证 Anthropic 协议的 Key（POST /messages） */
  private async pingAnthropicProvider(
    baseUrl: string, apiKey: string, modelName?: string | null,
  ): Promise<{ success: boolean; error?: string }> {
    const url = `${baseUrl}/messages`;
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: modelName || 'claude-sonnet-4-20250514',
          max_tokens: 1,
          messages: [{ role: 'user', content: 'hi' }],
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (resp.ok) return { success: true };
      const body = await resp.text().catch(() => '');
      if (resp.status === 401 || resp.status === 403) {
        return { success: false, error: `认证失败 (${resp.status}): ${body.slice(0, 200)}` };
      }
      return { success: false, error: `HTTP ${resp.status}: ${body.slice(0, 200)}` };
    } catch (err: any) {
      if (err.name === 'TimeoutError' || err.message?.includes('timeout')) {
        return { success: false, error: '连接超时 (15s)' };
      }
      return { success: false, error: `网络错误: ${err.message}` };
    }
  }

  /** 获取 provider 默认 Base URL */
  /** 获取 provider 默认 Base URL */
  private getDefaultBaseUrl(providerName: string): string {
    const defaults: Record<string, string> = {
      // 原生模型供应商
      openai: 'https://api.openai.com/v1',
      anthropic: 'https://api.anthropic.com/v1',
      google: 'https://generativelanguage.googleapis.com/v1beta',
      deepseek: 'https://api.deepseek.com/v1',
      mimo: 'https://api.xiaomimimo.com/v1',
      mistral: 'https://api.mistral.ai/v1',
      xai: 'https://api.x.ai/v1',
      minimax: 'https://api.minimax.chat/v1',
      qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      glm: 'https://open.bigmodel.cn/api/paas/v4',
      // 兼容接口（留空，用户自行填写）
      'openai-compatible': '',
      'anthropic-compatible': '',
      // 保留旧名
      volcengine: 'https://ark.cn-beijing.volces.com/api/v3',
    };
    return defaults[providerName.toLowerCase()] || '';
  }
}


--- cdzl-admin-backend/src/openclaw/openclaw-config.entity.ts ---
/**
 * OpenClaw 配置实体
 *
 * 对应表：openclaw_config
 * 说明：存储 OpenClaw Gateway 相关配置项
 */
import { Entity, PrimaryGeneratedColumn, Column, UpdateDateColumn } from 'typeorm';

@Entity('openclaw_config')
export class OpenclawConfig {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 100, unique: true })
  key: string;

  @Column({ type: 'text' })
  value: string;

  @UpdateDateColumn()
  updatedAt: Date;
}


--- cdzl-admin-backend/src/openclaw/openclaw.controller.ts ---
/**
 * OpenClaw 配置控制器
 *
 * 接口列表（需要 JWT 认证 + admin 角色）：
 *   GET /admin/openclaw/token — 获取 Gateway Token
 */
import { Controller, Get, UseGuards, ForbiddenException, Request, Res } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OpenclawService } from './openclaw.service';

@ApiTags('OpenClaw 配置')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('admin/openclaw')
export class OpenclawController {
  constructor(private svc: OpenclawService) {}

  @Get('token')
  @ApiOperation({ summary: '获取 OpenClaw Gateway Token（仅 admin）' })
  @ApiResponse({ status: 200, description: '返回 Gateway Token' })
  @ApiResponse({ status: 403, description: '权限不足' })
  async getToken(@Request() req: any, @Res() res: any) {
    const user = req.user;
    if (user.role !== 'admin') {
      throw new ForbiddenException('仅管理员可访问');
    }
    const result = await this.svc.getGatewayToken();
    res.setHeader('Cache-Control', 'no-store');
    res.json(result);
  }
}


--- cdzl-admin-backend/src/openclaw/openclaw.module.ts ---
/**
 * OpenClaw 配置模块
 *
 * 功能：从 OpenClaw 配置文件读取 Gateway Token
 */
import { Module } from '@nestjs/common';
import { OpenclawService } from './openclaw.service';
import { OpenclawController } from './openclaw.controller';

@Module({
  controllers: [OpenclawController],
  providers: [OpenclawService],
  exports: [OpenclawService],
})
export class OpenclawModule {}


--- cdzl-admin-backend/src/openclaw/openclaw.service.ts ---
/**
 * OpenClaw 配置服务
 *
 * 功能：从 OpenClaw 配置文件读取 Gateway Token
 * 不依赖数据库，直接读取 ~/.openclaw/openclaw.json
 */
import { Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class OpenclawService {
  private configPath: string;

  constructor() {
    // 配置文件路径：通过环境变量或默认路径
    const home = process.env.HOME || '/home/samson';
    this.configPath = process.env.OPENCLAW_CONFIG || path.join(home, '.openclaw', 'openclaw.json');
  }

  /** 从配置文件读取 Gateway Token */
  async getGatewayToken(): Promise<{ token: string }> {
    try {
      const raw = fs.readFileSync(this.configPath, 'utf-8');
      const config = JSON.parse(raw);
      const token = config?.gateway?.auth?.token;
      if (!token) {
        return { token: '' };
      }
      return { token };
    } catch (err) {
      return { token: '' };
    }
  }
}


--- cdzl-admin-backend/src/permissions/dto/permission.dto.ts ---
/**
 * 权限管理 DTO
 *
 * UpsertPermissionDto     — 设置单条权限参数
 * BatchUpsertPermissionDto — 批量设置权限参数
 * QueryPermissionDto       — 查询权限参数
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsArray, ValidateNested, IsEnum, IsUUID } from 'class-validator';
import { Type } from 'class-transformer';
import { PermissionLevel } from '../entities/service-permission.entity';

/** 设置单条权限 DTO */
export class UpsertPermissionDto {
  @ApiProperty({ description: '用户 UUID' })
  @IsUUID()
  userId: string;

  @ApiProperty({ description: '服务 UUID' })
  @IsUUID()
  serviceId: string;

  @ApiProperty({ description: '权限级别', enum: PermissionLevel })
  @IsEnum(PermissionLevel)
  level: PermissionLevel;

  @ApiPropertyOptional({ description: '授权人 UUID' })
  @IsOptional()
  @IsUUID()
  grantedBy?: string;
}

/** 批量权限项 DTO */
export class BatchPermissionItemDto {
  @ApiProperty({ description: '用户 UUID' })
  @IsUUID()
  userId: string;

  @ApiProperty({ description: '服务 UUID' })
  @IsUUID()
  serviceId: string;

  @ApiProperty({ description: '权限级别', enum: PermissionLevel })
  @IsEnum(PermissionLevel)
  level: PermissionLevel;
}

/** 批量设置权限 DTO */
export class BatchUpsertPermissionDto {
  @ApiProperty({ description: '权限列表', type: [BatchPermissionItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BatchPermissionItemDto)
  items: BatchPermissionItemDto[];

  @ApiPropertyOptional({ description: '授权人 UUID' })
  @IsOptional()
  @IsUUID()
  grantedBy?: string;
}

/** 查询权限 DTO */
export class QueryPermissionDto {
  @ApiPropertyOptional({ description: '按用户 UUID 筛选' })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ description: '按服务 UUID 筛选' })
  @IsOptional()
  @IsUUID()
  serviceId?: string;
}


--- cdzl-admin-backend/src/permissions/entities/service-permission.entity.ts ---
/**
 * 服务权限实体
 *
 * 对应表：service_permissions
 * 说明：记录用户对各服务的访问权限级别
 */
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { Service } from '../../services/entities/service.entity';

/** 权限级别枚举 */
export enum PermissionLevel {
  READ = 'read',    // 只读
  WRITE = 'write',  // 读写
  ADMIN = 'admin',  // 管理
}

@Entity('service_permissions')
export class ServicePermission {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 用户 UUID */
  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  /** 服务 UUID */
  @Column({ type: 'uuid' })
  serviceId: string;

  @ManyToOne(() => Service, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'serviceId' })
  service: Service;

  /** 权限级别 */
  @Column({ type: 'varchar', length: 20, default: PermissionLevel.READ })
  level: PermissionLevel;

  /** 授权人 UUID */
  @Column({ type: 'uuid', nullable: true })
  grantedBy: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}


--- cdzl-admin-backend/src/permissions/permissions.controller.ts ---
/**
 * 权限管理控制器
 *
 * 接口列表（全部需要 JWT 认证）：
 *   GET    /admin/permissions                        — 权限列表
 *   GET    /admin/permissions/check/:userId/:serviceId — 检查用户权限
 *   POST   /admin/permissions                        — 设置权限
 *   POST   /admin/permissions/batch                  — 批量设置权限
 *   DELETE /admin/permissions/:id                    — 删除权限
 *   DELETE /admin/permissions/revoke/:userId/:serviceId — 撤销权限
 */
import { Controller, Get, Post, Delete, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse, ApiParam } from '@nestjs/swagger';
import { PermissionsService } from './permissions.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UpsertPermissionDto, BatchUpsertPermissionDto, QueryPermissionDto } from './dto/permission.dto';

@ApiTags('权限管理')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('admin/permissions')
export class PermissionsController {
  constructor(private svc: PermissionsService) {}

  /** 权限列表：支持按用户、服务筛选 */
  @Get()
  @ApiOperation({ summary: '权限列表' })
  @ApiResponse({ status: 200, description: '返回权限列表' })
  findAll(@Query() query: QueryPermissionDto) { return this.svc.findAll(query); }

  /** 检查用户对指定服务的权限级别 */
  @Get('check/:userId/:serviceId')
  @ApiOperation({ summary: '检查用户权限' })
  @ApiParam({ name: 'userId', description: '用户 UUID' })
  @ApiParam({ name: 'serviceId', description: '服务 UUID' })
  @ApiResponse({ status: 200, description: '返回权限检查结果' })
  check(@Param('userId') uid: string, @Param('serviceId') sid: string) { return this.svc.check(uid, sid); }

  /** 设置权限（已存在则更新，不存在则创建） */
  @Post()
  @ApiOperation({ summary: '设置权限' })
  @ApiResponse({ status: 201, description: '设置成功' })
  upsert(@Body() body: UpsertPermissionDto) { return this.svc.upsert(body.userId, body.serviceId, body.level, body.grantedBy); }

  /** 批量设置权限 */
  @Post('batch')
  @ApiOperation({ summary: '批量设置权限' })
  @ApiResponse({ status: 201, description: '批量设置成功' })
  batch(@Body() body: BatchUpsertPermissionDto) { return this.svc.batchUpsert(body.items, body.grantedBy); }

  /** 删除权限记录 */
  @Delete(':id')
  @ApiOperation({ summary: '删除权限' })
  @ApiParam({ name: 'id', description: '权限 UUID' })
  @ApiResponse({ status: 200, description: '删除成功' })
  remove(@Param('id') id: string) { return this.svc.remove(id); }

  /** 撤销用户对指定服务的权限 */
  @Delete('revoke/:userId/:serviceId')
  @ApiOperation({ summary: '撤销权限' })
  @ApiParam({ name: 'userId', description: '用户 UUID' })
  @ApiParam({ name: 'serviceId', description: '服务 UUID' })
  @ApiResponse({ status: 200, description: '撤销成功' })
  revoke(@Param('userId') uid: string, @Param('serviceId') sid: string) { return this.svc.revoke(uid, sid); }
}


--- cdzl-admin-backend/src/permissions/permissions.module.ts ---
/**
 * 权限管理模块
 *
 * 功能：服务权限的 CRUD、批量设置、权限检查
 */
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ServicePermission } from './entities/service-permission.entity';
import { PermissionsService } from './permissions.service';
import { PermissionsController } from './permissions.controller';

@Module({
  imports: [TypeOrmModule.forFeature([ServicePermission])],
  controllers: [PermissionsController],
  providers: [PermissionsService],
  exports: [PermissionsService],
})
export class PermissionsModule {}


--- cdzl-admin-backend/src/permissions/permissions.service.ts ---
/**
 * 权限管理服务
 *
 * 功能：权限查询、设置、批量操作、撤销
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ServicePermission } from './entities/service-permission.entity';

@Injectable()
export class PermissionsService {
  constructor(@InjectRepository(ServicePermission) private repo: Repository<ServicePermission>) {}

  /** 查询权限列表（可按用户、服务筛选） */
  async findAll(query: { userId?: string; serviceId?: string }) {
    const where: any = {};
    if (query.userId) where.userId = query.userId;
    if (query.serviceId) where.serviceId = query.serviceId;
    return this.repo.find({ where, relations: ['user', 'service'] });
  }

  /** 检查用户对指定服务是否有权限 */
  async check(userId: string, serviceId: string) {
    const p = await this.repo.findOne({ where: { userId, serviceId } });
    return { hasAccess: !!p, level: p?.level || null };
  }

  /** 设置权限（已存在则更新，不存在则创建） */
  async upsert(userId: string, serviceId: string, level: string, grantedBy?: string) {
    let p = await this.repo.findOne({ where: { userId, serviceId } });
    if (p) { p.level = level as any; p.grantedBy = grantedBy; }
    else { p = this.repo.create({ userId, serviceId, level: level as any, grantedBy }); }
    return this.repo.save(p);
  }

  /** 批量设置权限 */
  async batchUpsert(items: Array<{ userId: string; serviceId: string; level: string }>, grantedBy?: string) {
    const results = [];
    for (const item of items) results.push(await this.upsert(item.userId, item.serviceId, item.level, grantedBy));
    return results;
  }

  /** 删除权限记录 */
  async remove(id: string) { await this.repo.delete(id); return { deleted: true }; }

  /** 撤销用户对指定服务的权限 */
  async revoke(userId: string, serviceId: string) { await this.repo.delete({ userId, serviceId }); return { revoked: true }; }
}


--- cdzl-admin-backend/src/roles/dto/role.dto.ts ---
/**
 * 角色管理 DTO
 *
 * CreateRoleDto — 创建角色参数
 * UpdateRoleDto — 更新角色参数（所有字段可选）
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsArray, IsNumber, IsBoolean } from 'class-validator';

/** 创建角色 DTO */
export class CreateRoleDto {
  @ApiProperty({ description: '角色标识', example: 'editor' })
  @IsString()
  name: string;

  @ApiProperty({ description: '角色显示名', example: '编辑者' })
  @IsString()
  displayName: string;

  @ApiPropertyOptional({ description: '角色描述' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: '权限列表', type: [String] })
  @IsOptional()
  @IsArray()
  permissions?: string[];

  @ApiPropertyOptional({ description: '排序权重', default: 0 })
  @IsOptional()
  @IsNumber()
  sortOrder?: number;

  @ApiPropertyOptional({ description: '是否启用', default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/** 更新角色 DTO */
export class UpdateRoleDto {
  @ApiPropertyOptional({ description: '角色显示名' })
  @IsOptional()
  @IsString()
  displayName?: string;

  @ApiPropertyOptional({ description: '角色描述' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: '权限列表', type: [String] })
  @IsOptional()
  @IsArray()
  permissions?: string[];

  @ApiPropertyOptional({ description: '排序权重' })
  @IsOptional()
  @IsNumber()
  sortOrder?: number;

  @ApiPropertyOptional({ description: '是否启用' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}


--- cdzl-admin-backend/src/roles/entities/role.entity.ts ---
/**
 * 角色实体
 *
 * 对应表：roles
 * 说明：定义系统角色及其权限列表
 */
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('roles')
export class Role {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 角色标识（如 admin、editor） */
  @Column({ type: 'varchar', length: 50, unique: true })
  name: string;

  /** 角色显示名（如 管理员、编辑者） */
  @Column({ type: 'varchar', length: 100 })
  displayName: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  /** 权限列表（JSON 数组存储） */
  @Column({ type: 'json', default: () => "'[]'" })
  permissions: string[];

  /** 排序权重（值越小越靠前） */
  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  /** 是否启用 */
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}


--- cdzl-admin-backend/src/roles/roles.controller.ts ---
/**
 * 角色管理控制器
 *
 * 接口列表（全部需要 JWT 认证）：
 *   GET    /admin/roles      — 角色列表
 *   GET    /admin/roles/:id  — 角色详情
 *   POST   /admin/roles      — 创建角色
 *   PUT    /admin/roles/:id  — 更新角色
 *   DELETE /admin/roles/:id  — 删除角色
 */
import { Controller, Get, Post, Put, Delete, Param, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse, ApiParam } from '@nestjs/swagger';
import { RolesService } from './roles.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateRoleDto, UpdateRoleDto } from './dto/role.dto';

@ApiTags('角色管理')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('admin/roles')
export class RolesController {
  constructor(private svc: RolesService) {}

  @Get()
  @ApiOperation({ summary: '角色列表' })
  @ApiResponse({ status: 200, description: '返回所有角色' })
  findAll() { return this.svc.findAll(); }

  @Get(':id')
  @ApiOperation({ summary: '角色详情' })
  @ApiParam({ name: 'id', description: '角色 UUID' })
  @ApiResponse({ status: 200, description: '角色详情' })
  @ApiResponse({ status: 404, description: '角色不存在' })
  findOne(@Param('id') id: string) { return this.svc.findOne(id); }

  @Post()
  @ApiOperation({ summary: '创建角色' })
  @ApiResponse({ status: 201, description: '创建成功' })
  create(@Body() body: CreateRoleDto) { return this.svc.create(body); }

  @Put(':id')
  @ApiOperation({ summary: '更新角色' })
  @ApiParam({ name: 'id', description: '角色 UUID' })
  @ApiResponse({ status: 200, description: '更新成功' })
  @ApiResponse({ status: 404, description: '角色不存在' })
  update(@Param('id') id: string, @Body() body: UpdateRoleDto) { return this.svc.update(id, body); }

  @Delete(':id')
  @ApiOperation({ summary: '删除角色' })
  @ApiParam({ name: 'id', description: '角色 UUID' })
  @ApiResponse({ status: 200, description: '删除成功' })
  @ApiResponse({ status: 404, description: '角色不存在' })
  remove(@Param('id') id: string) { return this.svc.remove(id); }
}


--- cdzl-admin-backend/src/roles/roles.module.ts ---
/**
 * 角色管理模块
 *
 * 功能：角色 CRUD 操作
 */
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Role } from './entities/role.entity';
import { RolesService } from './roles.service';
import { RolesController } from './roles.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Role])],
  controllers: [RolesController],
  providers: [RolesService],
  exports: [RolesService],
})
export class RolesModule {}


--- cdzl-admin-backend/src/roles/roles.service.ts ---
/**
 * 角色管理服务
 *
 * 功能：角色 CRUD 操作
 */
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Role } from './entities/role.entity';

@Injectable()
export class RolesService {
  constructor(@InjectRepository(Role) private repo: Repository<Role>) {}

  /** 查询所有角色（按排序权重升序） */
  async findAll() { return this.repo.find({ order: { sortOrder: 'ASC' } }); }

  /** 查询单个角色，不存在则抛出 404 */
  async findOne(id: string) {
    const r = await this.repo.findOne({ where: { id } });
    if (!r) throw new NotFoundException('角色不存在');
    return r;
  }

  /** 创建角色 */
  async create(data: Partial<Role>) { return this.repo.save(this.repo.create(data)); }

  /** 更新角色 */
  async update(id: string, data: Partial<Role>) {
    const role = await this.findOne(id);
    Object.assign(role, data);
    return this.repo.save(role);
  }

  /** 删除角色 */
  async remove(id: string) {
    await this.repo.remove(await this.findOne(id));
    return { deleted: true };
  }
}


--- cdzl-admin-backend/src/services/dto/service.dto.ts ---
/**
 * 服务管理 DTO
 *
 * CreateServiceDto       — 注册服务参数
 * UpdateServiceDto       — 更新服务参数
 * UpdateServiceStatusDto — 更新服务状态参数
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsNumber } from 'class-validator';

/** 注册服务 DTO */
export class CreateServiceDto {
  @ApiProperty({ description: '服务标识', example: 'user-center' })
  @IsString()
  name: string;

  @ApiPropertyOptional({ description: '服务显示名', example: '用户中心' })
  @IsOptional()
  @IsString()
  displayName?: string;

  @ApiPropertyOptional({ description: '服务描述' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ description: '服务访问 URL', example: 'https://user.example.com' })
  @IsString()
  url: string;

  @ApiPropertyOptional({ description: '内网地址', example: 'http://10.0.0.1:8080' })
  @IsOptional()
  @IsString()
  internalEndpoint?: string;

  @ApiPropertyOptional({ description: '健康检查 URL' })
  @IsOptional()
  @IsString()
  healthCheckUrl?: string;

  @ApiPropertyOptional({ description: '图标 URL' })
  @IsOptional()
  @IsString()
  iconUrl?: string;

  @ApiPropertyOptional({ description: '排序权重', default: 0 })
  @IsOptional()
  @IsNumber()
  sortOrder?: number;
}

/** 更新服务 DTO */
export class UpdateServiceDto {
  @ApiPropertyOptional({ description: '服务显示名' })
  @IsOptional()
  @IsString()
  displayName?: string;

  @ApiPropertyOptional({ description: '服务描述' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: '服务访问 URL' })
  @IsOptional()
  @IsString()
  url?: string;

  @ApiPropertyOptional({ description: '内网地址' })
  @IsOptional()
  @IsString()
  internalEndpoint?: string;

  @ApiPropertyOptional({ description: '健康检查 URL' })
  @IsOptional()
  @IsString()
  healthCheckUrl?: string;

  @ApiPropertyOptional({ description: '图标 URL' })
  @IsOptional()
  @IsString()
  iconUrl?: string;

  @ApiPropertyOptional({ description: '排序权重' })
  @IsOptional()
  @IsNumber()
  sortOrder?: number;
}

/** 更新服务状态 DTO */
export class UpdateServiceStatusDto {
  @ApiProperty({ description: '服务状态', enum: ['active', 'inactive', 'error', 'maintenance'] })
  @IsString()
  status: string;
}


--- cdzl-admin-backend/src/services/entities/service.entity.ts ---
/**
 * 服务实体
 *
 * 对应表：services
 * 说明：注册的微服务信息，用于服务发现和权限管理
 */
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('services')
export class Service {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 服务标识名（唯一） */
  @Column({ type: 'varchar', length: 100, unique: true })
  name: string;

  /** 服务显示名 */
  @Column({ type: 'varchar', length: 200, nullable: true })
  displayName: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  /** 服务访问 URL */
  @Column({ type: 'varchar', length: 500 })
  url: string;

  /** 内网地址 */
  @Column({ type: 'varchar', length: 500, nullable: true })
  internalEndpoint: string;

  /** 服务状态：active/inactive/error/maintenance */
  @Column({ type: 'varchar', length: 20, default: 'inactive' })
  status: string;

  /** 健康检查 URL */
  @Column({ type: 'varchar', length: 500, nullable: true })
  healthCheckUrl: string;

  /** 服务图标 URL */
  @Column({ type: 'varchar', length: 500, nullable: true })
  iconUrl: string;

  /** 排序权重 */
  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  /** 最后一次健康检查时间 */
  @Column({ type: 'timestamp', nullable: true })
  lastHealthCheck: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}


--- cdzl-admin-backend/src/services/services.controller.ts ---
/**
 * 服务管理控制器
 *
 * 接口列表（全部需要 JWT 认证）：
 *   GET    /admin/services              — 服务列表
 *   GET    /admin/services/:id          — 服务详情
 *   POST   /admin/services              — 注册服务
 *   PUT    /admin/services/:id          — 更新服务
 *   PATCH  /admin/services/:id/status   — 更新服务状态
 *   DELETE /admin/services/:id          — 删除服务
 */
import { Controller, Get, Post, Put, Patch, Delete, Param, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse, ApiParam } from '@nestjs/swagger';
import { ServicesService } from './services.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateServiceDto, UpdateServiceDto, UpdateServiceStatusDto } from './dto/service.dto';

@ApiTags('服务管理')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('admin/services')
export class ServicesController {
  constructor(private svc: ServicesService) {}

  @Get()
  @ApiOperation({ summary: '服务列表' })
  @ApiResponse({ status: 200, description: '返回所有注册服务' })
  findAll() { return this.svc.findAll(); }

  @Get(':id')
  @ApiOperation({ summary: '服务详情' })
  @ApiParam({ name: 'id', description: '服务 UUID' })
  @ApiResponse({ status: 200, description: '服务详情' })
  @ApiResponse({ status: 404, description: '服务不存在' })
  findOne(@Param('id') id: string) { return this.svc.findOne(id); }

  @Post()
  @ApiOperation({ summary: '注册服务' })
  @ApiResponse({ status: 201, description: '注册成功' })
  create(@Body() body: CreateServiceDto) { return this.svc.create(body); }

  @Put(':id')
  @ApiOperation({ summary: '更新服务' })
  @ApiParam({ name: 'id', description: '服务 UUID' })
  @ApiResponse({ status: 200, description: '更新成功' })
  @ApiResponse({ status: 404, description: '服务不存在' })
  update(@Param('id') id: string, @Body() body: UpdateServiceDto) { return this.svc.update(id, body); }

  @Patch(':id/status')
  @ApiOperation({ summary: '更新服务状态' })
  @ApiParam({ name: 'id', description: '服务 UUID' })
  @ApiResponse({ status: 200, description: '状态更新成功' })
  updateStatus(@Param('id') id: string, @Body() body: UpdateServiceStatusDto) { return this.svc.updateStatus(id, body.status); }

  @Delete(':id')
  @ApiOperation({ summary: '删除服务' })
  @ApiParam({ name: 'id', description: '服务 UUID' })
  @ApiResponse({ status: 200, description: '删除成功' })
  @ApiResponse({ status: 404, description: '服务不存在' })
  remove(@Param('id') id: string) { return this.svc.remove(id); }
}


--- cdzl-admin-backend/src/services/services.module.ts ---
/**
 * 服务管理模块
 *
 * 功能：微服务注册、状态管理
 */
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Service } from './entities/service.entity';
import { ServicesService } from './services.service';
import { ServicesController } from './services.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Service])],
  controllers: [ServicesController],
  providers: [ServicesService],
  exports: [ServicesService],
})
export class ServicesModule {}


--- cdzl-admin-backend/src/services/services.service.ts ---
/**
 * 服务管理服务
 *
 * 功能：微服务 CRUD、状态更新
 */
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Service } from './entities/service.entity';

@Injectable()
export class ServicesService {
  constructor(@InjectRepository(Service) private repo: Repository<Service>) {}

  /** 查询所有服务（按排序权重升序） */
  async findAll() { return this.repo.find({ order: { sortOrder: 'ASC' } }); }

  /** 查询单个服务，不存在则抛出 404 */
  async findOne(id: string) {
    const s = await this.repo.findOne({ where: { id } });
    if (!s) throw new NotFoundException('服务不存在');
    return s;
  }

  /** 注册服务 */
  async create(data: Partial<Service>) { return this.repo.save(this.repo.create(data)); }

  /** 更新服务 */
  async update(id: string, data: Partial<Service>) {
    const service = await this.findOne(id);
    Object.assign(service, data);
    return this.repo.save(service);
  }

  /** 更新服务状态 */
  async updateStatus(id: string, status: string) {
    const s = await this.findOne(id);
    s.status = status;
    return this.repo.save(s);
  }

  /** 删除服务 */
  async remove(id: string) {
    await this.repo.remove(await this.findOne(id));
    return { deleted: true };
  }
}


--- cdzl-admin-backend/src/users/dto/create-user.dto.ts ---
/**
 * 用户管理 DTO（数据传输对象）
 *
 * CreateUserDto  — 创建用户参数
 * UpdateUserDto  — 更新用户参数
 * QueryUsersDto  — 查询用户参数
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsEmail, IsOptional, IsEnum, IsBoolean, MinLength } from 'class-validator';
import { UserRole } from '../entities/user.entity';

/** 创建用户 DTO */
export class CreateUserDto {
  @ApiProperty({ description: '用户名', example: 'zhangsan' })
  @IsString()
  username: string;

  @ApiProperty({ description: '邮箱', example: 'zhangsan@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ description: '密码', example: 'Passw0rd!' })
  @IsString()
  @MinLength(6)
  password: string;

  @ApiPropertyOptional({ description: '昵称', example: '张三' })
  @IsOptional()
  @IsString()
  nickname?: string;

  @ApiPropertyOptional({ description: '头像 URL' })
  @IsOptional()
  @IsString()
  avatar?: string;

  @ApiPropertyOptional({ description: '角色', enum: UserRole, default: UserRole.USER })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiPropertyOptional({ description: '是否启用', default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/** 更新用户 DTO（所有字段可选） */
export class UpdateUserDto {
  @ApiPropertyOptional({ description: '邮箱' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ description: '密码' })
  @IsOptional()
  @IsString()
  @MinLength(6)
  password?: string;

  @ApiPropertyOptional({ description: '昵称' })
  @IsOptional()
  @IsString()
  nickname?: string;

  @ApiPropertyOptional({ description: '头像 URL' })
  @IsOptional()
  @IsString()
  avatar?: string;

  @ApiPropertyOptional({ description: '角色', enum: UserRole })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiPropertyOptional({ description: '是否启用' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/** 查询用户 DTO（分页、筛选、搜索） */
export class QueryUsersDto {
  @ApiPropertyOptional({ description: '页码', default: 1 })
  @IsOptional()
  page?: number;

  @ApiPropertyOptional({ description: '每页条数', default: 20 })
  @IsOptional()
  limit?: number;

  @ApiPropertyOptional({ description: '按角色筛选', enum: UserRole })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiPropertyOptional({ description: '按启用状态筛选' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ description: '搜索关键词（用户名/邮箱/昵称）' })
  @IsOptional()
  @IsString()
  search?: string;
}


--- cdzl-admin-backend/src/users/entities/user.entity.ts ---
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


--- cdzl-admin-backend/src/users/users.controller.ts ---
/**
 * 用户管理控制器
 *
 * 接口列表（全部需要 JWT 认证）：
 *   GET    /admin/users            — 用户列表（分页、筛选、搜索）
 *   GET    /admin/users/stats      — 用户统计
 *   GET    /admin/users/:id        — 用户详情
 *   POST   /admin/users            — 创建用户
 *   PUT    /admin/users/:id        — 更新用户
 *   PATCH  /admin/users/:id/role   — 修改用户角色
 *   PATCH  /admin/users/:id/status — 启用/禁用用户
 *   DELETE /admin/users/:id        — 删除用户
 */
import { Controller, Get, Post, Put, Patch, Delete, Param, Body, Query, UseGuards, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse, ApiParam } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { AuditService } from '../audit/audit.service';
import { User, UserRole } from './entities/user.entity';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateUserDto, UpdateUserDto, QueryUsersDto } from './dto/create-user.dto';

@ApiTags('用户管理')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('admin/users')
export class UsersController {
  constructor(private svc: UsersService, private audit: AuditService) {}

  /** 用户列表：支持按角色、状态筛选，关键词搜索，分页返回 */
  @Get()
  @ApiOperation({ summary: '用户列表（分页、筛选、搜索）' })
  @ApiResponse({ status: 200, description: '返回用户列表及分页信息' })
  findAll(@Query() query: QueryUsersDto) { return this.svc.findAll(query); }

  /** 用户统计：返回总数、活跃数、按角色分组统计 */
  @Get('stats')
  @ApiOperation({ summary: '用户统计' })
  @ApiResponse({ status: 200, description: '返回用户总数、活跃数、按角色统计' })
  getStats() { return this.svc.getStats(); }

  /** 用户详情：根据 UUID 查询单个用户 */
  @Get(':id')
  @ApiOperation({ summary: '用户详情' })
  @ApiParam({ name: 'id', description: '用户 UUID' })
  @ApiResponse({ status: 200, description: '用户详情' })
  @ApiResponse({ status: 404, description: '用户不存在' })
  findOne(@Param('id') id: string) { return this.svc.findOne(id); }

  /** 创建用户：密码自动 bcrypt 加密 */
  @Post()
  @ApiOperation({ summary: '创建用户' })
  @ApiResponse({ status: 201, description: '创建成功' })
  @ApiResponse({ status: 409, description: '用户名或邮箱已存在' })
  async create(@Body() body: CreateUserDto, @Req() req: any) {
    const result = await this.svc.create(body);
    await this.audit.log({ userId: req.user?.id, action: 'create', resource: 'user', resourceId: result.id, details: { username: result.username, role: result.role } }).catch(() => {});
    return result;
  }

  /** 更新用户：支持修改昵称、头像、角色、状态等 */
  @Put(':id')
  @ApiOperation({ summary: '更新用户' })
  @ApiParam({ name: 'id', description: '用户 UUID' })
  @ApiResponse({ status: 200, description: '更新成功' })
  @ApiResponse({ status: 404, description: '用户不存在' })
  async update(@Param('id') id: string, @Body() body: UpdateUserDto, @Req() req: any) {
    const result = await this.svc.update(id, body);
    await this.audit.log({ userId: req.user?.id, action: 'update', resource: 'user', resourceId: id, details: body }).catch(() => {});
    return result;
  }

  /** 修改用户角色 */
  @Patch(':id/role')
  @ApiOperation({ summary: '修改用户角色' })
  @ApiParam({ name: 'id', description: '用户 UUID' })
  @ApiResponse({ status: 200, description: '角色修改成功' })
  async updateRole(@Param('id') id: string, @Body('role') role: UserRole, @Req() req: any) {
    const result = await this.svc.updateRole(id, role);
    await this.audit.log({ userId: req.user?.id, action: 'updateRole', resource: 'user', resourceId: id, details: { newRole: role } }).catch(() => {});
    return result;
  }

  /** 启用/禁用用户 */
  @Patch(':id/status')
  @ApiOperation({ summary: '启用/禁用用户' })
  @ApiParam({ name: 'id', description: '用户 UUID' })
  @ApiResponse({ status: 200, description: '状态修改成功' })
  async updateStatus(@Param('id') id: string, @Body('isActive') isActive: boolean, @Req() req: any) {
    const result = await this.svc.updateStatus(id, isActive);
    await this.audit.log({ userId: req.user?.id, action: 'updateStatus', resource: 'user', resourceId: id, details: { isActive } }).catch(() => {});
    return result;
  }

  /** 删除用户 */
  @Delete(':id')
  @ApiOperation({ summary: '删除用户' })
  @ApiParam({ name: 'id', description: '用户 UUID' })
  @ApiResponse({ status: 200, description: '删除成功' })
  @ApiResponse({ status: 404, description: '用户不存在' })
  async remove(@Param('id') id: string, @Req() req: any) {
    const result = await this.svc.remove(id);
    await this.audit.log({ userId: req.user?.id, action: 'delete', resource: 'user', resourceId: id }).catch(() => {});
    return result;
  }
}


--- cdzl-admin-backend/src/users/users.module.ts ---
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


--- cdzl-admin-backend/src/users/users.service.ts ---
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
    // 使用 createQueryBuilder + addSelect 强制取出 select:false 的 password 字段
    const user = await this.repo
      .createQueryBuilder('user')
      .where('user.username = :username', { username })
      .addSelect('user.password')
      .getOne();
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
