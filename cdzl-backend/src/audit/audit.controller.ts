/**
 * 操作审计控制器
 *
 * 接口列表（需要 JWT 认证）：
 *   GET /admin/audit — 操作日志列表（分页）
 */
import { Controller, Get, Query, UseGuards, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { AuditService } from './audit.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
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
  async findAll(@Req() req: any, @Query() query: QueryAuditDto) {
    const user = req.user;
    const is_admin = user?.role === 'admin' || user?.role === 'maintainer';
    
    // 普通用户只能看自己的日志
    if (!is_admin) {
      query.userId = user?.id;
    }
    
    return this.svc.findAll(query);
  }
}
