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

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService): TypeOrmModuleOptions => ({
        type: 'postgres',
        host: config.get('DB_HOST', '100.90.144.106'),
        port: config.get<number>('DB_PORT', 5432),
        username: config.get('DB_USERNAME', 'superlink'),
        password: config.get('DB_PASSWORD', 'superlink_secret'),
        database: config.get('DB_DATABASE', 'superlink'),
        autoLoadEntities: true,
        synchronize: true,
        logging: config.get('LOG_LEVEL') === 'debug',
      }),
    }),
    AuthModule,
    UsersModule,
    RolesModule,
    PermissionsModule,
    ServicesModule,
    AuditModule,
  ],
})
export class AppModule {}
