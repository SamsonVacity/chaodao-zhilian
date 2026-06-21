import {
  Controller, Get, Post, Patch, Delete, Param, Body, UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { BibleService } from './bible.service';
import { CreateCharacterDto, UpdateCharacterDto } from './dto/create-character.dto';
import { CreateWorldSettingDto, UpdateWorldSettingDto } from './dto/create-world-setting.dto';
import { CreateLocationDto, UpdateLocationDto } from './dto/create-location.dto';
import { CreateTimelineDto, UpdateTimelineDto } from './dto/create-timeline.dto';
import { CreateCharacterRelationDto, UpdateCharacterRelationDto } from './dto/create-character-relation.dto';

@Controller('bibles')
@UseGuards(JwtAuthGuard)
export class BibleController {
  constructor(private readonly bibleService: BibleService) {}

  // Characters
  @Get('characters/novel/:novelId')
  findAllCharacters(@Param('novelId') novelId: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findAllCharacters(novelId, userId);
  }

  @Get('characters/:id')
  findOneCharacter(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findOneCharacter(id, userId);
  }

  @Post('characters')
  createCharacter(@CurrentUser('id') userId: string, @Body() dto: CreateCharacterDto) {
    return this.bibleService.createCharacter(userId, dto);
  }

  @Patch('characters/:id')
  updateCharacter(@Param('id') id: string, @CurrentUser('id') userId: string, @Body() dto: UpdateCharacterDto) {
    return this.bibleService.updateCharacter(id, userId, dto);
  }

  @Delete('characters/:id')
  removeCharacter(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bibleService.removeCharacter(id, userId);
  }

  // Character Relations
  @Get('relations/novel/:novelId')
  findAllRelations(@Param('novelId') novelId: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findAllRelations(novelId, userId);
  }

  @Get('relations/:id')
  findOneRelation(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findOneRelation(id, userId);
  }

  @Post('relations')
  createRelation(@CurrentUser('id') userId: string, @Body() dto: CreateCharacterRelationDto) {
    return this.bibleService.createRelation(userId, dto);
  }

  @Patch('relations/:id')
  updateRelation(@Param('id') id: string, @CurrentUser('id') userId: string, @Body() dto: UpdateCharacterRelationDto) {
    return this.bibleService.updateRelation(id, userId, dto);
  }

  @Delete('relations/:id')
  removeRelation(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bibleService.removeRelation(id, userId);
  }

  // World Settings
  @Get('world-settings/novel/:novelId')
  findAllWorldSettings(@Param('novelId') novelId: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findAllWorldSettings(novelId, userId);
  }

  @Get('world-settings/:id')
  findOneWorldSetting(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findOneWorldSetting(id, userId);
  }

  @Post('world-settings')
  createWorldSetting(@CurrentUser('id') userId: string, @Body() dto: CreateWorldSettingDto) {
    return this.bibleService.createWorldSetting(userId, dto);
  }

  @Patch('world-settings/:id')
  updateWorldSetting(@Param('id') id: string, @CurrentUser('id') userId: string, @Body() dto: UpdateWorldSettingDto) {
    return this.bibleService.updateWorldSetting(id, userId, dto);
  }

  @Delete('world-settings/:id')
  removeWorldSetting(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bibleService.removeWorldSetting(id, userId);
  }

  // Locations
  @Get('locations/novel/:novelId')
  findAllLocations(@Param('novelId') novelId: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findAllLocations(novelId, userId);
  }

  @Get('locations/:id')
  findOneLocation(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findOneLocation(id, userId);
  }

  @Post('locations')
  createLocation(@CurrentUser('id') userId: string, @Body() dto: CreateLocationDto) {
    return this.bibleService.createLocation(userId, dto);
  }

  @Patch('locations/:id')
  updateLocation(@Param('id') id: string, @CurrentUser('id') userId: string, @Body() dto: UpdateLocationDto) {
    return this.bibleService.updateLocation(id, userId, dto);
  }

  @Delete('locations/:id')
  removeLocation(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bibleService.removeLocation(id, userId);
  }

  // Timelines
  @Get('timelines/novel/:novelId')
  findAllTimelines(@Param('novelId') novelId: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findAllTimelines(novelId, userId);
  }

  @Get('timelines/:id')
  findOneTimeline(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bibleService.findOneTimeline(id, userId);
  }

  @Post('timelines')
  createTimeline(@CurrentUser('id') userId: string, @Body() dto: CreateTimelineDto) {
    return this.bibleService.createTimeline(userId, dto);
  }

  @Patch('timelines/:id')
  updateTimeline(@Param('id') id: string, @CurrentUser('id') userId: string, @Body() dto: UpdateTimelineDto) {
    return this.bibleService.updateTimeline(id, userId, dto);
  }

  @Delete('timelines/:id')
  removeTimeline(@Param('id') id: string, @CurrentUser('id') userId: string) {
    return this.bibleService.removeTimeline(id, userId);
  }
}
