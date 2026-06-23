import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { MacroRefactorService } from './macro-refactor.service';
import {
  ScanBreakpointsQueryDto,
  DiagnosisHistoryQueryDto,
  RunDiagnosisQueryDto,
  RefactorProposalRequestDto,
  ApplyMutationRequestDto,
  LogicBreakpoint,
  RefactorProposalResponse,
  ApplyMutationResponse,
} from './dto/macro-refactor.dto';

@ApiTags('macro-refactor')
@Controller('novels/:novelId')
export class MacroRefactorController {
  constructor(
    private readonly macroRefactorService: MacroRefactorService,
  ) {}

  // ═══════════════════════════════════════════
  // 断点扫描
  // ═══════════════════════════════════════════

  @Get('macro-refactor/breakpoints')
  @ApiOperation({ summary: '扫描小说的人设冲突断点' })
  scanBreakpoints(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Query() query: ScanBreakpointsQueryDto,
  ): Promise<LogicBreakpoint[]> {
    return this.macroRefactorService.scanBreakpoints(uid, novelId, query);
  }

  // ═══════════════════════════════════════════
  // 重构提案（LLM）
  // ═══════════════════════════════════════════

  @Post('macro-refactor/proposals')
  @ApiOperation({ summary: '生成 AI 重构提案' })
  generateProposal(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() dto: RefactorProposalRequestDto,
  ): Promise<RefactorProposalResponse> {
    return this.macroRefactorService.generateProposal(uid, novelId, dto);
  }

  // ═══════════════════════════════════════════
  // 应用 Mutation
  // ═══════════════════════════════════════════

  @Post('macro-refactor/apply')
  @ApiOperation({ summary: '应用重构 mutations 到事件' })
  applyMutations(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Body() dto: ApplyMutationRequestDto,
  ): Promise<ApplyMutationResponse> {
    return this.macroRefactorService.applyMutations(uid, novelId, dto);
  }

  // ═══════════════════════════════════════════
  // 宏观诊断
  // ═══════════════════════════════════════════

  @Get('macro-refactor/diagnosis/latest')
  @ApiOperation({ summary: '获取最新诊断结果' })
  getLatestDiagnosis(@CurrentUser('id') uid: string, @Param('novelId') novelId: string) {
    return this.macroRefactorService.getLatestDiagnosis(uid, novelId);
  }

  @Get('macro-refactor/diagnosis/history')
  @ApiOperation({ summary: '诊断历史列表' })
  getDiagnosisHistory(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Query() query: DiagnosisHistoryQueryDto,
  ) {
    return this.macroRefactorService.getDiagnosisHistory(
      uid,
      novelId,
      query.limit || 10,
    );
  }

  @Post('macro-refactor/diagnosis/run')
  @ApiOperation({ summary: '手动触发全人设诊断' })
  runDiagnosis(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Query() query: RunDiagnosisQueryDto,
  ) {
    const traits = query.traits
      ? query.traits.split(',').map(t => t.trim()).filter(Boolean)
      : undefined;
    return this.macroRefactorService.runDiagnosis(uid, novelId, traits, '手动触发');
  }

  @Post('macro-refactor/diagnosis/:diagnosisId/resolve')
  @ApiOperation({ summary: '标记诊断已解决' })
  resolveDiagnosis(
    @CurrentUser('id') uid: string,
    @Param('novelId') novelId: string,
    @Param('diagnosisId') diagnosisId: string,
  ) {
    return this.macroRefactorService.resolveDiagnosis(uid, novelId, diagnosisId);
  }
}
