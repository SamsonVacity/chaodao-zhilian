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
import { PromptsService } from './prompts.service';
import { CreatePromptTemplateDto } from './dto/create-template.dto';
import { UpdatePromptTemplateDto } from './dto/update-template.dto';
import { CreatePromptNodeDto } from './dto/create-node.dto';
import { UpdatePromptNodeDto } from './dto/update-node.dto';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';

@Controller('prompts')
@UseGuards(JwtAuthGuard)
export class PromptsController {
  constructor(private readonly promptsService: PromptsService) {}

  // ========== Templates ==========

  @Get('templates')
  async findAllTemplates() {
    return this.promptsService.findAllTemplates();
  }

  @Get('templates/:id')
  async findOneTemplate(@Param('id') id: string) {
    return this.promptsService.findOneTemplate(id);
  }

  @Post('templates')
  async createTemplate(@Body() dto: CreatePromptTemplateDto) {
    return this.promptsService.createTemplate(dto);
  }

  @Patch('templates/:id')
  async updateTemplate(
    @Param('id') id: string,
    @Body() dto: UpdatePromptTemplateDto,
  ) {
    return this.promptsService.updateTemplate(id, dto);
  }

  @Delete('templates/:id')
  async removeTemplate(@Param('id') id: string) {
    await this.promptsService.removeTemplate(id);
    return { message: 'Prompt template deleted successfully' };
  }

  // ========== Nodes ==========

  @Get('nodes/by-template/:templateId')
  async findNodesByTemplate(@Param('templateId') templateId: string) {
    return this.promptsService.findNodesByTemplate(templateId);
  }

  @Get('nodes/:id')
  async findOneNode(@Param('id') id: string) {
    return this.promptsService.findOneNode(id);
  }

  @Post('nodes')
  async createNode(@Body() dto: CreatePromptNodeDto) {
    return this.promptsService.createNode(dto);
  }

  @Patch('nodes/:id')
  async updateNode(
    @Param('id') id: string,
    @Body() dto: UpdatePromptNodeDto,
  ) {
    return this.promptsService.updateNode(id, dto);
  }

  @Delete('nodes/:id')
  async removeNode(@Param('id') id: string) {
    await this.promptsService.removeNode(id);
    return { message: 'Prompt node deleted successfully' };
  }

  // ========== Versions ==========

  @Get('nodes/:nodeId/versions')
  async findVersionsByNode(@Param('nodeId') nodeId: string) {
    return this.promptsService.findVersionsByNode(nodeId);
  }

  @Post('nodes/:nodeId/versions')
  async createVersion(
    @Param('nodeId') nodeId: string,
    @Body() data: any,
  ) {
    return this.promptsService.createVersion(nodeId, data);
  }

  @Delete('versions/:id')
  async deleteVersion(@Param('id') id: string) {
    await this.promptsService.deleteVersion(id);
    return { message: 'Prompt version deleted successfully' };
  }

  // ========== Workflows ==========

  @Get('workflows')
  async findAllWorkflows() {
    return this.promptsService.findAllWorkflows();
  }

  @Get('workflows/:id')
  async findOneWorkflow(@Param('id') id: string) {
    return this.promptsService.findOneWorkflow(id);
  }

  @Post('workflows')
  async createWorkflow(@Body() data: any) {
    return this.promptsService.createWorkflow(data);
  }

  @Patch('workflows/:id')
  async updateWorkflow(
    @Param('id') id: string,
    @Body() data: any,
  ) {
    return this.promptsService.updateWorkflow(id, data);
  }

  @Delete('workflows/:id')
  async removeWorkflow(@Param('id') id: string) {
    await this.promptsService.removeWorkflow(id);
    return { message: 'Prompt workflow deleted successfully' };
  }

  // ========== Bindings ==========

  @Get('workflows/:workflowId/bindings')
  async findBindingsByWorkflow(@Param('workflowId') workflowId: string) {
    return this.promptsService.findBindingsByWorkflow(workflowId);
  }

  @Post('bindings')
  async createBinding(@Body() data: any) {
    return this.promptsService.createBinding(data);
  }

  @Patch('bindings/:id')
  async updateBinding(
    @Param('id') id: string,
    @Body() data: any,
  ) {
    return this.promptsService.updateBinding(id, data);
  }

  @Delete('bindings/:id')
  async removeBinding(@Param('id') id: string) {
    await this.promptsService.removeBinding(id);
    return { message: 'Prompt binding deleted successfully' };
  }
}
