/**
 * 邀请码管理控制器
 *
 * 邀请码决定「谁能注册进来」，创建与作废都属于敏感操作，全部留痕。
 */
import { Controller, Get, Post, Put, Delete, Body, Param, Query, Req, ParseIntPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { InviteCodeService } from './invite-code.service';
import { Roles } from '../common/guards/jwt-auth.guard';
import { CreateInviteCodeDto, UpdateInviteCodeDto, ValidateInviteCodeDto } from './dto/invite-code.dto';
import { AuditService } from '../audit/audit.service';

@ApiTags('邀请码')
@ApiBearerAuth()
@Controller('admin/invites')
@Roles('admin', 'maintainer')
export class InviteCodeController {
  constructor(private svc: InviteCodeService, private audit: AuditService) {}

  @Get()
  @ApiOperation({ summary: '邀请码列表' })
  async findAll(@Query() query: { page?: number; pageSize?: number; isActive?: boolean }) {
    return this.svc.findAll(query);
  }

  @Post()
  @ApiOperation({ summary: '创建邀请码' })
  async create(@Body() dto: CreateInviteCodeDto, @Req() req: any) {
    const result = await this.svc.create(dto, req.user?.id);
    await this.audit.log({
      action: 'create',
      resource: 'invite',
      resourceId: String((result as any)?.id ?? ''),
      targetName: (result as any)?.code,
      severity: 'high',
      after: {
        code: (result as any)?.code,
        maxUses: (result as any)?.maxUses,
        expiresAt: (result as any)?.expiresAt,
      },
    }).catch(() => {});
    return result;
  }

  @Put(':id')
  @ApiOperation({ summary: '更新邀请码' })
  async update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateInviteCodeDto, @Req() req: any) {
    const result = await this.svc.update(id, dto);
    await this.audit.log({
      action: 'update',
      resource: 'invite',
      resourceId: String(id),
      targetName: (result as any)?.code,
      after: dto,
      details: { submitted: Object.keys(dto || {}) },
    }).catch(() => {});
    return result;
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除邀请码' })
  async remove(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
    await this.svc.remove(id);
    await this.audit.log({
      action: 'delete',
      resource: 'invite',
      resourceId: String(id),
      severity: 'high',
    }).catch(() => {});
    return { message: '删除成功' };
  }

  @Post('validate')
  @ApiOperation({ summary: '校验邀请码（注册时使用）' })
  @ApiResponse({ status: 200, description: '邀请码有效' })
  @ApiResponse({ status: 400, description: '邀请码无效' })
  async validate(@Body() dto: ValidateInviteCodeDto) {
    const invite = await this.svc.validate(dto.code);
    return { valid: true, code: invite.code };
  }
}
