import { Controller, Get, Post, Patch, Delete, Param, Body, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { VectorService } from './vector.service';
import { CreateVectorIndexDto, UpdateVectorIndexDto } from './dto/create-vector-index.dto';
import { CreateVectorDocumentDto, UpdateVectorDocumentDto, VectorSearchDto } from './dto/create-vector-document.dto';

@Controller('vector')
@UseGuards(JwtAuthGuard)
export class VectorController {
  constructor(private readonly service: VectorService) {}

  @Get('indices/novel/:novelId') findAllIndices(@Param('novelId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllIndices(id, uid); }
  @Get('indices/:id') findOneIndex(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOneIndex(id, uid); }
  @Post('indices') createIndex(@CurrentUser('id') uid: string, @Body() dto: CreateVectorIndexDto) { return this.service.createIndex(uid, dto); }
  @Patch('indices/:id') updateIndex(@Param('id') id: string, @CurrentUser('id') uid: string, @Body() dto: UpdateVectorIndexDto) { return this.service.updateIndex(id, uid, dto); }
  @Delete('indices/:id') removeIndex(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.removeIndex(id, uid); }

  @Get('documents/index/:indexId') findAllDocs(@Param('indexId') id: string, @CurrentUser('id') uid: string) { return this.service.findAllDocs(id, uid); }
  @Get('documents/:id') findOneDoc(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.findOneDoc(id, uid); }
  @Post('documents') createDoc(@CurrentUser('id') uid: string, @Body() dto: CreateVectorDocumentDto) { return this.service.createDoc(uid, dto); }
  @Patch('documents/:id') updateDoc(@Param('id') id: string, @CurrentUser('id') uid: string, @Body() dto: UpdateVectorDocumentDto) { return this.service.updateDoc(id, uid, dto); }
  @Delete('documents/:id') removeDoc(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.removeDoc(id, uid); }
  @Post('documents/:id/embed') embedDocument(@Param('id') id: string, @CurrentUser('id') uid: string) { return this.service.embedDocument(id, uid); }

  @Post('search') search(@CurrentUser('id') uid: string, @Body() dto: VectorSearchDto) { return this.service.search(uid, dto); }

  @Get('logs/index/:indexId') findLogsByIndex(@Param('indexId') id: string, @CurrentUser('id') uid: string) { return this.service.findLogsByIndex(id, uid); }
}
