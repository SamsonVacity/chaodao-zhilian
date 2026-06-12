import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { TerminalService } from './terminal.service';
import { SshHost } from './entities/ssh-host.entity';
import { SshKey } from './entities/ssh-key.entity';

@ApiTags('终端管理')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('terminal')
export class TerminalController {
  constructor(private readonly terminalService: TerminalService) {}

  @Get('hosts')
  @ApiOperation({ summary: '获取所有主机列表' })
  @ApiResponse({ status: 200, description: '成功' })
  async getHosts(): Promise<SshHost[]> {
    return this.terminalService.findAllHosts();
  }

  @Post('hosts')
  @ApiOperation({ summary: '创建主机' })
  @ApiResponse({ status: 201, description: '创建成功' })
  async createHost(@Body() data: any): Promise<SshHost> {
    const { password, ...rest } = data;
    const entity: any = { ...rest };
    if (password) entity.passwordEncrypted = password;
    return this.terminalService.createHost(entity);
  }

  @Put('hosts/:id')
  @ApiOperation({ summary: '更新主机' })
  @ApiResponse({ status: 200, description: '更新成功' })
  async updateHost(@Param('id') id: string, @Body() data: any): Promise<SshHost> {
    const { password, ...rest } = data;
    const entity: any = { ...rest };
    if (password !== undefined) entity.passwordEncrypted = password || null;
    return this.terminalService.updateHost(id, entity);
  }

  @Delete('hosts/:id')
  @ApiOperation({ summary: '删除主机' })
  @ApiResponse({ status: 200, description: '删除成功' })
  async deleteHost(@Param('id') id: string): Promise<{ deleted: boolean }> {
    return this.terminalService.deleteHost(id);
  }

  @Post('hosts/:id/test')
  @ApiOperation({ summary: '测试主机连接' })
  @ApiResponse({ status: 200, description: '测试结果' })
  async testHost(@Param('id') id: string) {
    return this.terminalService.testConnection(id);
  }

  @Get('keys')
  @ApiOperation({ summary: '获取所有密钥列表' })
  @ApiResponse({ status: 200, description: '成功' })
  async getKeys(): Promise<SshKey[]> {
    return this.terminalService.findAllKeys();
  }

  @Post('keys')
  @ApiOperation({ summary: '创建密钥' })
  @ApiResponse({ status: 201, description: '创建成功' })
  async createKey(@Body() data: Partial<SshKey>): Promise<SshKey> {
    return this.terminalService.createKey(data);
  }

  @Post('keys/generate')
  @ApiOperation({ summary: '生成 SSH 密钥对' })
  @ApiResponse({ status: 201, description: '生成成功' })
  async generateKey(@Query('name') name?: string, @Query('key_type') keyType?: string) {
    const { publicKey, privateKey, fingerprint } = await this.terminalService.generateKeyPair(keyType || 'ed25519');
    const saved = await this.terminalService.createKey({
      name: name || `key-${Date.now()}`,
      type: keyType || 'ed25519',
      publicKey,
      privateKeyEncrypted: privateKey,
      fingerprint,
    });
    return { ...saved, privateKey };
  }

  @Delete('keys/:id')
  @ApiOperation({ summary: '删除密钥' })
  @ApiResponse({ status: 200, description: '删除成功' })
  async deleteKey(@Param('id') id: string): Promise<{ deleted: boolean }> {
    return this.terminalService.deleteKey(id);
  }
}
