import {
  Injectable,
  NotFoundException,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Novel } from '../novels/entities/novel.entity';
import { AntiAiRule } from './entities/anti-ai-rule.entity';
import { AntiAiWhitelist } from './entities/anti-ai-whitelist.entity';
import { AntiAiScan } from './entities/anti-ai-scan.entity';
import { CreateRuleDto } from './dto/create-rule.dto';
import { UpdateRuleDto } from './dto/update-rule.dto';
import { CreateWhitelistEntryDto } from './dto/whitelist-entry.dto';
import { ScanRequestDto } from './dto/scan-request.dto';

@Injectable()
export class AntiAiService {
  private readonly logger = new Logger(AntiAiService.name);

  constructor(
    @InjectRepository(AntiAiRule)
    private readonly ruleRepo: Repository<AntiAiRule>,
    @InjectRepository(AntiAiWhitelist)
    private readonly whitelistRepo: Repository<AntiAiWhitelist>,
    @InjectRepository(AntiAiScan)
    private readonly scanRepo: Repository<AntiAiScan>,
    @InjectRepository(Novel)
    private readonly novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // ====================== Rules CRUD ======================

  async listRules(userId: string, novelId: string, category?: string, active?: string) {
    await this.checkNovel(novelId);

    const where: any = { novelId };
    // 同时包含全局规则（novelId IS NULL）
    const rules = await this.ruleRepo.find({
      where: [
        { novelId, userId },
        { novelId: null as any },
      ],
      order: { createdAt: 'DESC' },
    });

    let result = rules;
    if (category) {
      result = result.filter(r => r.category === category);
    }
    if (active !== undefined) {
      const isActive = active === '1' || active === 'true';
      result = result.filter(r => r.isActive === (isActive ? 1 : 0));
    }

    return result;
  }

  async createRule(userId: string, novelId: string, dto: CreateRuleDto) {
    await this.checkNovel(novelId);

    // 验证正则表达式
    try {
      new RegExp(dto.pattern);
    } catch {
      throw new BadRequestException('Invalid regex pattern');
    }

    const rule = this.ruleRepo.create({
      ...dto,
      novelId: dto.novelId || novelId,
      userId,
      isActive: dto.isActive ?? 1,
    });
    return this.ruleRepo.save(rule);
  }

  async updateRule(userId: string, novelId: string, ruleId: string, dto: UpdateRuleDto) {
    await this.checkNovel(novelId);

    const rule = await this.ruleRepo.findOne({
      where: { id: ruleId, novelId, userId },
    });
    if (!rule) {
      // 也检查是否是全局规则
      const globalRule = await this.ruleRepo.findOne({
        where: { id: ruleId, novelId: null as any },
      });
      if (!globalRule) throw new NotFoundException('Rule not found');

      // 全局规则不允许更新
      throw new BadRequestException('Cannot modify global rules');
    }

    // 如果更新 pattern，验证正则
    if (dto.pattern) {
      try {
        new RegExp(dto.pattern);
      } catch {
        throw new BadRequestException('Invalid regex pattern');
      }
    }

    Object.assign(rule, dto);
    return this.ruleRepo.save(rule);
  }

  async deleteRule(userId: string, novelId: string, ruleId: string) {
    await this.checkNovel(novelId);

    const rule = await this.ruleRepo.findOne({
      where: { id: ruleId, novelId, userId },
    });
    if (!rule) {
      const globalRule = await this.ruleRepo.findOne({
        where: { id: ruleId, novelId: null as any },
      });
      if (!globalRule) throw new NotFoundException('Rule not found');
      throw new BadRequestException('Cannot delete global rules');
    }

    await this.ruleRepo.remove(rule);
    return { id: ruleId, deleted: true };
  }

  // ====================== Whitelist CRUD ======================

  async listWhitelist(userId: string, novelId: string) {
    await this.checkNovel(novelId);
    return this.whitelistRepo.find({
      where: { novelId, userId },
      order: { createdAt: 'DESC' },
    });
  }

  async addWhitelistEntry(userId: string, novelId: string, dto: CreateWhitelistEntryDto) {
    await this.checkNovel(novelId);

    const entry = this.whitelistRepo.create({
      ...dto,
      novelId,
      userId,
    });
    return this.whitelistRepo.save(entry);
  }

  async removeWhitelistEntry(userId: string, novelId: string, entryId: string) {
    await this.checkNovel(novelId);

    const entry = await this.whitelistRepo.findOne({
      where: { id: entryId, novelId, userId },
    });
    if (!entry) throw new NotFoundException('Whitelist entry not found');

    await this.whitelistRepo.remove(entry);
    return { id: entryId, deleted: true };
  }

  // ====================== Scan ======================

  async scan(userId: string, novelId: string, dto: ScanRequestDto) {
    await this.checkNovel(novelId);

    const { content, chapterNumber } = dto;

    if (!content || content.trim().length === 0) {
      throw new BadRequestException('Content cannot be empty');
    }

    // 1. 加载所有活跃规则（包括全局规则）
    const rules = await this.ruleRepo.find({
      where: [
        { novelId, userId, isActive: 1 },
        { novelId: null as any, isActive: 1 },
      ],
    });

    // 2. 加载白名单
    const whitelist = await this.whitelistRepo.find({
      where: { novelId, userId },
    });

    // 3. 构建白名单正则
    const whitelistPatterns = whitelist.map(w => {
      try {
        return new RegExp(w.pattern, 'gi');
      } catch {
        return null;
      }
    }).filter(Boolean) as RegExp[];

    // 4. 对每个规则进行扫描
    const results: AntiAiScan[] = [];

    for (const rule of rules) {
      let ruleRegex: RegExp;
      try {
        ruleRegex = new RegExp(rule.pattern, 'gi');
      } catch {
        this.logger.warn(`Invalid regex pattern in rule ${rule.id}: ${rule.pattern}`);
        continue;
      }

      // 重置 lastIndex
      ruleRegex.lastIndex = 0;

      let match: RegExpExecArray | null;
      while ((match = ruleRegex.exec(content)) !== null) {
        const matchedText = match[0];
        const position = match.index;

        // 检查是否在白名单中
        const isWhitelisted = whitelistPatterns.some(wp => {
          wp.lastIndex = 0;
          return wp.test(matchedText);
        });

        if (isWhitelisted) {
          this.logger.debug(`Whitelisted match skipped: "${matchedText}"`);
          continue;
        }

        const scan = this.scanRepo.create({
          novelId,
          userId,
          chapterNumber,
          ruleId: rule.id,
          matchedText,
          position,
          severity: rule.severity,
          handled: 0,
        });

        results.push(await this.scanRepo.save(scan));
      }
    }

    // 5. 按严重程度分类统计
    const severityCounts = {
      low: 0,
      medium: 0,
      high: 0,
      critical: 0,
    };
    for (const r of results) {
      if (r.severity in severityCounts) {
        severityCounts[r.severity]++;
      }
    }

    return {
      totalMatches: results.length,
      severityCounts,
      results,
    };
  }

  async getScanResults(userId: string, novelId: string, chapterNumber?: number) {
    await this.checkNovel(novelId);

    const where: any = { novelId, userId };
    if (chapterNumber !== undefined) {
      where.chapterNumber = chapterNumber;
    }

    return this.scanRepo.find({
      where,
      relations: ['rule'],
      order: { chapterNumber: 'ASC', position: 'ASC' },
    });
  }

  // ====================== Statistics ======================

  async getStatistics(userId: string, novelId: string) {
    await this.checkNovel(novelId);

    const scans = await this.scanRepo.find({
      where: { novelId, userId },
      order: { chapterNumber: 'ASC' },
    });

    // 按章节统计
    const byChapter: Record<number, {
      total: number;
      pending: number;
      resolved: number;
      whitelisted: number;
      low: number;
      medium: number;
      high: number;
      critical: number;
    }> = {};

    // 按严重程度统计
    const bySeverity = { low: 0, medium: 0, high: 0, critical: 0 };

    // 按分类统计（从关联规则获取，如有）
    const byCategory: Record<string, number> = {};

    for (const scan of scans) {
      // 按章节
      if (!byChapter[scan.chapterNumber]) {
        byChapter[scan.chapterNumber] = {
          total: 0, pending: 0, resolved: 0, whitelisted: 0,
          low: 0, medium: 0, high: 0, critical: 0,
        };
      }
      byChapter[scan.chapterNumber].total++;
      if (scan.handled === 0) byChapter[scan.chapterNumber].pending++;
      else if (scan.handled === 1) byChapter[scan.chapterNumber].resolved++;
      else if (scan.handled === 2) byChapter[scan.chapterNumber].whitelisted++;

      if (scan.severity in byChapter[scan.chapterNumber]) {
        byChapter[scan.chapterNumber][scan.severity]++;
      }

      // 按严重程度
      if (scan.severity in bySeverity) {
        bySeverity[scan.severity]++;
      }
    }

    // 按处理状态统计
    const byHandled = {
      pending: scans.filter(s => s.handled === 0).length,
      resolved: scans.filter(s => s.handled === 1).length,
      whitelisted: scans.filter(s => s.handled === 2).length,
    };

    return {
      totalScans: scans.length,
      bySeverity,
      byHandled,
      byChapter,
    };
  }
}
