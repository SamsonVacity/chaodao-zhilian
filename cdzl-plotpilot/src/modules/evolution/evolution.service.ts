import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Evolution } from './entities/evolution.entity';
import { EvolutionNode } from './entities/evolution-node.entity';
import { Novel } from '../novels/entities/novel.entity';
import { CreateEvolutionDto, UpdateEvolutionDto, CreateEvolutionNodeDto } from './dto/create-evolution.dto';

@Injectable()
export class EvolutionService {
  constructor(
    @InjectRepository(Evolution) private evolutionRepo: Repository<Evolution>,
    @InjectRepository(EvolutionNode) private nodeRepo: Repository<EvolutionNode>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  private async findEvolutionOrFail(id: string) {
    const entity = await this.evolutionRepo.findOne({
      where: { id },
      relations: ['parentBranch', 'rootBranch'],
    });
    if (!entity) throw new NotFoundException('Evolution branch not found');
    return entity;
  }

  // ---- Evolutions CRUD ----

  async findAll(novelId: string) {
    return this.evolutionRepo.find({
      where: { novelId },
      relations: ['parentBranch', 'rootBranch'],
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(id: string) {
    return this.findEvolutionOrFail(id);
  }

  async create(dto: CreateEvolutionDto) {
    await this.checkNovel(dto.novelId);

    // Deactivate all other active branches for this novel when creating a new root branch
    if (!dto.parentBranchId) {
      await this.evolutionRepo.update(
        { novelId: dto.novelId, isActive: true },
        { isActive: false },
      );
    }

    const entity = this.evolutionRepo.create({
      ...dto,
      isActive: true,
      rootBranchId: dto.parentBranchId ? undefined : undefined, // will be set after save
    });

    const saved = await this.evolutionRepo.save(entity);

    // Set root_branch_id: if this is a root branch, it's itself; otherwise inherit from parent
    if (!dto.parentBranchId) {
      saved.rootBranchId = saved.id;
      await this.evolutionRepo.save(saved);
    } else {
      const parent = await this.findEvolutionOrFail(dto.parentBranchId);
      saved.rootBranchId = parent.rootBranchId || parent.id;
      await this.evolutionRepo.save(saved);
    }

    return this.findEvolutionOrFail(saved.id);
  }

  async update(id: string, dto: UpdateEvolutionDto) {
    const entity = await this.findEvolutionOrFail(id);
    Object.assign(entity, dto);
    return this.evolutionRepo.save(entity);
  }

  async remove(id: string) {
    const entity = await this.findEvolutionOrFail(id);
    return this.evolutionRepo.remove(entity);
  }

  // ---- Branching ----

  async forkBranch(evolutionId: string, dto: CreateEvolutionDto) {
    const parent = await this.findEvolutionOrFail(evolutionId);

    // Create snapshot of current state
    const snapshot = {
      forkedFrom: evolutionId,
      forkedFromName: parent.name,
      forkedAt: new Date().toISOString(),
      branchType: parent.branchType,
      ...(dto.branchSnapshot || {}),
    };

    // Deactivate parent's active status
    await this.evolutionRepo.update(evolutionId, { isActive: false });

    const newBranch = this.evolutionRepo.create({
      novelId: parent.novelId,
      name: dto.name || `${parent.name} (Fork)`,
      description: dto.description || `Forked from "${parent.name}"`,
      branchType: dto.branchType || parent.branchType,
      parentBranchId: evolutionId,
      rootBranchId: parent.rootBranchId || parent.id,
      divergencePoint: dto.divergencePoint || 'Fork point',
      branchSnapshot: snapshot,
      isActive: true,
    });

    const saved = await this.evolutionRepo.save(newBranch);
    return this.findEvolutionOrFail(saved.id);
  }

  async activateBranch(id: string) {
    const branch = await this.findEvolutionOrFail(id);

    // Deactivate all branches in the same novel
    await this.evolutionRepo.update(
      { novelId: branch.novelId, isActive: true },
      { isActive: false },
    );

    branch.isActive = true;
    return this.evolutionRepo.save(branch);
  }

  // ---- Evolution Nodes ----

  async addNode(evolutionId: string, dto: CreateEvolutionNodeDto) {
    const evolution = await this.findEvolutionOrFail(evolutionId);
    const node = this.nodeRepo.create({
      ...dto,
      evolutionId,
      orderIndex: dto.orderIndex || 0,
    });
    return this.nodeRepo.save(node);
  }

  async listNodes(evolutionId: string) {
    await this.findEvolutionOrFail(evolutionId);
    return this.nodeRepo.find({
      where: { evolutionId },
      relations: ['parentNode', 'chapter'],
      order: { orderIndex: 'ASC', createdAt: 'ASC' },
    });
  }

  async getTree(evolutionId: string) {
    const evolution = await this.findEvolutionOrFail(evolutionId);
    const nodes = await this.nodeRepo.find({
      where: { evolutionId },
      relations: ['parentNode', 'chapter'],
      order: { orderIndex: 'ASC', createdAt: 'ASC' },
    });

    // Build tree structure
    const nodeMap = new Map<string, any>();
    const roots: any[] = [];

    nodes.forEach((n) => {
      nodeMap.set(n.id, {
        id: n.id,
        nodeType: n.nodeType,
        title: n.title,
        description: n.description,
        changes: n.changes,
        chapterId: n.chapterId,
        orderIndex: n.orderIndex,
        createdAt: n.createdAt,
        children: [],
      });
    });

    nodes.forEach((n) => {
      const mapped = nodeMap.get(n.id);
      if (n.parentNodeId && nodeMap.has(n.parentNodeId)) {
        nodeMap.get(n.parentNodeId).children.push(mapped);
      } else {
        roots.push(mapped);
      }
    });

    return {
      evolution: {
        id: evolution.id,
        name: evolution.name,
        branchType: evolution.branchType,
        isActive: evolution.isActive,
        divergencePoint: evolution.divergencePoint,
      },
      tree: roots,
      totalNodes: nodes.length,
    };
  }
}
