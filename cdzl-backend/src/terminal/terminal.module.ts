import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TerminalController } from './terminal.controller';
import { TerminalService } from './terminal.service';
import { TerminalGateway } from './terminal.gateway';
import { SshHost } from './entities/ssh-host.entity';
import { SshKey } from './entities/ssh-key.entity';

@Module({
  imports: [TypeOrmModule.forFeature([SshHost, SshKey])],
  controllers: [TerminalController],
  providers: [TerminalService, TerminalGateway],
  exports: [TerminalService],
})
export class TerminalModule {}
