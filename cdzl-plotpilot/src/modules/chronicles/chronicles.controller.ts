import {
  Controller, Get, Post, Patch, Delete, Param, Body, Query, UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ChroniclesService } from './chronicles.service';
import { CreateEventDto, UpdateEventDto } from './dto/create-event.dto';
import { CreateSnapshotDto } from './dto/create-snapshot.dto';

@Controller('api/v1/novels/:novelId')
@UseGuards(JwtAuthGuard)
export class ChroniclesController {
  constructor(private readonly service: ChroniclesService) {}

  // ── Events ──

  @Get('chronicles/events')
  findAllEvents(
    @Param('novelId') novelId: string,
    @CurrentUser('id') userId: string,
    @Query('chapter_number') chapterNumber?: string,
    @Query('event_type') eventType?: string,
  ) {
    const filters: any = {};
    if (chapterNumber !== undefined && chapterNumber !== '') filters.chapterNumber = parseInt(chapterNumber, 10);
    if (eventType) filters.eventType = eventType;
    return this.service.findAllEvents(novelId, userId, filters);
  }

  @Post('chronicles/events')
  createEvent(@CurrentUser('id') userId: string, @Body() dto: CreateEventDto) {
    return this.service.createEvent(userId, dto);
  }

  @Get('chronicles/events/:eventId')
  findOneEvent(@Param('eventId') eventId: string, @CurrentUser('id') userId: string) {
    return this.service.findOneEvent(eventId, userId);
  }

  @Patch('chronicles/events/:eventId')
  updateEvent(@Param('eventId') eventId: string, @CurrentUser('id') userId: string, @Body() dto: UpdateEventDto) {
    return this.service.updateEvent(eventId, userId, dto);
  }

  @Delete('chronicles/events/:eventId')
  removeEvent(@Param('eventId') eventId: string, @CurrentUser('id') userId: string) {
    return this.service.removeEvent(eventId, userId);
  }

  // ── Timeline ──

  @Get('chronicles/timeline')
  getTimeline(@Param('novelId') novelId: string, @CurrentUser('id') userId: string) {
    return this.service.getTimeline(novelId, userId);
  }

  // ── Snapshots ──

  @Get('chronicles/snapshots')
  findAllSnapshots(@Param('novelId') novelId: string, @CurrentUser('id') userId: string) {
    return this.service.findAllSnapshots(novelId, userId);
  }

  @Post('chronicles/snapshots')
  createSnapshot(@CurrentUser('id') userId: string, @Body() dto: CreateSnapshotDto) {
    return this.service.createSnapshot(userId, dto);
  }
}
