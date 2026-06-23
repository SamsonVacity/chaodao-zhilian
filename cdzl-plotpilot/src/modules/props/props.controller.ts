import {
  Controller, Get, Post, Put, Delete, Param, Body, Query,
} from '@nestjs/common';
import { PropsService } from './props.service';
import { CreatePropDto, UpdatePropDto, CreatePropEventDto } from './dto/create-prop.dto';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';

@Controller('props')
export class PropsController {
  constructor(private readonly propsService: PropsService) {}

  @Get()
  findAll(@CurrentUser('id') uid: string, @Query('novelId') novelId: string) {
    return this.propsService.findAll(uid, novelId);
  }

  @Get(':id')
  findOne(@CurrentUser('id') uid: string, @Param('id') id: string) {
    return this.propsService.findOne(uid, id);
  }

  @Post()
  create(@CurrentUser('id') uid: string, @Body() dto: CreatePropDto) {
    return this.propsService.create(uid, dto);
  }

  @Put(':id')
  update(@CurrentUser('id') uid: string, @Param('id') id: string, @Body() dto: UpdatePropDto) {
    return this.propsService.update(uid, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser('id') uid: string, @Param('id') id: string) {
    return this.propsService.remove(uid, id);
  }

  @Post(':id/events')
  addEvent(@CurrentUser('id') uid: string, @Param('id') id: string, @Body() dto: CreatePropEventDto) {
    return this.propsService.addEvent(uid, id, dto);
  }

  @Get(':id/events')
  listEvents(@CurrentUser('id') uid: string, @Param('id') id: string) {
    return this.propsService.listEvents(uid, id);
  }

  @Get(':id/timeline')
  getTimeline(@CurrentUser('id') uid: string, @Param('id') id: string) {
    return this.propsService.getTimeline(uid, id);
  }
}
