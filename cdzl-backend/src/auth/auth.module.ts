import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { AccountActivity } from './account-activity';
import { AccountActivityReader } from './account-activity-reader';
import { AccountActivityController } from './account-activity.controller';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AccountRecoveryService } from './account-recovery.service';
import { MfaService } from './mfa.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { LocalStrategy } from './strategies/local.strategy';
import { LoginRateLimiter } from './rate-limiter';
import { TokenBlacklist } from './token-blacklist';
import { UsersModule } from '../users/users.module';
import { AuditModule } from '../audit/audit.module';
import { InviteCodeModule } from '../invites/invite-code.module';

@Module({
  imports: [
    UsersModule,
    AuditModule,
    InviteCodeModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: config.get<string>('JWT_EXPIRES_IN', '24h') as any,
        },
      }),
    }),
  ],
  controllers: [AuthController, AccountActivityController],
  providers: [
    AuthService, AccountRecoveryService, MfaService, JwtStrategy, LocalStrategy, LoginRateLimiter, TokenBlacklist,
    {
      provide: AccountActivity,
      inject: [DataSource],
      useFactory: (db: DataSource) => new AccountActivity(db),
    },
    {
      provide: AccountActivityReader,
      inject: [AccountActivity],
      useFactory: (activity: AccountActivity) => new AccountActivityReader(activity),
    },
  ],
  exports: [AuthService, JwtModule, TokenBlacklist],
})
export class AuthModule {}
