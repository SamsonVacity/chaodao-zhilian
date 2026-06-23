import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Novel } from '../novels/entities/novel.entity';
import { MacroDiagnosisResult } from './entities/macro-diagnosis-result.entity';
import { NarrativeEvent } from './entities/narrative-event.entity';
import {
  ScanBreakpointsQueryDto,
  RefactorProposalRequestDto,
  ApplyMutationRequestDto,
  LogicBreakpoint,
  RefactorProposalResponse,
  ApplyMutationResponse,
} from './dto/macro-refactor.dto';

/** 内置人设冲突规则 */
const TRAIT_CONFLICT_RULES: Record<string, string[]> = {
  '冷酷': ['动机:冲动', '情绪:愤怒', '行为:鲁莽', '情绪:激动'],
  '理性': ['动机:感性', '情绪:激动', '行为:冲动'],
  '谨慎': ['行为:鲁莽', '动机:冲动', '行为:冲动'],
  '温和': ['情绪:愤怒', '行为:暴力', '情绪:激动'],
};

const DEFAULT_TRAITS = ['冷酷', '理性', '谨慎', '温和'];

/** 每 N 字自动触发诊断 */
const MACRO_DIAGNOSIS_WORD_INTERVAL = 60_000;

@Injectable()
export class MacroRefactorService {
  private readonly logger = new Logger(MacroRefactorService.name);

