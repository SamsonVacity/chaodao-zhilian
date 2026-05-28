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

  @Get()
  @ApiOperation({ summary: '操作日志列表（分页）' })
  @ApiResponse({ status: 200, description: '返回操作日志列表及分页信息' })
  findAll(@Query() query: QueryAuditDto) { return this.svc.findAll(query); }
}
