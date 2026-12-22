import { BadRequestException, Body, ConflictException, Controller, Get, Header, Param,
  ParseUUIDPipe, Put, Req, UnauthorizedException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { readModelBudget } from './model-budget';
import { Roles } from '../common/guards/jwt-auth.guard';

type Principal = { user?: { id?: string; role?: string } };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CAPACITY = /^(0|[1-9]\d{0,18})$/;
const PERIODS = new Set(['lifetime', 'daily', 'monthly']);

/**
 * Model budget management. Budget rows live in the gateway database because
 * enforcement happens in the gateway hot path; the platform admin UI calls these
 * endpoints through the same /api/v1/models channel as the usage queries.
 */
@ApiTags('模型额度')
@ApiBearerAuth()
@Controller('api/v1/models/budgets')
export class ModelBudgetController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  @Get('me')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '当前登录账号的模型额度与已用量' })
  async mine(@Req() req: Principal) {
    const owner = req.user?.id;
    if (typeof owner !== 'string' || !owner.trim()) throw new UnauthorizedException();
    return { owner, ...await readModelBudget(this.db, owner) };
  }

  @Get(':owner')
  @Roles('admin')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '按账号查看模型额度（管理员）' })
  async one(@Param('owner', ParseUUIDPipe) owner: string) {
    return { owner, ...await readModelBudget(this.db, owner) };
  }

  @Put(':owner')
  @Roles('admin')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: '设置模型额度（管理员，带版本冲突检查）' })
  async set(@Param('owner', ParseUUIDPipe) owner: string, @Req() req: Principal,
    @Body() body: Record<string, unknown>) {
    const actor = req.user?.id;
    if (typeof actor !== 'string' || !UUID.test(actor)) throw new UnauthorizedException();
    const keys = body && typeof body === 'object' && !Array.isArray(body) ? Object.keys(body).sort().join(',') : '';
    const { period, tokenCapacity, imageCapacity, revision, reason } = (body ?? {}) as Record<string, unknown>;
    if (keys !== 'imageCapacity,period,reason,revision,tokenCapacity' ||
        typeof period !== 'string' || !PERIODS.has(period) ||
        (tokenCapacity !== null && (typeof tokenCapacity !== 'string' || !CAPACITY.test(tokenCapacity))) ||
        (imageCapacity !== null && (typeof imageCapacity !== 'string' || !CAPACITY.test(imageCapacity))) ||
        typeof revision !== 'string' || !CAPACITY.test(revision) ||
        typeof reason !== 'string' || !reason.trim() || reason.length > 200) {
      throw new BadRequestException('请提供有效的额度、周期、版本和变更原因');
    }
    const note = reason.trim();
    return this.db.transaction('READ COMMITTED', async tx => {
      const [current] = await tx.query(`SELECT revision::text AS revision, period,
        token_capacity::text AS "tokenCapacity", image_capacity::text AS "imageCapacity"
        FROM resource_model_budgets WHERE owner_id = $1 FOR UPDATE`, [owner]);
      if ((current?.revision ?? '0') !== revision) throw new ConflictException('额度已变化，请刷新后重新确认');
      if (current && current.period === period &&
          current.tokenCapacity === tokenCapacity && current.imageCapacity === imageCapacity) {
        return { owner, changed: false, revision, ...await readModelBudget(tx, owner) };
      }
      const [saved] = await tx.query(`INSERT INTO resource_model_budgets
          (owner_id, period, token_capacity, image_capacity, updated_by)
          VALUES ($1, $2, $3, $4, $5)
          ON CONFLICT (owner_id) DO UPDATE SET period = EXCLUDED.period,
            token_capacity = EXCLUDED.token_capacity, image_capacity = EXCLUDED.image_capacity,
            revision = resource_model_budgets.revision + 1, updated_by = EXCLUDED.updated_by,
            updated_at = CURRENT_TIMESTAMP
          RETURNING revision::text AS revision`,
        [owner, period, tokenCapacity, imageCapacity, actor]);
      await tx.query(`INSERT INTO resource_model_budget_changes
          (owner_id, revision, actor_id, previous_period, previous_token_capacity,
            previous_image_capacity, period, token_capacity, image_capacity, reason)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [owner, saved.revision, actor, current?.period ?? null,
          current?.tokenCapacity ?? null, current?.imageCapacity ?? null,
          period, tokenCapacity, imageCapacity, note]);
      return { owner, changed: true, revision: saved.revision, ...await readModelBudget(tx, owner) };
    });
  }
}
