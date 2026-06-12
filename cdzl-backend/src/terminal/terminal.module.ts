import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TerminalController } from './terminal.controller';
import { TerminalService } from './terminal.service';
import { TerminalGateway } from './terminal.gateway';
import { SshHost } from './entities/ssh-host.entity';
import { SshKey } from './entities/ssh-key.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([SshHost, SshKey]),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET'),
        signOptions: { expiresIn: config.get<string>('JWT_EXPIRES_IN', '24h') as any },
      }),
    }),
  ],
  controllers: [TerminalController],
  providers: [TerminalService, TerminalGateway],
  exports: [TerminalService],
})
export class TerminalModule {}
