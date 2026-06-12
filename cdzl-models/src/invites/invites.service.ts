import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Invite, InviteStatus } from './invite.entity';

@Injectable()
export class InvitesService {
  private readonly logger = new Logger(InvitesService.name);

  constructor(
    @InjectRepository(Invite)
    private readonly inviteRepo: Repository<Invite>,
  ) {}

  async findAll(params?: { page?: number; pageSize?: number; creatorId?: number }) {
    const page = params?.page || 1;
    const pageSize = Math.min(params?.pageSize || 20, 100);
    const qb = this.inviteRepo.createQueryBuilder('invite');
    if (params?.creatorId) {
      qb.andWhere('invite.creatorId = :creatorId', { creatorId: params.creatorId });
    }
    qb.orderBy('invite.id', 'DESC').skip((page - 1) * pageSize).take(pageSize);
    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, pageSize };
  }

  /** 为用户生成邀请码 */
  async generate(creatorId: number, reward?: number, newUserReward?: number): Promise<Invite> {
    const code = this.generateCode();
    const invite = this.inviteRepo.create({
      code,
      creatorId,
      reward: reward ?? 100000,
      newUserReward: newUserReward ?? 50000,
      status: InviteStatus.ACTIVE,
    } as Invite);
    const saved = await this.inviteRepo.save(invite as Invite);
    this.logger.log(`生成邀请码: ${code} (用户 #${creatorId})`);
    return saved as Invite;
  }

  /** 验证并使用邀请码 */
  async redeem(code: string, userId: number): Promise<{ reward: number; newUserReward: number }> {
    const invite = await this.inviteRepo.findOne({ where: { code } });
    if (!invite) {
      throw new BadRequestException('邀请码不存在');
    }

    if (invite.status !== InviteStatus.ACTIVE) {
      throw new BadRequestException('邀请码已使用或已禁用');
    }

    if (invite.creatorId === userId) {
      throw new BadRequestException('不能使用自己的邀请码');
    }

    // 标记使用
    invite.usedBy = userId;
    invite.usedAt = new Date();
    invite.status = InviteStatus.USED;
    await this.inviteRepo.save(invite);

    this.logger.log(`邀请码兑换: ${code} (邀请人 #${invite.creatorId} → 被邀请人 #${userId})`);
    return { reward: invite.reward, newUserReward: invite.newUserReward };
  }

  async getStats(creatorId: number) {
    const total = await this.inviteRepo.count({ where: { creatorId } });
    const used = await this.inviteRepo.count({ where: { creatorId, status: InviteStatus.USED } });
    return { total, used, active: total - used };
  }

  async remove(id: number): Promise<void> {
    const invite = await this.inviteRepo.findOne({ where: { id } });
    if (!invite) throw new NotFoundException(`邀请 #${id} 不存在`);
    await this.inviteRepo.remove(invite);
  }

  private generateCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }
}
