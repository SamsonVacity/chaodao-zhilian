import { Controller, Get, Post, Param, Body, Query } from '@nestjs/common';
import { ReaderService } from './reader.service';
import { CreateReaderFeedbackDto } from './dto/create-reader-feedback.dto';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';

@Controller('api/v1/plot/novels')
export class ReaderController {
  constructor(private readonly readerService: ReaderService) {}

  @Post(':novelId/reader-feedback')
  simulateReaders(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() dto: CreateReaderFeedbackDto,
  ) {
    dto.novelId = novelId;
    return this.readerService.simulateReaders(uid, dto);
  }

  @Get(':novelId/reader-feedback')
  listFeedbacks(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Query('chapterNumber') chapterNumber?: string,
  ) {
    return this.readerService.listFeedbacks(uid, novelId, chapterNumber ? parseInt(chapterNumber) : undefined);
  }
}
