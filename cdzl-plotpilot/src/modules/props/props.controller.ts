import {
  Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PropsService } from './props.service';
import { CreatePropDto, UpdatePropDto, CreatePropEventDto } from './dto/create-prop.dto';

@Controller('props')
@UseGuards(JwtAuthGuard)
export class PropsController {
  constructor(private readonly propsService: PropsService) {}

  @Get()
  findAll(@Query('novelId') novelId: string) {
    return this.propsService.findAll(novelId);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.propsService.findOne(id);
  }

  @Post()
  create(@Body() dto: CreatePropDto) {
    return this.propsService.create(dto);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: UpdatePropDto) {
    return this.propsService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.propsService.remove(id);
  }

  @Post(':id/events')
  addEvent(@Param('id') id: string, @Body() dto: CreatePropEventDto) {
    return this.propsService.addEvent(id, dto);
  }

  @Get(':id/events')
  listEvents(@Param('id') id: string) {
    return this.propsService.listEvents(id);
  }

  @Get(':id/timeline')
  getTimeline(@Param('id') id: string) {
    return this.propsService.getTimeline(id);
  }
}
