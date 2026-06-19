import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, Req, ParseIntPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { InviteCodeService } from './invite-code.service';
import { CreateInviteCodeDto, UpdateInviteCodeDto, ValidateInviteCodeDto } from './dto/invite-code.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@ApiTags('邀请码')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('admin/invites')
export class InviteCodeController {
  constructor(private svc: InviteCodeService) {}

  @Get()
  @ApiOperation({ summary: '邀请码列表' })
  async findAll(@Query() query: { page?: number; pageSize?: number; isActive?: boolean }) {
    return this.svc.findAll(query);
  }

  @Post()
  @ApiOperation({ summary: '创建邀请码' })
  async create(@Body() dto: CreateInviteCodeDto, @Req() req: any) {
    return this.svc.create(dto, req.user?.id);
  }

  @Put(':id')
  @ApiOperation({ summary: '更新邀请码' })
  async update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateInviteCodeDto) {
    return this.svc.update(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除邀请码' })
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.svc.remove(id);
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
