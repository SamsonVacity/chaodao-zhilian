import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Character } from './entities/character.entity';
import { ProjectAccessService } from '../common/project-access.service';

@Injectable()
export class CharactersService {
  constructor(
    private readonly projectAccess: ProjectAccessService,
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
  ) {}

  async findAll(projectId: string, userId: string): Promise<Character[]> {
    await this.projectAccess.requireOwnership(projectId, userId);
    return this.characterRepo.find({
      where: { projectId },
      order: { createdAt: 'ASC' },
    });
  }

  async findOne(projectId: string, characterId: string, userId: string): Promise<Character> {
    await this.projectAccess.requireOwnership(projectId, userId);
    const character = await this.characterRepo.findOne({
      where: { id: characterId, projectId },
    });
    if (!character) throw new NotFoundException('人物不存在');
    return character;
  }

  async create(projectId: string, userId: string, data: Partial<Character>): Promise<Character> {
    await this.projectAccess.requireOwnership(projectId, userId);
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
