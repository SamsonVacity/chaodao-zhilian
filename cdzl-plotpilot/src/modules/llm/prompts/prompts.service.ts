import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PromptTemplate } from '../entities/prompt-template.entity';
import { PromptNode } from '../entities/prompt-node.entity';
import { PromptVersion } from '../entities/prompt-version.entity';
import { PromptWorkflow } from '../entities/prompt-workflow.entity';
import { PromptBinding } from '../entities/prompt-binding.entity';
import { CreatePromptTemplateDto } from './dto/create-template.dto';
import { UpdatePromptTemplateDto } from './dto/update-template.dto';
import { CreatePromptNodeDto } from './dto/create-node.dto';
import { UpdatePromptNodeDto } from './dto/update-node.dto';

@Injectable()
export class PromptsService {
  constructor(
    @InjectRepository(PromptTemplate)
    private readonly templateRepository: Repository<PromptTemplate>,
    @InjectRepository(PromptNode)
    private readonly nodeRepository: Repository<PromptNode>,
    @InjectRepository(PromptVersion)
    private readonly versionRepository: Repository<PromptVersion>,
    @InjectRepository(PromptWorkflow)
    private readonly workflowRepository: Repository<PromptWorkflow>,
    @InjectRepository(PromptBinding)
    private readonly bindingRepository: Repository<PromptBinding>,
  ) {}

  // ========== Templates ==========

  async findAllTemplates(): Promise<PromptTemplate[]> {
    return this.templateRepository.find({
      order: { updatedAt: 'DESC' },
    });
  }

  async findOneTemplate(id: string): Promise<PromptTemplate> {
    const template = await this.templateRepository.findOne({ where: { id } });
    if (!template) {
      throw new NotFoundException(`Prompt template with id ${id} not found`);
    }
    return template;
  }

  async createTemplate(dto: CreatePromptTemplateDto): Promise<PromptTemplate> {
    const template = this.templateRepository.create(dto);
    return this.templateRepository.save(template);
  }

  async updateTemplate(id: string, dto: UpdatePromptTemplateDto): Promise<PromptTemplate> {
    const template = await this.findOneTemplate(id);
    Object.assign(template, dto);
    return this.templateRepository.save(template);
  }

  async removeTemplate(id: string): Promise<void> {
    const template = await this.findOneTemplate(id);
    await this.templateRepository.remove(template);
  }

  // ========== Nodes ==========

  async findNodesByTemplate(templateId: string): Promise<PromptNode[]> {
    await this.findOneTemplate(templateId);
    return this.nodeRepository.find({
      where: { templateId },
      order: { sortOrder: 'ASC' },
    });
  }

  async findOneNode(id: string): Promise<PromptNode> {
    const node = await this.nodeRepository.findOne({ where: { id }, relations: ['template'] });
    if (!node) {
      throw new NotFoundException(`Prompt node with id ${id} not found`);
    }
    return node;
  }

  async createNode(dto: CreatePromptNodeDto): Promise<PromptNode> {
    await this.findOneTemplate(dto.templateId);
    const node = this.nodeRepository.create(dto);
    return this.nodeRepository.save(node);
  }

  async updateNode(id: string, dto: UpdatePromptNodeDto): Promise<PromptNode> {
    const node = await this.findOneNode(id);
    if (dto.templateId && dto.templateId !== node.templateId) {
      await this.findOneTemplate(dto.templateId);
    }
    Object.assign(node, dto);
    return this.nodeRepository.save(node);
  }

  async removeNode(id: string): Promise<void> {
    const node = await this.findOneNode(id);
    await this.nodeRepository.remove(node);
  }

  // ========== Versions ==========

  async findVersionsByNode(nodeId: string): Promise<PromptVersion[]> {
    await this.findOneNode(nodeId);
    return this.versionRepository.find({
      where: { nodeId },
      order: { versionNumber: 'DESC' },
    });
  }

  async createVersion(
    nodeId: string,
    data: { systemPrompt?: string; userTemplate?: string; changeSummary?: string; createdBy?: string },
  ): Promise<PromptVersion> {
    await this.findOneNode(nodeId);
    const lastVersion = await this.versionRepository.findOne({
      where: { nodeId },
      order: { versionNumber: 'DESC' },
    });
    const versionNumber = (lastVersion?.versionNumber ?? 0) + 1;

    const version = this.versionRepository.create({
      nodeId,
      versionNumber,
      systemPrompt: data.systemPrompt ?? '',
      userTemplate: data.userTemplate ?? '',
      changeSummary: data.changeSummary ?? '',
      createdBy: data.createdBy ?? 'system',
    });
    return this.versionRepository.save(version);
  }

  async deleteVersion(id: string): Promise<void> {
    const version = await this.versionRepository.findOne({ where: { id } });
    if (!version) {
      throw new NotFoundException(`Prompt version with id ${id} not found`);
    }
    await this.versionRepository.remove(version);
  }

  // ========== Workflows ==========

  async findAllWorkflows(): Promise<PromptWorkflow[]> {
    return this.workflowRepository.find({ order: { sortOrder: 'ASC' } });
  }

  async findOneWorkflow(id: string): Promise<PromptWorkflow> {
    const workflow = await this.workflowRepository.findOne({ where: { id } });
    if (!workflow) {
      throw new NotFoundException(`Prompt workflow with id ${id} not found`);
    }
    return workflow;
  }

  async createWorkflow(data: Partial<PromptWorkflow>): Promise<PromptWorkflow> {
    const workflow = this.workflowRepository.create(data);
    return this.workflowRepository.save(workflow);
  }

  async updateWorkflow(id: string, data: Partial<PromptWorkflow>): Promise<PromptWorkflow> {
    const workflow = await this.findOneWorkflow(id);
    Object.assign(workflow, data);
    return this.workflowRepository.save(workflow);
  }

  async removeWorkflow(id: string): Promise<void> {
    const workflow = await this.findOneWorkflow(id);
    await this.workflowRepository.remove(workflow);
  }

  // ========== Bindings ==========

  async findBindingsByWorkflow(workflowId: string): Promise<PromptBinding[]> {
    await this.findOneWorkflow(workflowId);
    return this.bindingRepository.find({
      where: { workflowId },
      order: { priority: 'ASC' },
    });
  }

  async createBinding(data: Partial<PromptBinding>): Promise<PromptBinding> {
    if (data.workflowId) {
      await this.findOneWorkflow(data.workflowId);
    }
    const binding = this.bindingRepository.create(data);
    return this.bindingRepository.save(binding);
  }

  async updateBinding(id: string, data: Partial<PromptBinding>): Promise<PromptBinding> {
    const binding = await this.bindingRepository.findOne({ where: { id } });
    if (!binding) {
      throw new NotFoundException(`Prompt binding with id ${id} not found`);
    }
    if (data.workflowId && data.workflowId !== binding.workflowId) {
      await this.findOneWorkflow(data.workflowId);
    }
    Object.assign(binding, data);
    return this.bindingRepository.save(binding);
  }

  async removeBinding(id: string): Promise<void> {
    const binding = await this.bindingRepository.findOne({ where: { id } });
    if (!binding) {
      throw new NotFoundException(`Prompt binding with id ${id} not found`);
    }
    await this.bindingRepository.remove(binding);
  }
}
