import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AntiAiService } from './anti-ai.service';
import { CreateRuleDto } from './dto/create-rule.dto';
import { UpdateRuleDto } from './dto/update-rule.dto';
import { CreateWhitelistEntryDto } from './dto/whitelist-entry.dto';
import { ScanRequestDto } from './dto/scan-request.dto';

@Controller('api/v1/novels/:novelId')
@UseGuards(JwtAuthGuard)
export class AntiAiController {
  constructor(private readonly antiAiService: AntiAiService) {}

  // ====================== Rules ======================

  @Get('anti-ai/rules')
  listRules(
    @Param('novelId') novelId: string,
    @Query('category') category?: string,
    @Query('active') active?: string,
  ) {
    return this.antiAiService.listRules(novelId, category, active);
  }

  @Post('anti-ai/rules')
  createRule(
    @Param('novelId') novelId: string,
    @Body() dto: CreateRuleDto,
  ) {
    return this.antiAiService.createRule(novelId, dto);
  }

  @Patch('anti-ai/rules/:ruleId')
  updateRule(
    @Param('novelId') novelId: string,
    @Param('ruleId') ruleId: string,
    @Body() dto: UpdateRuleDto,
  ) {
    return this.antiAiService.updateRule(novelId, ruleId, dto);
  }

  @Delete('anti-ai/rules/:ruleId')
  deleteRule(
    @Param('novelId') novelId: string,
    @Param('ruleId') ruleId: string,
  ) {
    return this.antiAiService.deleteRule(novelId, ruleId);
  }

  // ====================== Whitelist ======================

  @Get('anti-ai/whitelist')
  listWhitelist(@Param('novelId') novelId: string) {
    return this.antiAiService.listWhitelist(novelId);
  }

  @Post('anti-ai/whitelist')
  addWhitelistEntry(
    @Param('novelId') novelId: string,
    @Body() dto: CreateWhitelistEntryDto,
  ) {
    return this.antiAiService.addWhitelistEntry(novelId, dto);
  }

  @Delete('anti-ai/whitelist/:entryId')
  removeWhitelistEntry(
    @Param('novelId') novelId: string,
    @Param('entryId') entryId: string,
  ) {
    return this.antiAiService.removeWhitelistEntry(novelId, entryId);
  }

  // ====================== Scan ======================

  @Post('anti-ai/scan')
  scan(
    @Param('novelId') novelId: string,
    @Body() dto: ScanRequestDto,
  ) {
    return this.antiAiService.scan(novelId, dto);
  }

  @Get('anti-ai/scan/results')
  getScanResults(
    @Param('novelId') novelId: string,
    @Query('chapter_number') chapterNumber?: string,
  ) {
    return this.antiAiService.getScanResults(
      novelId,
      chapterNumber ? parseInt(chapterNumber, 10) : undefined,
    );
  }

  // ====================== Statistics ======================

  @Get('anti-ai/statistics')
  getStatistics(@Param('novelId') novelId: string) {
    return this.antiAiService.getStatistics(novelId);
  }
}
