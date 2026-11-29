/**
 * 健康检查控制器
 *
 * 用途：容器 healthcheck 的探测端点。原先 healthcheck 直接打 /api/v1/docs，
 * 而生产环境已关闭 Swagger，因此单独提供一个轻量、无依赖的存活探针。
 * 放在根模块注册，不经任何业务模块，DB 异常时也能响应（只代表进程存活）。
 */
import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from './common/decorators/public.decorator';

@ApiTags('健康检查')
@Controller('health')
export class HealthController {
  @Get()
  @Public()
  @ApiOperation({ summary: '存活探针（容器 healthcheck 使用）' })
  health() {
    return { status: 'ok' };
  }
}
