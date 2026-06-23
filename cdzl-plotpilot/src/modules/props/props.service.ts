import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Prop } from './entities/prop.entity';
import { PropEvent } from './entities/prop-event.entity';
import { Novel } from '../novels/entities/novel.entity';
import { CreatePropDto, UpdatePropDto, CreatePropEventDto } from './dto/create-prop.dto';

@Injectable()
export class PropsService {
  constructor(
    @InjectRepository(Prop) private propRepo: Repository<Prop>,
    @InjectRepository(PropEvent) private eventRepo: Repository<PropEvent>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // ---- Props CRUD ----

  async findAll(userId: string, novelId: string) {
    return this.propRepo.find({
      where: { userId, novelId },
      relations: ['ownerCharacter', 'currentLocation', 'firstAppearanceChapter'],
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(userId: string, id: string) {
    const entity = await this.propRepo.findOne({
      where: { id, userId },
      relations: ['ownerCharacter', 'currentLocation', 'firstAppearanceChapter'],
    });
    if (!entity) throw new NotFoundException('Prop not found');
    return entity;
  }

  async create(userId: string, dto: CreatePropDto) {
    await this.checkNovel(dto.novelId);
    const entity = this.propRepo.create({ ...dto, userId, history: [] });
    return this.propRepo.save(entity);
  }

  async update(userId: string, id: string, dto: UpdatePropDto) {
    const entity = await this.findOne(userId, id);
    Object.assign(entity, dto);
    return this.propRepo.save(entity);
  }

  async remove(userId: string, id: string) {
    const entity = await this.findOne(userId, id);
    return this.propRepo.remove(entity);
  }

  // ---- Prop Events ----

  async addEvent(userId: string, propId: string, dto: CreatePropEventDto) {
    const prop = await this.findOne(userId, propId);
    const event = this.eventRepo.create({ ...dto, userId, propId });
    const savedEvent = await this.eventRepo.save(event);

    // Update prop status and history based on event type
    const historyEntry = {
      eventId: savedEvent.id,
      eventType: dto.eventType,
      description: dto.description,
      chapterId: dto.chapterId,
      fromCharacterId: dto.fromCharacterId,
      toCharacterId: dto.toCharacterId,
      fromLocationId: dto.fromLocationId,
      toLocationId: dto.toLocationId,
      timestamp: savedEvent.createdAt,
    };

    const history = Array.isArray(prop.history) ? [...prop.history, historyEntry] : [historyEntry];
    prop.history = history;

    // Auto-update prop status and location/owner based on event
    switch (dto.eventType) {
      case 'acquired':
        prop.status = 'held';
        if (dto.toCharacterId) prop.ownerCharacterId = dto.toCharacterId;
        if (dto.toLocationId) prop.currentLocationId = dto.toLocationId;
        break;
      case 'lost':
        prop.status = 'lost';
        prop.ownerCharacterId = null as unknown as string;
        break;
      case 'destroyed':
        prop.status = 'destroyed';
        prop.ownerCharacterId = null as unknown as string;
        break;
      case 'hidden':
        prop.status = 'hidden';
        if (dto.toLocationId) prop.currentLocationId = dto.toLocationId;
        break;
      case 'used':
        if (dto.toLocationId) prop.currentLocationId = dto.toLocationId;
        break;
      case 'transformed':
        if (dto.toCharacterId) prop.ownerCharacterId = dto.toCharacterId;
        if (dto.toLocationId) prop.currentLocationId = dto.toLocationId;
        break;
    }

    await this.propRepo.save(prop);
    return savedEvent;
  }

  async listEvents(userId: string, propId: string) {
    await this.findOne(userId, propId);
    return this.eventRepo.find({
      where: { userId, propId },
      relations: ['fromCharacter', 'toCharacter', 'fromLocation', 'toLocation', 'chapter'],
      order: { createdAt: 'ASC' },
    });
  }

  async getTimeline(userId: string, propId: string) {
    const prop = await this.findOne(userId, propId);
    const events = await this.eventRepo.find({
      where: { userId, propId },
      relations: ['fromCharacter', 'toCharacter', 'fromLocation', 'toLocation', 'chapter'],
      order: { createdAt: 'ASC' },
    });

    return {
      prop: {
        id: prop.id,
        name: prop.name,
        propType: prop.propType,
        status: prop.status,
      },
      timeline: events.map((e) => ({
        id: e.id,
        eventType: e.eventType,
        description: e.description,
        chapterId: e.chapterId,
        fromCharacter: e.fromCharacter?.name || null,
        toCharacter: e.toCharacter?.name || null,
        fromLocation: e.fromLocation?.name || null,
        toLocation: e.toLocation?.name || null,
        createdAt: e.createdAt,
      })),
      history: prop.history,
    };
  }
}
