import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { StructureService } from './structure.service';
import { CreateStructureNodeDto } from './dto/create-structure-node.dto';
import { UpdateStructureNodeDto } from './dto/update-structure-node.dto';
import { ReorderNodesDto } from './dto/reorder-nodes.dto';

@Controller('api/v1/novels/:novelId/structure')
@UseGuards(JwtAuthGuard)
export class StructureController {
  constructor(private readonly structureService: StructureService) {}

  @Get('tree')
  getTree(@Param('novelId') novelId: string) {
    return this.structureService.getTree(novelId);
  }

  @Post('nodes')
  createNode(@Body() dto: CreateStructureNodeDto) {
    return this.structureService.createNode(dto);
  }

  @Patch('nodes/:nodeId')
  updateNode(
    @Param('nodeId') nodeId: string,
    @Body() dto: UpdateStructureNodeDto,
  ) {
    return this.structureService.updateNode(nodeId, dto);
  }

  @Delete('nodes/:nodeId')
  deleteNode(@Param('nodeId') nodeId: string) {
    return this.structureService.deleteNode(nodeId);
  }

  @Patch('nodes/reorder')
  reorderNodes(@Body() dto: ReorderNodesDto) {
    return this.structureService.reorderNodes(dto);
  }
}
