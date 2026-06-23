import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LlmProfile } from '../entities/llm-profile.entity';
import { CreateLlmProfileDto } from './dto/create-profile.dto';
import { UpdateLlmProfileDto } from './dto/update-profile.dto';

@Injectable()
export class LlmProfilesService {
  constructor(
    @InjectRepository(LlmProfile)
    private readonly profileRepository: Repository<LlmProfile>,
  ) {}

  async findAll(userId: string): Promise<LlmProfile[]> {
    return this.profileRepository.find({
      where: { userId },
      order: { sortOrder: 'ASC', updatedAt: 'DESC' },
    });
  }

  async findOne(userId: string, id: string): Promise<LlmProfile> {
    const profile = await this.profileRepository.findOne({ where: { userId, id } });
    if (!profile) {
      throw new NotFoundException(`LLM profile with id ${id} not found`);
    }
    return profile;
  }

  async create(userId: string, dto: CreateLlmProfileDto): Promise<LlmProfile> {
    const profile = this.profileRepository.create({ ...dto, userId });
    return this.profileRepository.save(profile);
  }

  async update(userId: string, id: string, dto: UpdateLlmProfileDto): Promise<LlmProfile> {
    const profile = await this.findOne(userId, id);
    Object.assign(profile, dto);
    return this.profileRepository.save(profile);
  }

  async remove(userId: string, id: string): Promise<void> {
    const profile = await this.findOne(userId, id);
    await this.profileRepository.remove(profile);
  }
}
