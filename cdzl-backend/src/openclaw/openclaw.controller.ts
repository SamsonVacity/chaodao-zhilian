/**
 * OpenClaw 配置控制器
 *
 * 接口列表（需要 JWT 认证 + admin 角色）：
 *   GET /admin/openclaw/token — 获取 Gateway Token
 */
import { Controller, Get, UseGuards, ForbiddenException, Request, Res } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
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
