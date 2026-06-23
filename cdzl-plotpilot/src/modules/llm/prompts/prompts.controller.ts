import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
} from '@nestjs/common';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { PromptsService } from './prompts.service';
import { CreatePromptTemplateDto } from './dto/create-template.dto';
import { UpdatePromptTemplateDto } from './dto/update-template.dto';
import { CreatePromptNodeDto } from './dto/create-node.dto';
import { UpdatePromptNodeDto } from './dto/update-node.dto';

@Controller('prompts')
export class PromptsController {
  constructor(private readonly promptsService: PromptsService) {}

  // ========== Templates ==========

  @Get('templates')
  async findAllTemplates(@CurrentUser('id') uid: string) {
    return this.promptsService.findAllTemplates(uid);
  }

  @Get('templates/:id')
  async findOneTemplate(@Param('id') id: string, @CurrentUser('id') uid: string) {
    return this.promptsService.findOneTemplate(uid, id);
  }

  @Post('templates')
  async createTemplate(@Body() dto: CreatePromptTemplateDto, @CurrentUser('id') uid: string) {
    return this.promptsService.createTemplate(uid, dto);
  }

  @Patch('templates/:id')
  async updateTemplate(
    @Param('id') id: string,
    @Body() dto: UpdatePromptTemplateDto,
    @CurrentUser('id') uid: string,
  ) {
    return this.promptsService.updateTemplate(uid, id, dto);
  }

  @Delete('templates/:id')
  async removeTemplate(@Param('id') id: string, @CurrentUser('id') uid: string) {
    await this.promptsService.removeTemplate(uid, id);
    return { message: 'Prompt template deleted successfully' };
  }

  // ========== Nodes ==========

  @Get('nodes/by-template/:templateId')
  async findNodesByTemplate(@Param('templateId') templateId: string, @CurrentUser('id') uid: string) {
    return this.promptsService.findNodesByTemplate(uid, templateId);
  }

  @Get('nodes/:id')
  async findOneNode(@Param('id') id: string, @CurrentUser('id') uid: string) {
    return this.promptsService.findOneNode(uid, id);
  }

  @Post('nodes')
  async createNode(@Body() dto: CreatePromptNodeDto, @CurrentUser('id') uid: string) {
    return this.promptsService.createNode(uid, dto);
  }

  @Patch('nodes/:id')
  async updateNode(
    @Param('id') id: string,
    @Body() dto: UpdatePromptNodeDto,
    @CurrentUser('id') uid: string,
  ) {
    return this.promptsService.updateNode(uid, id, dto);
  }

  @Delete('nodes/:id')
  async removeNode(@Param('id') id: string, @CurrentUser('id') uid: string) {
    await this.promptsService.removeNode(uid, id);
    return { message: 'Prompt node deleted successfully' };
  }

  // ========== Versions ==========

  @Get('nodes/:nodeId/versions')
  async findVersionsByNode(@Param('nodeId') nodeId: string, @CurrentUser('id') uid: string) {
    return this.promptsService.findVersionsByNode(uid, nodeId);
  }

  @Post('nodes/:nodeId/versions')
  async createVersion(
    @Param('nodeId') nodeId: string,
    @Body() data: any,
    @CurrentUser('id') uid: string,
  ) {
    return this.promptsService.createVersion(uid, nodeId, data);
  }

  @Delete('versions/:id')
  async deleteVersion(@Param('id') id: string, @CurrentUser('id') uid: string) {
    await this.promptsService.deleteVersion(uid, id);
    return { message: 'Prompt version deleted successfully' };
  }

  // ========== Workflows ==========

  @Get('workflows')
  async findAllWorkflows(@CurrentUser('id') uid: string) {
    return this.promptsService.findAllWorkflows(uid);
  }

  @Get('workflows/:id')
  async findOneWorkflow(@Param('id') id: string, @CurrentUser('id') uid: string) {
    return this.promptsService.findOneWorkflow(uid, id);
  }

  @Post('workflows')
  async createWorkflow(@Body() data: any, @CurrentUser('id') uid: string) {
    return this.promptsService.createWorkflow(uid, data);
  }

  @Patch('workflows/:id')
  async updateWorkflow(
    @Param('id') id: string,
    @Body() data: any,
    @CurrentUser('id') uid: string,
  ) {
    return this.promptsService.updateWorkflow(uid, id, data);
  }

  @Delete('workflows/:id')
  async removeWorkflow(@Param('id') id: string, @CurrentUser('id') uid: string) {
    await this.promptsService.removeWorkflow(uid, id);
    return { message: 'Prompt workflow deleted successfully' };
  }

  // ========== Bindings ==========

  @Get('workflows/:workflowId/bindings')
  async findBindingsByWorkflow(@Param('workflowId') workflowId: string, @CurrentUser('id') uid: string) {
    return this.promptsService.findBindingsByWorkflow(uid, workflowId);
  }

  @Post('bindings')
  async createBinding(@Body() data: any, @CurrentUser('id') uid: string) {
    return this.promptsService.createBinding(uid, data);
  }

  @Patch('bindings/:id')
  async updateBinding(
    @Param('id') id: string,
    @Body() data: any,
    @CurrentUser('id') uid: string,
  ) {
    return this.promptsService.updateBinding(uid, id, data);
  }

  @Delete('bindings/:id')
  async removeBinding(@Param('id') id: string, @CurrentUser('id') uid: string) {
    await this.promptsService.removeBinding(uid, id);
    return { message: 'Prompt binding deleted successfully' };
  }
}
