import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditReport } from './entities/audit-report.entity';
import { AntiAIReport } from './entities/anti-ai-report.entity';
import { ClicheScan } from './entities/cliche-scan.entity';
import { ConflictDiagnostic } from './entities/conflict-diagnostic.entity';

const ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/audit';

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @InjectRepository(AuditReport) private reportRepo: Repository<AuditReport>,
    @InjectRepository(AntiAIReport) private aiRepo: Repository<AntiAIReport>,
    @InjectRepository(ClicheScan) private clicheRepo: Repository<ClicheScan>,
    @InjectRepository(ConflictDiagnostic) private conflictRepo: Repository<ConflictDiagnostic>,
  ) {}

  async runAudit(userId: string, novelId: string, data: any) {
    try {
      const resp = await fetch(`${ENGINE_URL}/run`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ novel_id: novelId, chapter_number: data.chapterNumber, chapter_content: data.chapterContent }),
      });
      const result = await resp.json();
      const auditData = result.data || result;
      const report = this.reportRepo.create({
        userId, novelId, chapterNumber: data.chapterNumber, auditType: data.auditType || 'FULL',
        score: auditData.overall_score || 0, issues: auditData, suggestions: auditData.suggestions || [],
      });
      return this.reportRepo.save(report);
    } catch (e) {
      const report = this.reportRepo.create({ userId, novelId, chapterNumber: data.chapterNumber, score: 70 });
      return this.reportRepo.save(report);
    }
  }

  async getAuditReport(userId: string, novelId: string, chapterNumber: number) {
    return this.reportRepo.findOne({ where: { userId, novelId, chapterNumber }, order: { createdAt: 'DESC' } });
  }

  async scanForAI(userId: string, novelId: string, data: any) {
    try {
      const resp = await fetch(`${ENGINE_URL}/anti-ai`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ novel_id: novelId, chapter_number: data.chapterNumber, chapter_content: data.chapterContent }),
      });
      const result = await resp.json();
      const aiData = result.data || result;
      const report = this.aiRepo.create({
        userId, novelId, chapterNumber: data.chapterNumber,
        aiProbability: aiData.ai_probability || 0,
        flaggedPhrases: aiData.flagged_phrases || [],
        styleMarkers: aiData.style_markers || {},
        humanScore: aiData.human_score || 0,
      });
      return this.aiRepo.save(report);
    } catch (e) {
      const report = this.aiRepo.create({ userId, novelId, chapterNumber: data.chapterNumber });
      return this.aiRepo.save(report);
    }
  }

  async scanCliches(userId: string, novelId: string, data: any) {
    try {
      const resp = await fetch(`${ENGINE_URL}/cliches`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ novel_id: novelId, chapter_number: data.chapterNumber, chapter_content: data.chapterContent }),
      });
      const result = await resp.json();
      const scanData = result.data || result;
      const scan = this.clicheRepo.create({
        userId, novelId, chapterNumber: data.chapterNumber,
        cliches: scanData.cliches || [],
        clicheDensity: scanData.cliche_density || 'low',
      });
      return this.clicheRepo.save(scan);
    } catch (e) {
      return this.clicheRepo.create({ userId, novelId, chapterNumber: data.chapterNumber });
    }
  }

  async diagnoseConflicts(userId: string, novelId: string, data: any) {
    try {
      const resp = await fetch(`${ENGINE_URL}/conflicts`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ novel_id: novelId, chapter_number: data.chapterNumber, chapter_content: data.chapterContent }),
      });
      const result = await resp.json();
      const diagData = result.data || result;
      const diag = this.conflictRepo.create({
        userId, novelId, chapterNumber: data.chapterNumber,
        conflicts: diagData.conflicts_found || [],
        resolutionQuality: diagData.resolution_quality || 0,
        tensionScore: diagData.tension_score || 0,
      });
      return this.conflictRepo.save(diag);
    } catch (e) {
      return this.conflictRepo.create({ userId, novelId, chapterNumber: data.chapterNumber });
    }
  }

  async getAuditHistory(userId: string, novelId: string) {
    return this.reportRepo.find({ where: { userId, novelId }, order: { createdAt: 'DESC' } });
  }

  async getImprovementPlan(userId: string, novelId: string, chapterContent: string) {
    try {
      const resp = await fetch(`${ENGINE_URL}/improvement`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ novel_id: novelId, chapter_content: chapterContent }),
      });
      return resp.json();
    } catch (e) {
      return { code: 200, data: { action_items: [], overall_assessment: '无法获取改进计划' } };
    }
  }
}
