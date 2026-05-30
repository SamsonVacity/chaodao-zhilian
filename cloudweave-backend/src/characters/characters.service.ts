import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Character } from './entities/character.entity';
import { Project } from '../projects/entities/project.entity';

@Injectable()
export class CharactersService {
  constructor(
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
  ) {}

  private async validateProject(projectId: string, userId: string): Promise<Project> {
    const project = await this.projectRepo.findOne({ where: { id: projectId } });
    if (!project) throw new NotFoundException('项目不存在');
    if (project.userId !== userId) throw new ForbiddenException('无权访问该项目');
    return project;
  }

  async findAll(projectId: string, userId: string): Promise<Character[]> {
    await this.validateProject(projectId, userId);
    return this.characterRepo.find({
      where: { projectId },
      order: { createdAt: 'ASC' },
    });
  }

  async findOne(projectId: string, characterId: string, userId: string): Promise<Character> {
    await this.validateProject(projectId, userId);
    const character = await this.characterRepo.findOne({
      where: { id: characterId, projectId },
    });
    if (!character) throw new NotFoundException('人物不存在');
    return character;
  }

  async create(projectId: string, userId: string, data: Partial<Character>): Promise<Character> {
    await this.validateProject(projectId, userId);
    const character = this.characterRepo.create({ ...data, projectId });
    return this.characterRepo.save(character);
  }

  async update(projectId: string, characterId: string, userId: string, data: Partial<Character>): Promise<Character> {
    const character = await this.findOne(projectId, characterId, userId);
    Object.assign(character, data);
    return this.characterRepo.save(character);
  }

  async delete(projectId: string, characterId: string, userId: string): Promise<void> {
    await this.findOne(projectId, characterId, userId);
    await this.characterRepo.delete(characterId);
  }
}
