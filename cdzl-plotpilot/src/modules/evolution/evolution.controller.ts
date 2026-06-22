import {
  Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { EvolutionService } from './evolution.service';
import { CreateEvolutionDto, UpdateEvolutionDto, CreateEvolutionNodeDto } from './dto/create-evolution.dto';

@Controller('evolutions')
@UseGuards(JwtAuthGuard)
export class EvolutionController {
  constructor(private readonly evolutionService: EvolutionService) {}

  @Get()
  findAll(@Query('novelId') novelId: string) {
    return this.evolutionService.findAll(novelId);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.evolutionService.findOne(id);
  }

  @Post()
  create(@Body() dto: CreateEvolutionDto) {
    return this.evolutionService.create(dto);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: UpdateEvolutionDto) {
    return this.evolutionService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.evolutionService.remove(id);
  }

  @Post(':id/branch')
  forkBranch(@Param('id') id: string, @Body() dto: CreateEvolutionDto) {
    return this.evolutionService.forkBranch(id, dto);
  }

  @Post(':id/activate')
  activateBranch(@Param('id') id: string) {
    return this.evolutionService.activateBranch(id);
  }

  @Post(':id/nodes')
  addNode(@Param('id') id: string, @Body() dto: CreateEvolutionNodeDto) {
    return this.evolutionService.addNode(id, dto);
  }

  @Get(':id/nodes')
  listNodes(@Param('id') id: string) {
    return this.evolutionService.listNodes(id);
  }

  @Get(':id/tree')
  getTree(@Param('id') id: string) {
    return this.evolutionService.getTree(id);
  }
}