  constructor(
    @InjectRepository(MacroDiagnosisResult)
    private readonly diagnosisRepo: Repository<MacroDiagnosisResult>,
    @InjectRepository(NarrativeEvent)
    private readonly eventRepo: Repository<NarrativeEvent>,
    @InjectRepository(Novel)
    private readonly novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string, userId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId, userId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // ═══════════════════════════════════════════
  // 断点扫描
  // ═══════════════════════════════════════════

  async scanBreakpoints(
    userId: string,
    novelId: string,
    query: ScanBreakpointsQueryDto,
  ): Promise<LogicBreakpoint[]> {
    await this.checkNovel(novelId, userId);

    const { trait, conflict_tags } = query;

    // 确定冲突标签集合
    let targetTags: string[];
    if (conflict_tags) {
      targetTags = conflict_tags.split(',').map(t => t.trim()).filter(Boolean);
    } else {
      targetTags = TRAIT_CONFLICT_RULES[trait] || [];
    }

    if (targetTags.length === 0) {
      throw new BadRequestException(
        `No conflict tags found for trait "${trait}". Provide conflict_tags manually.`,
      );
    }

    // 加载所有叙事事件
    const events = await this.eventRepo.find({
      where: { novelId, userId },
      order: { chapterNumber: 'ASC' },
    });

    const breakpoints: LogicBreakpoint[] = [];

    for (const event of events) {
      const eventTags: string[] = event.tags ? JSON.parse(event.tags) : [];

      // 计算交集
      const intersection = eventTags.filter(t => targetTags.includes(t));
      if (intersection.length === 0) continue;

      // 分类断点类型
      const bp = this.classifyBreakpoint(event, trait, intersection);
      if (bp) breakpoints.push(bp);
    }

    this.logger.log(
      `Scan complete: novel=${novelId}, trait=${trait}, breakpoints=${breakpoints.length}`,
    );

    return breakpoints;
  }

  private classifyBreakpoint(
    event: NarrativeEvent,
    trait: string,
    matchedTags: string[],
  ): LogicBreakpoint | null {
    // 默认判定为 OOC
    let breakpointType: LogicBreakpoint['breakpoint_type'] = 'OOC';
    let reason = `角色"${trait}"人设出现冲突：匹配标签 [${matchedTags.join(', ')}]`;

    // 检查是否是伤疤触发（SCAR_TRIGGERED）
    if (matchedTags.some(t => t.includes('伤疤') || t.includes('创伤'))) {
      breakpointType = 'SCAR_TRIGGERED';
      reason = `角色"${trait}"伤疤被触发，产生应激反应：${matchedTags.join(', ')}`;
    }

    return {
      event_id: event.eventId,
      chapter: event.chapterNumber,
      reason,
      tags: matchedTags,
      breakpoint_type: breakpointType,
    };
  }

  // ═══════════════════════════════════════════
  // 重构提案（需要 LLM）
  // ═══════════════════════════════════════════

  async generateProposal(
    userId: string,
    novelId: string,
    dto: RefactorProposalRequestDto,
  ): Promise<RefactorProposalResponse> {
    await this.checkNovel(novelId, userId);

    // 验证事件存在
    const event = await this.eventRepo.findOne({
      where: { novelId, eventId: dto.event_id, userId },
    });
    if (!event) throw new NotFoundException('Event not found');

    // TODO: 接入 LLM 生成真实提案
    // 当前返回启发式建议占位
    this.logger.warn(
      'generateProposal: LLM not connected — returning heuristic placeholder',
    );

    // 根据冲突标签生成启发式建议
    const conflictTags = dto.current_tags || [];
    const mutations: Array<{ type: string; tag?: string }> = [];

    for (const tag of conflictTags) {
      if (tag.includes('冲动')) {
        mutations.push({ type: 'add_tag', tag: '动机:克制' });
      }
      if (tag.includes('愤怒') || tag.includes('激动')) {
        mutations.push({ type: 'add_tag', tag: '情绪:冷静' });
      }
      if (tag.includes('鲁莽')) {
        mutations.push({ type: 'add_tag', tag: '行为:谨慎' });
      }
    }

    return {
      natural_language_suggestion: `检测到角色行为与当前人设存在冲突。建议在事件描述中增加转折理由，或添加克制/冷静等反向标签以平衡角色弧线。`,
      suggested_mutations: mutations.length > 0 ? mutations : [{ type: 'add_tag', tag: '动机:审视' }],
      suggested_tags: ['人设修正', '情节调整'],
      reasoning: `基于冲突标签 [${conflictTags.join(', ')}] 推断角色行为偏离。`,
    };
  }

  // ═══════════════════════════════════════════
  // 应用 Mutation
  // ═══════════════════════════════════════════

  async applyMutations(
    userId: string,
    novelId: string,
    dto: ApplyMutationRequestDto,
  ): Promise<ApplyMutationResponse> {
    await this.checkNovel(novelId, userId);

    const event = await this.eventRepo.findOne({
      where: { novelId, eventId: dto.event_id, userId },
    });
    if (!event) throw new NotFoundException('Event not found');

    const applied: ApplyMutationResponse['applied_mutations'] = [];
    let tags: string[] = event.tags ? JSON.parse(event.tags) : [];
    let summary = event.eventSummary || '';

    for (const mutation of dto.mutations) {
      try {
        switch (mutation.type) {
          case 'add_tag':
            if (mutation.tag && !tags.includes(mutation.tag)) {
              tags.push(mutation.tag);
              applied.push({ type: 'add_tag', applied: true, message: `Added tag: ${mutation.tag}` });
            } else {
              applied.push({ type: 'add_tag', applied: false, message: `Tag already exists: ${mutation.tag}` });
            }
            break;

          case 'remove_tag':
            if (mutation.tag) {
              const before = tags.length;
              tags = tags.filter(t => t !== mutation.tag);
              applied.push({
                type: 'remove_tag',
                applied: before !== tags.length,
                message: before !== tags.length ? `Removed tag: ${mutation.tag}` : `Tag not found: ${mutation.tag}`,
              });
            }
            break;

          case 'replace_summary':
            if (mutation.new_summary) {
              summary = mutation.new_summary;
              applied.push({ type: 'replace_summary', applied: true });
            }
            break;

          default:
            applied.push({ type: mutation.type, applied: false, message: 'Unknown mutation type' });
            this.logger.warn(`Unknown mutation type: ${mutation.type}`);
        }
      } catch (err: any) {
        applied.push({ type: mutation.type, applied: false, message: err.message });
      }
    }

    // 持久化
    event.tags = JSON.stringify(tags);
    event.eventSummary = summary;
    if (dto.mutations.length > 0) {
      const existingMutations: any[] = event.mutations ? JSON.parse(event.mutations) : [];
      existingMutations.push({ reason: dto.reason, mutations: dto.mutations, applied_at: new Date().toISOString() });
      event.mutations = JSON.stringify(existingMutations);
    }
    await this.eventRepo.save(event);

    return {
      success: applied.some(m => m.applied),
      updated_event: {
        event_id: event.eventId,
        chapter_number: event.chapterNumber,
        event_summary: event.eventSummary,
        tags: JSON.parse(event.tags),
      },
      applied_mutations: applied,
    };
  }

  // ═══════════════════════════════════════════
  // 宏观诊断
  // ═══════════════════════════════════════════

  async runDiagnosis(
    userId: string,
    novelId: string,
    traits?: string[],
    triggerReason: string = '手动触发',
  ) {
    await this.checkNovel(novelId, userId);

    const scanTraits = traits && traits.length > 0 ? traits : DEFAULT_TRAITS;
    const allBreakpoints: LogicBreakpoint[] = [];
    const errors: string[] = [];

    for (const trait of scanTraits) {
      try {
        const bps = await this.scanBreakpoints(userId, novelId, { trait });
        allBreakpoints.push(...bps);
      } catch (err: any) {
        this.logger.error(`Diagnosis failed for trait "${trait}": ${err.message}`);
        errors.push(`${trait}: ${err.message}`);
      }
    }

    // 按人设分组
    const groupedBreakpoints: Record<string, LogicBreakpoint[]> = {};
    for (const bp of allBreakpoints) {
      // 从 reason 中提取 trait
      const traitMatch = bp.reason.match(/角色"([^"]+)"/);
      const traitKey = traitMatch ? traitMatch[1] : 'unknown';
      if (!groupedBreakpoints[traitKey]) groupedBreakpoints[traitKey] = [];
      groupedBreakpoints[traitKey].push(bp);
    }

    // 为每个人设保存诊断结果
    const results: MacroDiagnosisResult[] = [];
    for (const [trait, bps] of Object.entries(groupedBreakpoints)) {
      const contextPatch = this.buildContextPatch(bps, trait);

      const diagnosis = this.diagnosisRepo.create({
        novelId,
        userId,
        triggerReason,
        trait,
        conflictTags: JSON.stringify(
          TRAIT_CONFLICT_RULES[trait] || [],
        ),
        breakpoints: JSON.stringify(bps),
        breakpointCount: bps.length,
        status: errors.length > 0 ? 'partial' : 'completed',
        resolved: 0,
        errorMessage: errors.length > 0 ? errors.join('; ') : undefined,
        contextPatch,
        totalWordsAtRun: 0, // TODO: 统计总字数
      });

      results.push(await this.diagnosisRepo.save(diagnosis));
    }

    // 如果某些人设没有断点，也记录
    for (const trait of scanTraits) {
      if (!groupedBreakpoints[trait]) {
        const diagnosis = this.diagnosisRepo.create({
          novelId,
          userId,
          triggerReason,
          trait,
          conflictTags: JSON.stringify(TRAIT_CONFLICT_RULES[trait] || []),
          breakpoints: '[]',
          breakpointCount: 0,
          status: 'completed',
          resolved: 0,
          totalWordsAtRun: 0,
        });
        results.push(await this.diagnosisRepo.save(diagnosis));
      }
    }

    return {
      total_breakpoints: allBreakpoints.length,
      traits_scanned: scanTraits.length,
      results: results.map(r => ({
        id: r.id,
        trait: r.trait,
        breakpoint_count: r.breakpointCount,
        status: r.status,
        context_patch: r.contextPatch,
        created_at: r.createdAt?.toISOString(),
      })),
    };
  }

