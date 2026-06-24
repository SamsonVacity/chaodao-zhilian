import {
  Controller, Get, Post, Put, Patch, Delete, Param, Body,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { BibleService } from './bible.service';
import { CreateCharacterDto, UpdateCharacterDto } from './dto/create-character.dto';
import { CreateWorldSettingDto, UpdateWorldSettingDto } from './dto/create-world-setting.dto';
import { CreateLocationDto, UpdateLocationDto } from './dto/create-location.dto';
import { CreateTimelineDto, UpdateTimelineDto } from './dto/create-timeline.dto';
import { CreateCharacterRelationDto, UpdateCharacterRelationDto } from './dto/create-character-relation.dto';

@Controller('novels/:novelId')
export class BibleController {
  constructor(private readonly bibleService: BibleService) {}

  // ========================
  // 聚合端点 — 前端 bibleApi 使用
  // ========================

  /** GET /api/v1/plot/novels/:novelId/bible — 获取完整 Bible 数据 */
  @Get('bible')
  async getBible(@Param('novelId') novelId: string, @CurrentUser('id') userId: string) {
    const [characters, relationships, worldSettings, locations, timelines] = await Promise.all([
      this.bibleService.findAllCharacters(novelId, userId),
      this.bibleService.findAllRelations(novelId, userId),
      this.bibleService.findAllWorldSettings(novelId, userId),
      this.bibleService.findAllLocations(novelId, userId),
      this.bibleService.findAllTimelines(novelId, userId),
    ]);
    return {
      id: `bible-${novelId}`,
      novel_id: novelId,
      characters,
      world_settings: worldSettings,
      locations,
      timeline_notes: timelines,
      relationships,
      style_notes: [],
    };
  }

  /** POST /api/v1/plot/novels/:novelId/bible — 创建 Bible */
  @Post('bible')
  async createBible(
    @Param('novelId') novelId: string,
    @CurrentUser('id') userId: string,
    @Body() body: { bible_id?: string; novel_id?: string },
  ) {
    return {
      id: body.bible_id || `bible-${novelId}`,
      novel_id: novelId,
      characters: [],
      world_settings: [],
      locations: [],
      timeline_notes: [],
      relationships: [],
      style_notes: [],
    };
  }

  /** PUT /api/v1/plot/novels/:novelId/bible — 全量更新 Bible */
  @Put('bible')
  async updateBible(
    @Param('novelId') novelId: string,
    @CurrentUser('id') userId: string,
    @Body() body: {
      characters?: any[];
      world_settings?: any[];
      locations?: any[];
      timeline_notes?: any[];
      relationships?: any[];
      style_notes?: any[];
    },
  ) {
    // 删除旧的，重新创建
    if (body.characters) {
      const existing = await this.bibleService.findAllCharacters(novelId, userId);
      for (const c of existing) await this.bibleService.removeCharacter(c.id, userId);
      for (const c of body.characters) {
        await this.bibleService.createCharacter(userId, { ...c, novelId });
      }
    }
    if (body.world_settings) {
      const existing = await this.bibleService.findAllWorldSettings(novelId, userId);
      for (const w of existing) await this.bibleService.removeWorldSetting(w.id, userId);
      for (const w of body.world_settings) {
        await this.bibleService.createWorldSetting(userId, { ...w, novelId });
      }
    }
    if (body.locations) {
      const existing = await this.bibleService.findAllLocations(novelId, userId);
      for (const l of existing) await this.bibleService.removeLocation(l.id, userId);
      for (const l of body.locations) {
        await this.bibleService.createLocation(userId, { ...l, novelId });
      }
    }
    if (body.timeline_notes) {
      const existing = await this.bibleService.findAllTimelines(novelId, userId);
      for (const t of existing) await this.bibleService.removeTimeline(t.id, userId);
      for (const t of body.timeline_notes) {
        await this.bibleService.createTimeline(userId, { ...t, novelId });
      }
    }
    return this.getBible(novelId, userId);
  }

  /** GET /api/v1/plot/novels/:novelId/bible/characters — 获取角色列表 */
  @Get('bible/characters')
  listCharacters(@Param('novelId') novelId: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findAllCharacters(novelId, userId);
  }

  /** POST /api/v1/plot/novels/:novelId/bible/characters — 添加角色 */
  @Post('bible/characters')
  addCharacter(
    @CurrentUser('id') userId: string,
    @Param('novelId') novelId: string,
    @Body() body: { character_id?: string; name: string; description: string },
  ) {
    return this.bibleService.createCharacter(userId, {
      name: body.name,
      description: body.description,
      novelId,
    } as CreateCharacterDto);
  }

  /** POST /api/v1/plot/novels/:novelId/bible/world-settings — 添加世界设定 */
  @Post('bible/world-settings')
  addWorldSetting(
    @CurrentUser('id') userId: string,
    @Param('novelId') novelId: string,
    @Body() body: { setting_id?: string; name: string; description: string; setting_type: string },
  ) {
    return this.bibleService.createWorldSetting(userId, {
      name: body.name,
      description: body.description,
      settingType: body.setting_type,
      novelId,
    } as CreateWorldSettingDto);
  }

  // ========================
  // Characters
  // ========================
  @Get('characters')
  findAllCharacters(@Param('novelId') novelId: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findAllCharacters(novelId, userId);
  }

  @Get('characters/:id')
  findOneCharacter(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findOneCharacter(id, userId);
  }

  @Post('characters')
  createCharacter(@CurrentUser('id') userId: string, @Param('novelId') novelId: string, @Body() dto: CreateCharacterDto) {
    return this.bibleService.createCharacter(userId, { ...dto, novelId });
  }

  @Patch('characters/:id')
  updateCharacter(@Param('id') id: string, @CurrentUser('id') userId: string, @Body() dto: UpdateCharacterDto) {
    return this.bibleService.updateCharacter(id, userId, dto);
  }

  @Delete('characters/:id')
  removeCharacter(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bibleService.removeCharacter(id, userId);
  }

  // ========================
  // Character Relations
  // ========================
  @Get('relationships')
  findAllRelations(@Param('novelId') novelId: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findAllRelations(novelId, userId);
  }

  @Get('relationships/:id')
  findOneRelation(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findOneRelation(id, userId);
  }

  @Post('relationships')
  createRelation(@CurrentUser('id') userId: string, @Param('novelId') novelId: string, @Body() dto: CreateCharacterRelationDto) {
    return this.bibleService.createRelation(userId, { ...dto, novelId } as any);
  }

  @Patch('relationships/:id')
  updateRelation(@Param('id') id: string, @CurrentUser('id') userId: string, @Body() dto: UpdateCharacterRelationDto) {
    return this.bibleService.updateRelation(id, userId, dto);
  }

  @Delete('relationships/:id')
  removeRelation(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bibleService.removeRelation(id, userId);
  }

  // ========================
  // World Settings
  // ========================
  @Get('world-settings')
  findAllWorldSettings(@Param('novelId') novelId: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findAllWorldSettings(novelId, userId);
  }

  @Get('world-settings/:id')
  findOneWorldSetting(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findOneWorldSetting(id, userId);
  }

  @Post('world-settings')
  createWorldSetting(@CurrentUser('id') userId: string, @Param('novelId') novelId: string, @Body() dto: CreateWorldSettingDto) {
    return this.bibleService.createWorldSetting(userId, { ...dto, novelId });
  }

  @Patch('world-settings/:id')
  updateWorldSetting(@Param('id') id: string, @CurrentUser('id') userId: string, @Body() dto: UpdateWorldSettingDto) {
    return this.bibleService.updateWorldSetting(id, userId, dto);
  }

  @Delete('world-settings/:id')
  removeWorldSetting(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bibleService.removeWorldSetting(id, userId);
  }

  // ========================
  // Locations
  // ========================
  @Get('locations')
  findAllLocations(@Param('novelId') novelId: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findAllLocations(novelId, userId);
  }

  @Get('locations/:id')
  findOneLocation(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findOneLocation(id, userId);
  }

  @Post('locations')
  createLocation(@CurrentUser('id') userId: string, @Param('novelId') novelId: string, @Body() dto: CreateLocationDto) {
    return this.bibleService.createLocation(userId, { ...dto, novelId });
  }

  @Patch('locations/:id')
  updateLocation(@Param('id') id: string, @CurrentUser('id') userId: string, @Body() dto: UpdateLocationDto) {
    return this.bibleService.updateLocation(id, userId, dto);
  }

  @Delete('locations/:id')
  removeLocation(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bibleService.removeLocation(id, userId);
  }

  // ========================
  // Timelines
  // ========================
  @Get('timeline-notes')
  findAllTimelines(@Param('novelId') novelId: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findAllTimelines(novelId, userId);
  }

  @Get('timeline-notes/:id')
  findOneTimeline(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findOneTimeline(id, userId);
  }

  @Post('timeline-notes')
  createTimeline(@CurrentUser('id') userId: string, @Param('novelId') novelId: string, @Body() dto: CreateTimelineDto) {
    return this.bibleService.createTimeline(userId, { ...dto, novelId });
  }

  @Patch('timeline-notes/:id')
  updateTimeline(@Param('id') id: string, @CurrentUser('id') userId: string, @Body() dto: UpdateTimelineDto) {
    return this.bibleService.updateTimeline(id, userId, dto);
  }

  @Delete('timeline-notes/:id')
  removeTimeline(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bibleService.removeTimeline(id, userId);
  }
}
