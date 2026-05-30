import { Injectable, NotFoundException, ForbiddenException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Chapter } from './entities/chapter.entity';
import { Project } from '../projects/entities/project.entity';

@Injectable()
export class ChaptersService {
  constructor(
    @InjectRepository(Chapter)
    private readonly chapterRepo: Repository<Chapter>,
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
  ) {}

  /** 验证项目存在且属于当前用户 */
  private async validateProject(projectId: string, userId: string): Promise<Project> {
    const project = await this.projectRepo.findOne({ where: { id: projectId } });
    if (!project) throw new NotFoundException('项目不存在');
    if (project.userId !== userId) throw new ForbiddenException('无权访问该项目');
    return project;
  }

  async findAll(projectId: string, userId: string): Promise<Chapter[]> {
    await this.validateProject(projectId, userId);
    return this.chapterRepo.find({
      where: { projectId },
      order: { chapterNumber: 'ASC' },
    });
  }

  async findOne(projectId: string, chapterId: string, userId: string): Promise<Chapter> {
    await this.validateProject(projectId, userId);
    const chapter = await this.chapterRepo.findOne({
      where: { id: chapterId, projectId },
    });
    if (!chapter) throw new NotFoundException('章节不存在');
    return chapter;
  }

  async create(projectId: string, userId: string, data: {
    chapterNumber: number;
    title?: string;
    content?: string;
  }): Promise<Chapter> {
    await this.validateProject(projectId, userId);

    // 检查章节序号是否重复
    const existing = await this.chapterRepo.findOne({
      where: { projectId, chapterNumber: data.chapterNumber },
    });
    if (existing) throw new ConflictException(`章节 ${data.chapterNumber} 已存在`);

    const chapter = this.chapterRepo.create({
      projectId,
      chapterNumber: data.chapterNumber,
      title: data.title,
      content: data.content,
      wordCount: data.content ? this.countWords(data.content) : 0,
    });
    return this.chapterRepo.save(chapter);
  }

  async update(projectId: string, chapterId: string, userId: string, data: {
    chapterNumber?: number;
    title?: string;
    content?: string;
    status?: string;
  }): Promise<Chapter> {
    const chapter = await this.findOne(projectId, chapterId, userId);

    if (data.chapterNumber !== undefined && data.chapterNumber !== chapter.chapterNumber) {
      const existing = await this.chapterRepo.findOne({
        where: { projectId, chapterNumber: data.chapterNumber },
      });
      if (existing) throw new ConflictException(`章节 ${data.chapterNumber} 已存在`);
      chapter.chapterNumber = data.chapterNumber;
    }

    if (data.title !== undefined) chapter.title = data.title;
    if (data.content !== undefined) {
      chapter.content = data.content;
      chapter.wordCount = this.countWords(data.content);
    }
    if (data.status !== undefined) chapter.status = data.status;

    return this.chapterRepo.save(chapter);
  }

  async delete(projectId: string, chapterId: string, userId: string): Promise<void> {
    await this.findOne(projectId, chapterId, userId);
    await this.chapterRepo.delete(chapterId);
  }

  /** 中文字按字计数，英文按词计数 */
  private countWords(text: string): number {
    if (!text) return 0;
    const chinese = (text.match(/[\u4e00-\u9fff]/g) || []).length;
    const english = text.replace(/[\u4e00-\u9fff]/g, ' ').trim().split(/\s+/).filter(w => w.length > 0).length;
    return chinese + english;
  }
}
