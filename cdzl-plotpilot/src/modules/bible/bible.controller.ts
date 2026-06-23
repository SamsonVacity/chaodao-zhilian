import {
  Controller, Get, Post, Patch, Delete, Param, Body,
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
    return this.bibleService.createRelation(userId, { ...dto, novelId });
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
