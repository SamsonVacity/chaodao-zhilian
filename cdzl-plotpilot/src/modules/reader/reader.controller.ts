import { Controller, Get, Post, Param, Body, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ReaderService } from './reader.service';
import { CreateReaderFeedbackDto } from './dto/create-reader-feedback.dto';

@Controller('api/v1/plot/novels')
@UseGuards(JwtAuthGuard)
export class ReaderController {
  constructor(private readonly readerService: ReaderService) {}

  @Post(':novelId/reader-feedback')
  simulateReaders(@Param('novelId') novelId: string, @Body() dto: CreateReaderFeedbackDto) {
    dto.novelId = novelId;
    return this.readerService.simulateReaders(dto);
  }

  @Get(':novelId/reader-feedback')
  listFeedbacks(
    @Param('novelId') novelId: string,
    @Query('chapterNumber') chapterNumber?: string,
  ) {
    return this.readerService.listFeedbacks(novelId, chapterNumber ? parseInt(chapterNumber) : undefined);
  }
}
