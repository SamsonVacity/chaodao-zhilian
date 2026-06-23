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

  async findAllTemplates(userId: string): Promise<PromptTemplate[]> {
    return this.templateRepository.find({
      where: { userId },
      order: { updatedAt: 'DESC' },
    });
  }

  async findOneTemplate(userId: string, id: string): Promise<PromptTemplate> {
    const template = await this.templateRepository.findOne({ where: { userId, id } });
    if (!template) {
      throw new NotFoundException(`Prompt template with id ${id} not found`);
    }
    return template;
  }

  async createTemplate(userId: string, dto: CreatePromptTemplateDto): Promise<PromptTemplate> {
    const template = this.templateRepository.create({ ...dto, userId });
    return this.templateRepository.save(template);
  }

  async updateTemplate(userId: string, id: string, dto: UpdatePromptTemplateDto): Promise<PromptTemplate> {
    const template = await this.findOneTemplate(userId, id);
    Object.assign(template, dto);
    return this.templateRepository.save(template);
  }

  async removeTemplate(userId: string, id: string): Promise<void> {
    const template = await this.findOneTemplate(userId, id);
    await this.templateRepository.remove(template);
  }

  // ========== Nodes ==========

  async findNodesByTemplate(userId: string, templateId: string): Promise<PromptNode[]> {
    await this.findOneTemplate(userId, templateId);
    return this.nodeRepository.find({
      where: { userId, templateId },
      order: { sortOrder: 'ASC' },
    });
  }

  async findOneNode(userId: string, id: string): Promise<PromptNode> {
    const node = await this.nodeRepository.findOne({ where: { userId, id }, relations: ['template'] });
    if (!node) {
      throw new NotFoundException(`Prompt node with id ${id} not found`);
    }
    return node;
  }

  async createNode(userId: string, dto: CreatePromptNodeDto): Promise<PromptNode> {
    await this.findOneTemplate(userId, dto.templateId);
    const node = this.nodeRepository.create({ ...dto, userId });
    return this.nodeRepository.save(node);
  }

  async updateNode(userId: string, id: string, dto: UpdatePromptNodeDto): Promise<PromptNode> {
    const node = await this.findOneNode(userId, id);
    if (dto.templateId && dto.templateId !== node.templateId) {
      await this.findOneTemplate(userId, dto.templateId);
    }
    Object.assign(node, dto);
    return this.nodeRepository.save(node);
  }

  async removeNode(userId: string, id: string): Promise<void> {
    const node = await this.findOneNode(userId, id);
    await this.nodeRepository.remove(node);
  }

  // ========== Versions ==========

  async findVersionsByNode(userId: string, nodeId: string): Promise<PromptVersion[]> {
    await this.findOneNode(userId, nodeId);
    return this.versionRepository.find({
      where: { userId, nodeId },
      order: { versionNumber: 'DESC' },
    });
  }

  async createVersion(
    userId: string,
    nodeId: string,
    data: { systemPrompt?: string; userTemplate?: string; changeSummary?: string; createdBy?: string },
  ): Promise<PromptVersion> {
    await this.findOneNode(userId, nodeId);
    const lastVersion = await this.versionRepository.findOne({
      where: { userId, nodeId },
      order: { versionNumber: 'DESC' },
    });
    const versionNumber = (lastVersion?.versionNumber ?? 0) + 1;

    const version = this.versionRepository.create({
      userId,
      nodeId,
      versionNumber,
      systemPrompt: data.systemPrompt ?? '',
      userTemplate: data.userTemplate ?? '',
      changeSummary: data.changeSummary ?? '',
      createdBy: data.createdBy ?? 'system',
    });
    return this.versionRepository.save(version);
  }

  async deleteVersion(userId: string, id: string): Promise<void> {
    const version = await this.versionRepository.findOne({ where: { userId, id } });
    if (!version) {
      throw new NotFoundException(`Prompt version with id ${id} not found`);
    }
    await this.versionRepository.remove(version);
  }

  // ========== Workflows ==========

  async findAllWorkflows(userId: string): Promise<PromptWorkflow[]> {
    return this.workflowRepository.find({ where: { userId }, order: { sortOrder: 'ASC' } });
  }

  async findOneWorkflow(userId: string, id: string): Promise<PromptWorkflow> {
    const workflow = await this.workflowRepository.findOne({ where: { userId, id } });
    if (!workflow) {
      throw new NotFoundException(`Prompt workflow with id ${id} not found`);
    }
    return workflow;
  }

  async createWorkflow(userId: string, data: Partial<PromptWorkflow>): Promise<PromptWorkflow> {
    const workflow = this.workflowRepository.create({ ...data, userId });
    return this.workflowRepository.save(workflow);
  }

  async updateWorkflow(userId: string, id: string, data: Partial<PromptWorkflow>): Promise<PromptWorkflow> {
    const workflow = await this.findOneWorkflow(userId, id);
    Object.assign(workflow, data);
    return this.workflowRepository.save(workflow);
  }

  async removeWorkflow(userId: string, id: string): Promise<void> {
    const workflow = await this.findOneWorkflow(userId, id);
    await this.workflowRepository.remove(workflow);
  }

  // ========== Bindings ==========

  async findBindingsByWorkflow(userId: string, workflowId: string): Promise<PromptBinding[]> {
    await this.findOneWorkflow(userId, workflowId);
    return this.bindingRepository.find({
      where: { userId, workflowId },
      order: { priority: 'ASC' },
    });
  }

  async createBinding(userId: string, data: Partial<PromptBinding>): Promise<PromptBinding> {
    if (data.workflowId) {
      await this.findOneWorkflow(userId, data.workflowId);
    }
    const binding = this.bindingRepository.create({ ...data, userId });
    return this.bindingRepository.save(binding);
  }

  async updateBinding(userId: string, id: string, data: Partial<PromptBinding>): Promise<PromptBinding> {
    const binding = await this.bindingRepository.findOne({ where: { userId, id } });
    if (!binding) {
      throw new NotFoundException(`Prompt binding with id ${id} not found`);
    }
    if (data.workflowId && data.workflowId !== binding.workflowId) {
      await this.findOneWorkflow(userId, data.workflowId);
    }
    Object.assign(binding, data);
    return this.bindingRepository.save(binding);
  }

  async removeBinding(userId: string, id: string): Promise<void> {
    const binding = await this.bindingRepository.findOne({ where: { userId, id } });
    if (!binding) {
      throw new NotFoundException(`Prompt binding with id ${id} not found`);
    }
    await this.bindingRepository.remove(binding);
  }
}
