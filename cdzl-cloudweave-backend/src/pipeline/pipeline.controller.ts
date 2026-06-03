import {
  Controller, Get, Post, Body, Param, Req, Res, UnauthorizedException,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtService } from '@nestjs/jwt';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { PipelineService, PipelineProgressEvent } from './pipeline.service';
import { Public } from '../common/decorators/public.decorator';
import { StartPipelineDto } from './dto/start-pipeline.dto';

@ApiTags('流水线引擎')
@Controller('projects/:projectId/pipeline')
@ApiBearerAuth()
export class PipelineController {
  constructor(
    private readonly service: PipelineService,
    private readonly jwtService: JwtService,
  ) {}

  @Post('start')
  @ApiOperation({ summary: '启动流水线（7阶段：构思→人物→大纲→初稿→修订→润色→汇编）' })
  @ApiResponse({ status: 201, description: '流水线已启动' })
  @ApiResponse({ status: 400, description: '流水线正在运行中' })
  async start(@Param('projectId') projectId: string, @Req() req: any, @Body() dto: StartPipelineDto) {
    return this.service.start(projectId, req.user.sub, dto);
  }

  @Get('status')
  @ApiOperation({ summary: '获取流水线状态' })
  @ApiResponse({ status: 200, description: '流水线状态' })
  async getStatus(@Param('projectId') projectId: string, @Req() req: any) {
    return this.service.getStatus(projectId, req.user.sub);
  }

  @Post('pause')
  @ApiOperation({ summary: '暂停流水线' })
  @ApiResponse({ status: 200, description: '已暂停' })
  @ApiResponse({ status: 400, description: '流水线未在运行中' })
  async pause(@Param('projectId') projectId: string, @Req() req: any) {
    return this.service.pause(projectId, req.user.sub);
  }

  @Post('resume')
  @ApiOperation({ summary: '恢复流水线' })
  @ApiResponse({ status: 200, description: '已恢复' })
  @ApiResponse({ status: 400, description: '流水线未处于暂停状态' })
  async resume(@Param('projectId') projectId: string, @Req() req: any) {
    return this.service.resume(projectId, req.user.sub);
  }

  @Get('stream')
  @Public()
  @ApiOperation({ summary: '流水线进度 SSE 推送' })
  stream(
    @Param('projectId') projectId: string,
    @Req() req: any,
    @Res() res: Response,
  ) {
    // SSE 不支持自定义 header，token 通过 query param 传递
    const token = req.query.token as string;
    if (!token) {
      throw new UnauthorizedException('缺少 token 参数');
    }
    let userId: string;
    try {
      const payload = this.jwtService.verify(token);
      userId = payload.sub;
    } catch {
      throw new UnauthorizedException('token 无效或已过期');
    }
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    // 发送初始连接确认
    res.write(`data: ${JSON.stringify({ type: 'connected', projectId })}\n\n`);

    // 订阅流水线事件
    const unsubscribe = this.service.subscribe(projectId, (event: PipelineProgressEvent) => {
      res.write(`data: ${JSON.stringify(event)}\n\n`);

      // 终态自动关闭连接
      if (event.event === 'completed' || event.event === 'failed') {
        setTimeout(() => {
          res.end();
          unsubscribe();
        }, 1000);
      }
    });

    // 客户端断开时清理
    res.on('close', () => {
      unsubscribe();
    });
  }

  @Post('cancel')
  @ApiOperation({ summary: '取消流水线' })
  @ApiResponse({ status: 200, description: '流水线已取消' })
  async cancel(
    @CurrentUser('id') userId: string,
    @Param('projectId') projectId: string,
  ) {
    return this.pipelineService.cancel(projectId, userId);
  }

}