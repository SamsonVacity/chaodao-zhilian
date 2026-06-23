import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { StoryStructureNode } from './entities/story-structure-node.entity';
import { Novel } from '../novels/entities/novel.entity';
import { CreateStructureNodeDto } from './dto/create-structure-node.dto';
import { UpdateStructureNodeDto } from './dto/update-structure-node.dto';
import { ReorderNodesDto } from './dto/reorder-nodes.dto';

export interface TreeNode {
  id: string;
  parent_id: string | null;
  node_type: string;
  title: string;
  description: string | null;
  sort_order: number;
  chapter_number: number | null;
  status: string | null;
  children: TreeNode[];
}

@Injectable()
export class StructureService {
  private readonly logger = new Logger(StructureService.name);

  constructor(
    @InjectRepository(StoryStructureNode)
    private readonly nodeRepo: Repository<StoryStructureNode>,
    @InjectRepository(Novel)
    private readonly novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string, userId: string): Promise<void> {
    const novel = await this.novelRepo.findOneBy({ id: novelId, userId });
    if (!novel) throw new NotFoundException('Novel not found');
  }

  // ── Tree ───────────────────────────────────────────────────────────────────

  async getTree(userId: string, novelId: string): Promise<{ nodes: TreeNode[] }> {
    await this.checkNovel(novelId, userId);

    const flat = await this.nodeRepo.find({
      where: { novelId, userId },
      order: { sortOrder: 'ASC' },
    });

    return { nodes: this.buildTree(flat, null) };
  }

  private buildTree(
    flat: StoryStructureNode[],
    parentId: string | null,
  ): TreeNode[] {
    return flat
      .filter((node) => node.parentId === parentId)
      .map((node) => ({
        id: node.id,
        parent_id: node.parentId,
        node_type: node.nodeType,
        title: node.title,
        description: node.description,
        sort_order: node.sortOrder,
        chapter_number: node.chapterNumber,
        status: node.status,
        children: this.buildTree(flat, node.id),
      }));
  }

  // ── CRUD ───────────────────────────────────────────────────────────────────

  async createNode(userId: string, dto: CreateStructureNodeDto): Promise<StoryStructureNode> {
    await this.checkNovel(dto.novelId, userId);

    if (dto.parentId) {
      const parent = await this.nodeRepo.findOneBy({ id: dto.parentId, novelId: dto.novelId, userId });
      if (!parent) throw new NotFoundException('Parent node not found');
    }

    // Auto-assign sort_order if not provided
    if (dto.sortOrder === undefined) {
      const max = await this.nodeRepo
        .createQueryBuilder('n')
        .select('COALESCE(MAX(n.sortOrder), -1)', 'max')
        .where('n.novelId = :novelId', { novelId: dto.novelId })
        .andWhere('n.userId = :userId', { userId })
        .andWhere(
          dto.parentId
            ? 'n.parentId = :parentId'
            : 'n.parentId IS NULL',
          dto.parentId ? { parentId: dto.parentId } : {},
        )
        .getRawOne();
      dto.sortOrder = (max?.max ?? -1) + 1;
    }

    const node = this.nodeRepo.create({ ...dto, userId });
    return this.nodeRepo.save(node);
  }

  async updateNode(
    userId: string,
    nodeId: string,
    dto: UpdateStructureNodeDto,
  ): Promise<StoryStructureNode> {
    const node = await this.nodeRepo.findOneBy({ id: nodeId, userId });
    if (!node) throw new NotFoundException('Structure node not found');

    if (dto.parentId !== undefined) {
      if (dto.parentId === nodeId) {
        throw new NotFoundException('A node cannot be its own parent');
      }
      if (dto.parentId !== null) {
        const parent = await this.nodeRepo.findOneBy({ id: dto.parentId, novelId: node.novelId, userId });
        if (!parent) throw new NotFoundException('Parent node not found');
      }
    }

    Object.assign(node, dto);
    return this.nodeRepo.save(node);
  }

  async deleteNode(userId: string, nodeId: string): Promise<void> {
    const node = await this.nodeRepo.findOneBy({ id: nodeId, userId });
    if (!node) throw new NotFoundException('Structure node not found');

    // Collect all descendant IDs recursively
    const descendantIds = await this.collectDescendantIds(nodeId, node.novelId, userId);
    const allIds = [nodeId, ...descendantIds];

    await this.nodeRepo.delete({ id: In(allIds), userId });
  }

  private async collectDescendantIds(
    parentId: string,
    novelId: string,
    userId: string,
  ): Promise<string[]> {
    const children = await this.nodeRepo.find({
      where: { parentId, novelId, userId },
      select: ['id'],
    });

    const ids: string[] = [];
    for (const child of children) {
      ids.push(child.id);
      const grandChildren = await this.collectDescendantIds(child.id, novelId, userId);
      ids.push(...grandChildren);
    }
    return ids;
  }

  // ── Reorder ────────────────────────────────────────────────────────────────

  async reorderNodes(userId: string, dto: ReorderNodesDto): Promise<StoryStructureNode[]> {
    const ids = dto.updates.map((u) => u.id);
    const nodes = await this.nodeRepo.findBy({ id: In(ids), userId });

    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const updated: StoryStructureNode[] = [];

    for (const update of dto.updates) {
      const node = nodeMap.get(update.id);
      if (node) {
        node.sortOrder = update.sort_order;
        updated.push(node);
      }
    }

    return this.nodeRepo.save(updated);
  }
}
