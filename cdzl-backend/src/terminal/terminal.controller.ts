import { Controller, Get, Post, Put, Delete, Body, Param } from '@nestjs/common';
import { TerminalService } from './terminal.service';
import { SshHost } from './entities/ssh-host.entity';
import { SshKey } from './entities/ssh-key.entity';

@Controller('api/v1/terminal')
export class TerminalController {
  constructor(private readonly terminalService: TerminalService) {}

  @Get('hosts')
  async getHosts() {
    return this.terminalService.findAllHosts();
  }

  @Post('hosts')
  async createHost(@Body() data: Partial<SshHost>) {
    return this.terminalService.createHost(data);
  }

  @Put('hosts/:id')
  async updateHost(@Param('id') id: string, @Body() data: Partial<SshHost>) {
    return this.terminalService.updateHost(id, data);
  }

  @Delete('hosts/:id')
  async deleteHost(@Param('id') id: string) {
    return this.terminalService.deleteHost(id);
  }

  @Get('keys')
  async getKeys() {
    return this.terminalService.findAllKeys();
  }

  @Post('keys')
  async createKey(@Body() data: Partial<SshKey>) {
    return this.terminalService.createKey(data);
  }

  @Delete('keys/:id')
  async deleteKey(@Param('id') id: string) {
    return this.terminalService.deleteKey(id);
  }
}
