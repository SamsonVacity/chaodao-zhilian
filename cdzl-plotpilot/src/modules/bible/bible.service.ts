import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Character } from './entities/character.entity';
import { CharacterRelation } from './entities/character-relation.entity';
import { WorldSetting } from './entities/world-setting.entity';
import { Location } from './entities/location.entity';
import { Timeline } from './entities/timeline.entity';
import { Novel } from '../novels/entities/novel.entity';
import { CreateCharacterDto, UpdateCharacterDto } from './dto/create-character.dto';
import { CreateWorldSettingDto, UpdateWorldSettingDto } from './dto/create-world-setting.dto';
import { CreateLocationDto, UpdateLocationDto } from './dto/create-location.dto';
import { CreateTimelineDto, UpdateTimelineDto } from './dto/create-timeline.dto';
import { CreateCharacterRelationDto, UpdateCharacterRelationDto } from './dto/create-character-relation.dto';

@Injectable()
export class BibleService {
  constructor(
    @InjectRepository(Character) private characterRepo: Repository<Character>,
    @InjectRepository(CharacterRelation) private relationRepo: Repository<CharacterRelation>,
    @InjectRepository(WorldSetting) private worldSettingRepo: Repository<WorldSetting>,
    @InjectRepository(Location) private locationRepo: Repository<Location>,
    @InjectRepository(Timeline) private timelineRepo: Repository<Timeline>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string, userId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId, userId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // ---- Characters ----
  async findAllCharacters(novelId: string, userId: string) {
    return this.characterRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } });
  }

  async findOneCharacter(id: string, userId: string) {
    const entity = await this.characterRepo.findOneBy({ id, userId });
    if (!entity) throw new NotFoundException('Character not found');
    return entity;
  }

  async createCharacter(userId: string, dto: CreateCharacterDto) {
    await this.checkNovel(dto.novelId, userId);
    const entity = this.characterRepo.create({ ...dto, userId });
    return this.characterRepo.save(entity);
  }

  async updateCharacter(id: string, userId: string, dto: UpdateCharacterDto) {
    const entity = await this.findOneCharacter(id, userId);
    Object.assign(entity, dto);
    return this.characterRepo.save(entity);
  }

  async removeCharacter(id: string, userId: string) {
    const entity = await this.findOneCharacter(id, userId);
    return this.characterRepo.remove(entity);
  }

  // ---- Character Relations ----
  async findAllRelations(novelId: string, userId: string) {
    return this.relationRepo.find({ where: { userId }, order: { createdAt: 'DESC' } });
  }

  async findOneRelation(id: string, userId: string) {
    const entity = await this.relationRepo.findOneBy({ id, userId });
    if (!entity) throw new NotFoundException('CharacterRelation not found');
    return entity;
  }

  async createRelation(userId: string, dto: CreateCharacterRelationDto) {
    const entity = this.relationRepo.create({ ...dto, userId });
    return this.relationRepo.save(entity);
  }

  async updateRelation(id: string, userId: string, dto: UpdateCharacterRelationDto) {
    const entity = await this.findOneRelation(id, userId);
    Object.assign(entity, dto);
    return this.relationRepo.save(entity);
  }

  async removeRelation(id: string, userId: string) {
    const entity = await this.findOneRelation(id, userId);
    return this.relationRepo.remove(entity);
  }

  // ---- World Settings ----
  async findAllWorldSettings(novelId: string, userId: string) {
    return this.worldSettingRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } });
  }

  async findOneWorldSetting(id: string, userId: string) {
    const entity = await this.worldSettingRepo.findOneBy({ id, userId });
    if (!entity) throw new NotFoundException('WorldSetting not found');
    return entity;
  }

  async createWorldSetting(userId: string, dto: CreateWorldSettingDto) {
    await this.checkNovel(dto.novelId, userId);
    const entity = this.worldSettingRepo.create({ ...dto, userId });
    return this.worldSettingRepo.save(entity);
  }

  async updateWorldSetting(id: string, userId: string, dto: UpdateWorldSettingDto) {
    const entity = await this.findOneWorldSetting(id, userId);
    Object.assign(entity, dto);
    return this.worldSettingRepo.save(entity);
  }

  async removeWorldSetting(id: string, userId: string) {
    const entity = await this.findOneWorldSetting(id, userId);
    return this.worldSettingRepo.remove(entity);
  }

  // ---- Locations ----
  async findAllLocations(novelId: string, userId: string) {
    return this.locationRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } });
  }

  async findOneLocation(id: string, userId: string) {
    const entity = await this.locationRepo.findOneBy({ id, userId });
    if (!entity) throw new NotFoundException('Location not found');
    return entity;
  }

  async createLocation(userId: string, dto: CreateLocationDto) {
    await this.checkNovel(dto.novelId, userId);
    const entity = this.locationRepo.create({ ...dto, userId });
    return this.locationRepo.save(entity);
  }

  async updateLocation(id: string, userId: string, dto: UpdateLocationDto) {
    const entity = await this.findOneLocation(id, userId);
    Object.assign(entity, dto);
    return this.locationRepo.save(entity);
  }

  async removeLocation(id: string, userId: string) {
    const entity = await this.findOneLocation(id, userId);
    return this.locationRepo.remove(entity);
  }

  // ---- Timelines ----
  async findAllTimelines(novelId: string, userId: string) {
    return this.timelineRepo.find({ where: { novelId, userId }, order: { sortOrder: 'ASC' } });
  }

  async findOneTimeline(id: string, userId: string) {
    const entity = await this.timelineRepo.findOneBy({ id, userId });
    if (!entity) throw new NotFoundException('Timeline not found');
    return entity;
  }

  async createTimeline(userId: string, dto: CreateTimelineDto) {
    await this.checkNovel(dto.novelId, userId);
    const entity = this.timelineRepo.create({ ...dto, userId });
    return this.timelineRepo.save(entity);
  }

  async updateTimeline(id: string, userId: string, dto: UpdateTimelineDto) {
    const entity = await this.findOneTimeline(id, userId);
    Object.assign(entity, dto);
    return this.timelineRepo.save(entity);
  }

  async removeTimeline(id: string, userId: string) {
    const entity = await this.findOneTimeline(id, userId);
    return this.timelineRepo.remove(entity);
  }
}
