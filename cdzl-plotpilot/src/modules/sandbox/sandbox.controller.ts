import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiParam, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SandboxService } from './sandbox.service';
import { DialogueEntryDto } from './dto/dialogue-entry.dto';
import { CharacterAnchorDto, SaveCharacterAnchorDto } from './dto/character-anchor.dto';
import {
  GenerateDialogueRequestDto,
  GenerateDialogueResponseDto,
} from './dto/generate-dialogue.dto';

@ApiTags('Sandbox - 对话沙盒')
@ApiBearerAuth()
@Controller('api/v1/novels')
@UseGuards(JwtAuthGuard)
export class SandboxController {
  constructor(private readonly sandboxService: SandboxService) {}

  // ========================================================================
  // GET /:novelId/sandbox/dialogue-whitelist
  // ========================================================================

  @Get(':novelId/sandbox/dialogue-whitelist')
  @ApiOperation({ summary: '获取对话白名单', description: '从叙事事件中提取标记为对话/对白的内容，构建对话条目列表' })
  @ApiParam({ name: 'novelId', description: '小说ID' })
  @ApiQuery({ name: 'chapter_number', required: false, description: '按章节号过滤' })
  @ApiQuery({ name: 'speaker', required: false, description: '按说话人过滤' })
  async getDialogueWhitelist(
    @Param('novelId') novelId: string,
    @CurrentUser('id') userId: string,
    @Query('chapter_number') chapterNumber?: string,
    @Query('speaker') speaker?: string,
  ): Promise<DialogueEntryDto[]> {
    return this.sandboxService.getDialogueWhitelist(
      novelId,
      userId,
      chapterNumber ? parseInt(chapterNumber, 10) : undefined,
      speaker,
    );
  }

  // ========================================================================
  // GET /:novelId/sandbox/character/:characterId/anchor
  // ========================================================================

  @Get(':novelId/sandbox/character/:characterId/anchor')
  @ApiOperation({ summary: '获取角色心理锚点', description: '从Bible中读取角色的voice_anchors数据（心理状态、语言习惯、惯常行为）' })
  @ApiParam({ name: 'novelId', description: '小说ID' })
  @ApiParam({ name: 'characterId', description: '角色ID' })
  async getCharacterAnchor(
    @Param('novelId') novelId: string,
    @Param('characterId') characterId: string,
    @CurrentUser('id') userId: string,
  ): Promise<CharacterAnchorDto> {
    return this.sandboxService.getCharacterAnchor(novelId, characterId, userId);
  }

  // ========================================================================
  // PATCH /:novelId/sandbox/character/:characterId/anchor
  // ========================================================================

  @Patch(':novelId/sandbox/character/:characterId/anchor')
  @ApiOperation({ summary: '保存角色心理锚点', description: '将心理锚点数据写回Bible的角色记录中' })
  @ApiParam({ name: 'novelId', description: '小说ID' })
  @ApiParam({ name: 'characterId', description: '角色ID' })
  async saveCharacterAnchor(
    @Param('novelId') novelId: string,
    @Param('characterId') characterId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: SaveCharacterAnchorDto,
  ): Promise<CharacterAnchorDto> {
    return this.sandboxService.saveCharacterAnchor(novelId, characterId, userId, dto);
  }

  // ========================================================================
  // POST /:novelId/sandbox/generate-dialogue
  // ========================================================================

  @Post(':novelId/sandbox/generate-dialogue')
  @ApiOperation({ summary: 'AI生成对话', description: '使用CPMS方法构建prompt，调用LLM为角色生成场景对话' })
  @ApiParam({ name: 'novelId', description: '小说ID' })
  async generateDialogue(
    @Param('novelId') novelId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: GenerateDialogueRequestDto,
  ): Promise<GenerateDialogueResponseDto> {
    return this.sandboxService.generateDialogue(novelId, userId, dto);
  }
}