  private buildContextPatch(
    breakpoints: LogicBreakpoint[],
    trait: string,
  ): string {
    const oocCount = breakpoints.filter(b => b.breakpoint_type === 'OOC').length;
    const breakoutCount = breakpoints.filter(b => b.breakpoint_type === 'CHARACTER_BREAKOUT').length;
    const scarCount = breakpoints.filter(b => b.breakpoint_type === 'SCAR_TRIGGERED').length;

    const parts: string[] = [];

    if (oocCount > 0) {
      parts.push(
        `检测到 ${oocCount} 处人设崩塌(OOC)。后续生成须强化「${trait}」所要求的行为倾向，确保角色言行一致性。`,
      );
    }
    if (breakoutCount > 0) {
      parts.push(
        `检测到 ${breakoutCount} 处角色突破。这是高光时刻，保持情绪张力，不要强行拉回原人设。`,
      );
    }
    if (scarCount > 0) {
      parts.push(
        `检测到 ${scarCount} 处伤疤触发。此行为是角色伤疤的应激反应，应延续情绪强度而非阻断。`,
      );
    }

    return parts.join('\n') || `未检测到人设冲突，继续保持当前角色弧线。`;
  }

  async getLatestDiagnosis(userId: string, novelId: string) {
    await this.checkNovel(novelId, userId);
    return this.diagnosisRepo.findOne({
      where: { novelId, userId },
      order: { createdAt: 'DESC' },
    });
  }

  async getDiagnosisHistory(userId: string, novelId: string, limit: number = 10) {
    await this.checkNovel(novelId, userId);
    return this.diagnosisRepo.find({
      where: { novelId, userId },
      order: { createdAt: 'DESC' },
      take: Math.min(limit, 50),
    });
  }

  async resolveDiagnosis(userId: string, novelId: string, diagnosisId: string) {
    await this.checkNovel(novelId, userId);

    const diagnosis = await this.diagnosisRepo.findOne({
      where: { id: diagnosisId, novelId, userId },
    });
    if (!diagnosis) throw new NotFoundException('Diagnosis not found');

    diagnosis.resolved = 1;
    diagnosis.resolvedAt = new Date().toISOString();
    diagnosis.resolvedBy = 'manual';
    await this.diagnosisRepo.save(diagnosis);

    return { success: true, message: 'Diagnosis marked as resolved' };
  }

  /** 获取最新未解决诊断（供 autopilot context_patch 注入） */
  async getLatestUnresolved(userId: string, novelId: string) {
    await this.checkNovel(novelId, userId);
    return this.diagnosisRepo.findOne({
      where: { novelId, resolved: 0, userId },
      order: { createdAt: 'DESC' },
    });
  }

  /** 检查是否需要自动触发诊断（每 N 字） */
  async shouldAutoTrigger(userId: string, novelId: string, totalWords: number): Promise<boolean> {
    const latest = await this.getLatestDiagnosis(userId, novelId);
    if (!latest) return totalWords >= MACRO_DIAGNOSIS_WORD_INTERVAL;
    return totalWords - (latest.totalWordsAtRun || 0) >= MACRO_DIAGNOSIS_WORD_INTERVAL;
  }
}
