import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
} from '@nestjs/common';
import { AntiAiService } from './anti-ai.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CreateRuleDto } from './dto/create-rule.dto';
import { UpdateRuleDto } from './dto/update-rule.dto';
import { CreateWhitelistEntryDto } from './dto/whitelist-entry.dto';
import { ScanRequestDto } from './dto/scan-request.dto';

@Controller('novels/:novelId')
export class AntiAiController {
  constructor(private readonly antiAiService: AntiAiService) {}

  // ====================== Rules ======================

  @Get('anti-ai/rules')
  listRules(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Query('category') category?: string,
    @Query('active') active?: string,
  ) {
    return this.antiAiService.listRules(uid, novelId, category, active);
  }

  @Post('anti-ai/rules')
  createRule(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() dto: CreateRuleDto,
  ) {
    return this.antiAiService.createRule(uid, novelId, dto);
  }

  @Patch('anti-ai/rules/:ruleId')
  updateRule(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Param('ruleId') ruleId: string,
    @Body() dto: UpdateRuleDto,
  ) {
    return this.antiAiService.updateRule(uid, novelId, ruleId, dto);
  }

  @Delete('anti-ai/rules/:ruleId')
  deleteRule(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Param('ruleId') ruleId: string,
  ) {
    return this.antiAiService.deleteRule(uid, novelId, ruleId);
  }

  // ====================== Whitelist ======================

  @Get('anti-ai/whitelist')
  listWhitelist(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
  ) {
    return this.antiAiService.listWhitelist(uid, novelId);
  }

  @Post('anti-ai/whitelist')
  addWhitelistEntry(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() dto: CreateWhitelistEntryDto,
  ) {
    return this.antiAiService.addWhitelistEntry(uid, novelId, dto);
  }

  @Delete('anti-ai/whitelist/:entryId')
  removeWhitelistEntry(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Param('entryId') entryId: string,
  ) {
    return this.antiAiService.removeWhitelistEntry(uid, novelId, entryId);
  }

  // ====================== Scan ======================

  @Post('anti-ai/scan')
  scan(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() dto: ScanRequestDto,
  ) {
    return this.antiAiService.scan(uid, novelId, dto);
  }

  @Get('anti-ai/scan/results')
  getScanResults(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Query('chapter_number') chapterNumber?: string,
  ) {
    return this.antiAiService.getScanResults(
      uid,
      novelId,
      chapterNumber ? parseInt(chapterNumber, 10) : undefined,
    );
  }

  // ====================== Statistics ======================

  @Get('anti-ai/statistics')
  getStatistics(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
  ) {
    return this.antiAiService.getStatistics(uid, novelId);
  }
}
