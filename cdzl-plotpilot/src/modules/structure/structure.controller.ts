import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { StructureService } from './structure.service';
import { CreateStructureNodeDto } from './dto/create-structure-node.dto';
import { UpdateStructureNodeDto } from './dto/update-structure-node.dto';
import { ReorderNodesDto } from './dto/reorder-nodes.dto';

@Controller('novels/:novelId/structure')
export class StructureController {
  constructor(private readonly structureService: StructureService) {}

  @Get('tree')
  getTree(@Param('novelId') novelId: string, @CurrentUser('id') uid: string) {
    return this.structureService.getTree(uid, novelId);
  }

  @Post('nodes')
  createNode(@CurrentUser('id') uid: string, @Body() dto: CreateStructureNodeDto) {
    return this.structureService.createNode(uid, dto);
  }

  @Patch('nodes/:nodeId')
  updateNode(
    @CurrentUser('id') uid: string,
    @Param('nodeId') nodeId: string,
    @Body() dto: UpdateStructureNodeDto,
  ) {
    return this.structureService.updateNode(uid, nodeId, dto);
  }

  @Delete('nodes/:nodeId')
  deleteNode(@CurrentUser('id') uid: string, @Param('nodeId') nodeId: string) {
    return this.structureService.deleteNode(uid, nodeId);
  }

  @Patch('nodes/reorder')
  reorderNodes(@CurrentUser('id') uid: string, @Body() dto: ReorderNodesDto) {
    return this.structureService.reorderNodes(uid, dto);
  }
}
