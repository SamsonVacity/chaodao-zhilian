import { Controller, Get, Post, Put, Delete, Param, Body, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { TokensService } from './tokens.service';
import { CreateTokenDto, UpdateTokenDto } from './dto/token.dto';

@ApiTags('令牌管理')
@Controller('api/v1/models/tokens')
export class TokensController {
  constructor(private readonly tokensService: TokensService) {}

  @Get()
  @ApiOperation({ summary: '获取令牌列表' })
  findAll() {
    return this.tokensService.findAll();
  }

  @Post()
  @ApiOperation({ summary: '创建令牌' })
  create(@Body() dto: CreateTokenDto) {
    return this.tokensService.create(dto);
  }

  @Put(':id')
  @ApiOperation({ summary: '更新令牌' })
  update(@Param('id') id: number, @Body() dto: UpdateTokenDto) {
    return this.tokensService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: '删除令牌' })
  async remove(@Param('id') id: number) {
    await this.tokensService.remove(id);
  }
}
