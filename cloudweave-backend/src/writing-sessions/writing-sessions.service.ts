import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThanOrEqual } from 'typeorm';
import { WritingSession } from './writing-session.entity';

@Injectable()
export class WritingSessionsService {
  constructor(
    @InjectRepository(WritingSession)
    private readonly sessionRepo: Repository<WritingSession>,
  ) {}

  /** 记录一次写入 */
  async track(projectId: string, userId: string, wordsAdded: number) {
    const today = new Date().toISOString().split('T')[0];
    let session = await this.sessionRepo.findOne({ where: { projectId, date: today } });
    if (session) {
      session.wordsWritten += wordsAdded;
      session.chaptersModified += 1;
    } else {
      session = this.sessionRepo.create({ projectId, userId, date: today, wordsWritten: wordsAdded, chaptersModified: 1 });
    }
    return this.sessionRepo.save(session);
  }

  /** 获取写作统计 */
  async getStats(projectId: string) {
    const today = new Date().toISOString().split('T')[0];
    
    // 今日
    const todaySession = await this.sessionRepo.findOne({ where: { projectId, date: today } });
    
    // 本周（周一为起始）
    const now = new Date();
    const monday = new Date(now);
    monday.setDate(now.getDate() - now.getDay() + 1);
    const mondayStr = monday.toISOString().split('T')[0];
    
    const weekSessions = await this.sessionRepo.find({
      where: { projectId, date: MoreThanOrEqual(mondayStr) },
    });
    const weekWords = weekSessions.reduce((s, r) => s + r.wordsWritten, 0);

    // 连续天数
    const streak = await this.calcStreak(projectId);

    // 总计
    const allSessions = await this.sessionRepo.find({ where: { projectId } });
    const totalWords = allSessions.reduce((s, r) => s + r.wordsWritten, 0);

    return {
      today: todaySession?.wordsWritten || 0,
      week: weekWords,
      total: totalWords,
      streak,
    };
  }

  private async calcStreak(projectId: string): Promise<number> {
    const sessions = await this.sessionRepo.find({
      where: { projectId },
      order: { date: 'DESC' },
      take: 365,
    });
    
    if (sessions.length === 0) return 0;

    let streak = 0;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (let i = 0; i < 365; i++) {
      const checkDate = new Date(today);
      checkDate.setDate(today.getDate() - i);
      const dateStr = checkDate.toISOString().split('T')[0];
      
      if (sessions.some(s => s.date === dateStr && s.wordsWritten > 0)) {
        streak++;
      } else if (i > 0) {
        break;
      }
    }
    return streak;
  }
}
