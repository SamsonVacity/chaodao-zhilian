import { BadRequestException, Body, Controller, Delete, Get, HttpCode,
  HttpStatus, Param, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PreferencesService } from './preferences.service';

@ApiTags('个人偏好')
@ApiBearerAuth()
@Controller('preferences')
export class PreferencesController {
  constructor(private readonly svc: PreferencesService) {}

  @Get()
  @ApiOperation({ summary: '我的全部偏好（只有本人可读）' })
  async all(@Req() req: any) {
    return { preferences: await this.svc.all(req.user?.id) };
  }

  @Put()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '保存一项偏好（只有本人可写）' })
  async set(@Req() req: any, @Body() body: any) {
    const key = body?.key;
    const value = body?.value;
    if (typeof key !== 'string' || typeof value !== 'string') {
      throw new BadRequestException('需要 key 与 value 两个字符串字段');
    }
    await this.svc.set(req.user?.id, key, value);
    return { key, value };
  }

  @Delete(':key')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '删除一项偏好（只有本人可删）' })
  async remove(@Req() req: any, @Param('key') key: string) {
    return { deleted: await this.svc.remove(req.user?.id, key) };
  }
}
