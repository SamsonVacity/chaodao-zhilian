import { Injectable, Logger, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TokenGrant } from './grant.entity';
import { TokensService } from '../tokens/tokens.service';
import { TokenEventBus } from '../tokens/token-event-bus.service';
import { LogsBufferService } from '../logs/logs-buffer.service';
import { TokenRevokedPayload } from '../tokens/token-events';
import { Channel } from '../channels/channel.entity';
import { CustomModel } from '../models/custom-model.entity';
import { Ability } from '../abilities/ability.entity';
import { AbilitiesService } from '../abilities/abilities.service';

export interface DramaSlotInput {
  token_id?: number;
  model?: string;
}

export interface DramaModelApplyDto {
  // 新版统一槽位：文本模型 + 图片模型（不区分本地/云端）
  text?: DramaSlotInput | null;
  image?: DramaSlotInput | null;
  // 旧版四槽位兼容（未刷新页面提交时按旧逻辑兜底）
  local_text?: DramaSlotInput | null;
  cloud_text?: DramaSlotInput | null;
  local_image?: DramaSlotInput | null;
  cloud_image?: DramaSlotInput | null;
  image_source?: 'local' | 'cloud';
  cloud_allow?: boolean;
}

export interface GrantTargetInfo {
  key: string;
  label: string;
  mode: string;
  desc?: string;
  fields: string[];
  authorized: boolean;
  applied_at?: string;
  model?: string;
  base_url?: string;
}

export interface ApplyGrantDto {
  target: string;
  base_url?: string;
  model?: string;
  provider?: string;
  max_tokens?: number;
}

@Injectable()
export class GrantsService {
  private readonly logger = new Logger(GrantsService.name);

  /** 授权下发代理（cdzl-grant）的地址，只在本机回环 */
  private readonly grantEndpoint =
    process.env.GRANT_ENDPOINT || 'http://127.0.0.1:8791';
  private readonly grantToken = process.env.GRANT_AUTH_TOKEN || '';

  constructor(
    @InjectRepository(TokenGrant)
    private readonly grantRepo: Repository<TokenGrant>,
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    @InjectRepository(CustomModel)
    private readonly customModelRepo: Repository<CustomModel>,
    @InjectRepository(Ability)
    private readonly abilityRepo: Repository<Ability>,
    private readonly abilitiesService: AbilitiesService,
    private readonly tokensService: TokensService,
    private readonly logsBufferService: LogsBufferService,
    private readonly eventBus: TokenEventBus,
  ) {
    // 订阅令牌失效事件：令牌一失效，下游授权自动撤销
    this.eventBus.onRevoked((payload) => this.onTokenRevoked(payload));
  }

  // ---------- 与下发代理通信 ----------

  private async callGrant(path: string, body?: any, method = 'GET'): Promise<any> {
    const url = `${this.grantEndpoint}${path}`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.grantToken) headers['Authorization'] = `Bearer ${this.grantToken}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const resp = await fetch(url, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      const text = await resp.text();
      try {
        return JSON.parse(text);
      } catch {
        return { ok: resp.ok, error: text.slice(0, 300) };
      }
    } catch (e: any) {
      return { ok: false, error: `连不上授权下发代理（${this.grantEndpoint}）：${e?.message || e}` };
    } finally {
      clearTimeout(timer);
    }
  }

  // ---------- 查询 ----------

  /** 可授权的目标应用清单（含当前授权状态） */
  async listTargets(): Promise<GrantTargetInfo[]> {
    const res = await this.callGrant('/api/targets');
    if (!res?.ok) {
      this.logger.warn(`获取目标清单失败：${res?.error || '未知错误'}`);
      return [];
    }
    return res.targets || [];
  }

  /** 授权记录列表 */
  async findAll(params?: { tokenId?: number; targetKey?: string; status?: string }) {
    const qb = this.grantRepo.createQueryBuilder('g');
    if (params?.tokenId) qb.andWhere('g.tokenId = :tokenId', { tokenId: params.tokenId });
    if (params?.targetKey) qb.andWhere('g.targetKey = :targetKey', { targetKey: params.targetKey });
    if (params?.status) qb.andWhere('g.status = :status', { status: params.status });
    qb.orderBy('g.id', 'DESC');
    const data = await qb.getMany();

    // 补上令牌当前状态，便于界面显示「令牌已停用但授权还在」
    for (const g of data) {
      const token = await this.tokensService.findOne(g.tokenId).catch(() => null);
      (g as any).tokenStatus = token?.status;
      (g as any).tokenKeyMasked = token?.key
        ? `${token.key.slice(0, 8)}****${token.key.slice(-4)}`
        : null;
    }
    return data;
  }

  // ---------- 授权 ----------

  /**
   * 把令牌授权给某个应用服务：写入目标配置并使其生效。
   *
   * 走 cdzl-grant 代理下发，因为 models 服务在容器里，
   * 看不到宿主机文件也没法重启宿主机上的服务。
   */
  async apply(
    tokenId: number,
    dto: ApplyGrantDto,
    operator?: { id?: string; username?: string; nickname?: string },
  ): Promise<TokenGrant> {
    const token = await this.tokensService.findOne(tokenId);
    if (!token) throw new NotFoundException(`令牌 #${tokenId} 不存在`);

    const targets = await this.listTargets();
    const target = targets.find((t) => t.key === dto.target);
    if (!target) {
      throw new BadRequestException(
        `未知或不可授权的目标：${dto.target}（可用：${targets.map((t) => t.key).join(', ') || '无'}）`,
      );
    }

    // 模型名：优先用令牌对外暴露的 modelName，其次用令牌允许的模型列表第一个
    const model = dto.model || token.modelName || (token.models || '').split(',')[0]?.trim();
    if (!model) {
      throw new BadRequestException('该令牌未设置对外模型名，无法下发。请先编辑令牌填写「对外模型名称」');
    }

    const baseUrl = dto.base_url || this.defaultBaseUrl();
    const res = await this.callGrant(
      '/api/apply',
      {
        target: dto.target,
        values: {
          base_url: baseUrl,
          api_key: token.key,
          model,
          provider: dto.provider || 'gateway',
          ...(dto.max_tokens ? { max_tokens: String(dto.max_tokens) } : {}),
        },
      },
      'POST',
    );

    if (!res?.ok) {
      this.logger.error(`授权下发失败 target=${dto.target}: ${res?.error}`);
      // 失败也要留一条记录，便于用户看到哪一步没成
      const failed = this.grantRepo.create({
        tokenId: token.id,
        tokenName: token.name,
        targetKey: dto.target,
        targetLabel: target.label,
        model,
        baseUrl,
        status: 'failed',
        grantedBy: operator?.id || null,
        grantedByName: operator?.nickname || operator?.username || null,
        message: res?.error || '下发失败',
      } as Partial<TokenGrant>);
      await this.grantRepo.save(failed);
      throw new BadRequestException(`授权下发失败：${res?.error || '未知错误'}`);
    }

    // 覆盖式授权：同一个目标只保留一条 active 记录。
    // 注意不能排除「同一令牌」—— 同一个令牌重复授权同一目标时，
    // 旧记录也必须撤销，否则列表里会堆出多条 active（看起来像重复授权）。
    await this.grantRepo
      .createQueryBuilder()
      .update(TokenGrant)
      .set({ status: 'revoked', revokedAt: new Date() })
      .where('targetKey = :t AND status = :s', {
        t: dto.target,
        s: 'active',
      })
      .execute();

    const saved = this.grantRepo.create({
      tokenId: token.id,
      tokenName: token.name,
      targetKey: dto.target,
      targetLabel: target.label,
      model,
      baseUrl,
      status: 'active',
      grantedBy: operator?.id || null,
      grantedByName: operator?.nickname || operator?.username || null,
      message: res?.applied?.length
        ? `已下发字段：${res.applied.join(', ')}`
        : '已下发',
    } as Partial<TokenGrant>);
    const record = (await this.grantRepo.save(saved)) as TokenGrant;

    await this.logsBufferService.add({
      type: 'grant',
      model: model,
      tokenId: token.id,
      tokenName: token.name,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      success: true,
      errorMessage: `授权 ${target.label}（${dto.target}）使用令牌 ${token.name}`,
      userIp: operator?.id,
    });

    // 若从令牌管理页直接授权给短剧工坊，同步刷新四槽位里的主文本绑定信息，
    // 使下次打开统一设置时看到的与最新授权一致。
    if (dto.target === 'drama-workshop') {
      try {
        const cfgRes = await this.callGrant('/api/llm-config', undefined, 'GET');
        const mb = cfgRes?.ok && cfgRes.config?.model_bindings && typeof cfgRes.config.model_bindings === 'object'
          ? { ...cfgRes.config.model_bindings }
          : {};
        const opts = await this.getDramaModelOptions({ role: 'admin' });
        const inLocal = opts.pools.localText.some((x) => x.name === model);
        const entry = { token_id: token.id, token_name: token.name, model };
        if (inLocal || !opts.pools.cloudText.some((x) => x.name === model)) {
          mb.local_text = entry;
        } else {
          mb.cloud_text = entry;
          mb.main_is_cloud = true;
        }
        await this.callGrant('/api/llm-patch', { values: { model_bindings: mb } }, 'POST');
      } catch (e: any) {
        this.logger.warn(`同步主文本绑定元信息失败（不影响下发）：${e?.message || e}`);
      }
    }

    return record;
  }

  /** 撤销授权：清理目标侧配置 */
  async revoke(id: number, operator?: { id?: string; username?: string; nickname?: string }) {
    const grant = await this.grantRepo.findOne({ where: { id } });
    if (!grant) throw new NotFoundException(`授权记录 #${id} 不存在`);
    if (grant.status === 'revoked') return grant;

    const res = await this.callGrant('/api/revoke', { target: grant.targetKey }, 'POST');
    if (!res?.ok) {
      grant.message = `撤销失败：${res?.error || '未知错误'}`;
      await this.grantRepo.save(grant);
      throw new BadRequestException(`撤销失败：${res?.error || '未知错误'}`);
    }

    grant.status = 'revoked';
    grant.revokedAt = new Date();
    grant.message = '已撤销';
    await this.grantRepo.save(grant);

    await this.logsBufferService.add({
      type: 'grant',
      model: grant.model,
      tokenId: grant.tokenId,
      tokenName: grant.tokenName,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      success: true,
      errorMessage: `撤销 ${grant.targetLabel}（${grant.targetKey}）对令牌 ${grant.tokenName} 的授权`,
      userIp: operator?.id,
    });

    return grant;
  }

  // ---------- 令牌失效联动 ----------

  /**
   * 令牌被删除或禁用时，把所有依赖它的下游授权一并撤销。
   * 不这么做的话，令牌虽然失效了，目标应用手里的旧密钥却还能继续用 ——
   * 等于「禁用」这个动作名存实亡。
   */
  async onTokenRevoked(payload: TokenRevokedPayload) {
    try {
      const grants = await this.grantRepo.find({
        where: { tokenId: payload.tokenId, status: 'active' },
      });
      for (const g of grants) {
        const res = await this.callGrant('/api/revoke', { target: g.targetKey }, 'POST');
        g.status = res?.ok ? 'revoked' : 'failed';
        g.revokedAt = new Date();
        g.message = res?.ok
          ? `令牌${payload.deleted ? '已删除' : '已禁用'}，自动撤销授权`
          : `令牌已失效但撤销下发失败：${res?.error || '未知错误'}`;
        await this.grantRepo.save(g);
        this.logger.warn(
          `令牌 ${payload.tokenName} 失效，已自动撤销 ${g.targetKey} 的授权（${g.message}）`,
        );
      }

      // 其它引用了该令牌的槽位（统一图片槽位 / 旧版非主文本槽位）同步清掉
      const slotsToCheck = [
        ...(grants.length ? [] : ['text']),
        'image', 'cloud_text', 'local_image', 'cloud_image',
      ];
      for (const slotKey of slotsToCheck) {
        await this.clearSlotOnRevoked(slotKey, payload.tokenId);
      }
    } catch (e: any) {
      this.logger.error(`令牌失效联动撤销异常：${e?.message || e}`);
    }
  }

  /** 网关自身的接入地址（下发给应用用） */
  private defaultBaseUrl(): string {
    const explicit = process.env.GRANT_TARGET_BASE_URL;
    if (explicit) return explicit;
    // 应用都在 .88 本机，走回环即可；对外访问用公网域名
    return process.env.GRANT_PUBLIC_BASE_URL || 'http://127.0.0.1:18003/v1';
  }

  // ---------- 短剧工坊「本地推理 / 云端API × 文本 / 图片」四槽位绑定 ----------

  private parseModels(raw: any): string[] {
    const text = String(raw || '').trim();
    if (!text) return [];
    if (text.startsWith('[')) {
      try {
        const arr = JSON.parse(text);
        if (Array.isArray(arr)) return arr.map((m) => String(m).trim()).filter(Boolean);
      } catch { /* fallback */ }
    }
    return text.split(',').map((m) => m.trim()).filter(Boolean);
  }

  private isAdminUser(user?: { id?: string; role?: string }): boolean {
    return user?.role === 'admin' || user?.role === 'maintainer';
  }

  /** 渠道是否属于本地推理：type=local/ollama/vllm 等，或接入地址指向本机/局域网 */
  private isLocalChannel(ch: Channel): boolean {
    const t = String(ch.type || '').toLowerCase();
    if (['local', 'ollama', 'vllm', 'localai', 'lmstudio'].includes(t)) return true;
    try {
      const host = new URL(ch.baseUrl || '').hostname;
      if (['localhost', '127.0.0.1', '::1', 'host.docker.internal'].includes(host)) return true;
      if (host.startsWith('192.168.') || host.startsWith('10.')) return true;
      if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
    } catch { /* ignore */ }
    return false;
  }

  private hostOf(raw?: string | null): string {
    try { return new URL(String(raw || '')).hostname.toLowerCase(); } catch { return ''; }
  }

  private looksLikeImage(name: string, cmType?: string | null): boolean {
    const t = String(cmType || '').toLowerCase();
    if (t === 'image') return true;
    if (['chat', 'multimodal', 'audio', 'video', 'embedding'].includes(t)) return false;
    return /(image|img|flux|sdxl|sd-|dall-e|imagen|seedream|cogview|kolors|draw)/i.test(name);
  }

  /**
   * 统一设置的模型选项：本地/云端 × 文本/图片四个模型池 + 当前用户可用令牌。
   * 只列网关启用渠道能路由的模型（abilities）；custom_models 目录里属于启用渠道
   * 但还没加进渠道 models 的图片模型也列出来（ready=false，保存时自动接入渠道）。
   */
  async getDramaModelOptions(user?: { id?: string; role?: string }) {
    const channels = await this.channelRepo.find({ where: { status: 1 } });
    const chMap = new Map<number, Channel>(channels.map((c) => [c.id, c]));
    const cms = await this.customModelRepo.find({ where: { status: 1 } as any });
    const cmMap = new Map<string, CustomModel>(cms.map((m) => [m.name, m]));

    const rows = await this.abilityRepo
      .createQueryBuilder('a')
      .select('a.model', 'model')
      .addSelect('a.channelId', 'channelId')
      .where('a.enabled = true')
      .getRawMany<{ model: string; channelId: number }>();

    type Item = { name: string; ready: boolean; channel_id: number };
    const pools: {
      text: Item[]; image: Item[];
      localText: Item[]; cloudText: Item[]; localImage: Item[]; cloudImage: Item[];
    } = {
      text: [], image: [],
      localText: [], cloudText: [], localImage: [], cloudImage: [],
    };
    const seen = new Set<string>();
    const push = (bucket: Item[], model: string, ready: boolean, channelId: number) => {
      const key = `${bucket === pools.localText ? 'lt' : bucket === pools.cloudText ? 'ct' : bucket === pools.localImage ? 'li' : 'ci'}:${model}`;
      if (seen.has(key)) return;
      seen.add(key);
      bucket.push({ name: model, ready, channel_id: channelId });
    };

    for (const r of rows) {
      const ch = chMap.get(Number(r.channelId));
      if (!ch || !r.model) continue;
      const cm = cmMap.get(r.model);
      const isLocal = this.isLocalChannel(ch);
      const isImg = this.looksLikeImage(r.model, cm?.type);
      if (isImg) push(isLocal ? pools.localImage : pools.cloudImage, r.model, true, ch.id);
      else push(isLocal ? pools.localText : pools.cloudText, r.model, true, ch.id);
    }

    // 目录里登记了、且能匹配到启用渠道的图片模型：允许直接选，保存时自动加进渠道并建路由
    for (const cm of cms) {
      if (String(cm.type || '').toLowerCase() !== 'image') continue;
      if (pools.localImage.some((x) => x.name === cm.name) || pools.cloudImage.some((x) => x.name === cm.name)) continue;
      const chHost = this.hostOf(cm.baseUrl);
      if (!chHost) continue;
      const ch = channels.find((c) => this.hostOf(c.baseUrl) === chHost);
      if (!ch) continue;
      push(this.isLocalChannel(ch) ? pools.localImage : pools.cloudImage, cm.name, false, ch.id);
    }

    // 统一文本/图片模型池：合并本地与外部 API 渠道并按模型名去重（底层统一走模型网关按模型名路由）
    const mergeDedup = (a: Item[], b: Item[]): Item[] => {
      const m = new Map<string, Item>();
      for (const it of [...a, ...b]) {
        const prev = m.get(it.name);
        if (!prev || (!prev.ready && it.ready)) m.set(it.name, it);
      }
      return [...m.values()];
    };
    pools.text = mergeDedup(pools.localText, pools.cloudText);
    pools.image = mergeDedup(pools.localImage, pools.cloudImage);

    for (const arr of Object.values(pools)) {
      arr.sort((a, b) => (a.ready !== b.ready ? (a.ready ? -1 : 1) : a.name.localeCompare(b.name)));
    }

    const isAdmin = this.isAdminUser(user);
    if (!isAdmin && !user?.id) {
      return { pools, tokens: [], activeGrant: null };
    }
    const res = await this.tokensService.findAll({
      page: 1,
      pageSize: 200,
      linkedUserId: isAdmin ? undefined : String(user?.id),
    });
    const tokens = (res.data || []).map((t: any) => ({
      id: t.id,
      name: t.name,
      status: t.status,
      models: t.models || '',
      modelName: t.modelName || '',
      unlimitedQuota: !!t.unlimitedQuota,
      remainQuota: String(t.remainQuota ?? 0),
      usedQuota: String(t.usedQuota ?? 0),
      expiredTime: t.expiredTime ?? -1,
    }));

    const activeGrants = await this.grantRepo.find({
      where: { targetKey: 'drama-workshop', status: 'active' },
      order: { id: 'DESC' },
      take: 1,
    });

    return { pools, tokens, activeGrant: activeGrants[0] || null };
  }

  /** 自动把模型补进渠道 models 并重建路由能力（只用于原本未 ready 的图片模型） */
  private async ensureChannelModel(channelId: number, model: string): Promise<boolean> {
    const ch = await this.channelRepo.findOne({ where: { id: channelId, status: 1 } });
    if (!ch) throw new BadRequestException(`渠道 #${channelId} 不存在或未启用`);
    const list = this.parseModels(ch.models);
    if (list.includes(model)) return false;
    ch.models = JSON.stringify([...list, model]);
    await this.channelRepo.save(ch);
    await this.abilitiesService.rebuildAbilities(ch);
    return true;
  }

  private cleanSlot(raw?: DramaSlotInput | null): { tokenId: number; model: string } | null {
    const model = String(raw?.model || '').trim();
    if (!model) return null;
    const tokenId = Number(raw?.token_id);
    if (!Number.isFinite(tokenId) || tokenId <= 0) {
      throw new BadRequestException(`模型 ${model} 需要选择一个令牌`);
    }
    return { tokenId, model };
  }

  /**
   * 把统一设置的「文本模型 + 图片模型」一次性应用到短剧工坊（不再区分本地推理/云端API）。
   * 所有模型都经模型网关统一路由；密钥只从令牌记录读取并直接下发到 sidecar，不经过前端。
   * 同时兼容旧前端提交的四槽位字段：自动收敛为一个主文本模型和一个图片模型。
   */
  async applyDramaModelConfig(body: DramaModelApplyDto, user?: { id?: string; role?: string; nickname?: string; username?: string }) {
    const options = await this.getDramaModelOptions(user);
    const inPool = (list: Array<{ name: string }>, m: string) => list.some((x) => x.name === m);

    // 新槽位优先；旧前端四槽位回退收敛（主文本取本地或云端已选者，图片按 image_source 选一个）
    const legacyText = this.cleanSlot(body?.local_text) || this.cleanSlot(body?.cloud_text);
    const legacyLt = this.cleanSlot(body?.local_image);
    const legacyCi = this.cleanSlot(body?.cloud_image);
    const legacyImg = body?.image_source === 'cloud' ? (legacyCi || legacyLt) : (legacyLt || legacyCi);

    const slots = {
      text: body?.text !== undefined ? this.cleanSlot(body.text) : legacyText,
      image: body?.image !== undefined ? this.cleanSlot(body.image) : legacyImg,
    };
    if (!slots.text) {
      throw new BadRequestException('请选择一个文本模型');
    }

    const checks: Array<[string, { tokenId: number; model: string } | null, Array<{ name: string }>]> = [
      ['文本模型', slots.text, options.pools.text],
      ['图片模型', slots.image, options.pools.image],
    ];
    for (const [label, slot, pool] of checks) {
      if (slot && !inPool(pool, slot.model)) {
        throw new BadRequestException(`${label}选择的模型「${slot.model}」不在网关可用模型范围内`);
      }
    }

    const isAdmin = this.isAdminUser(user);
    const tokenCache = new Map<number, any>();
    const getCheckedToken = async (tokenId: number) => {
      if (tokenCache.has(tokenId)) return tokenCache.get(tokenId);
      const token = await this.tokensService.findOne(tokenId);
      if (!isAdmin && token.linkedUserId && token.linkedUserId !== String(user?.id || '')) {
        throw new ForbiddenException(`没有权限使用令牌「${token.name}」`);
      }
      if (token.status !== 1) {
        throw new BadRequestException(`令牌「${token.name}」未处于启用状态，请到「令牌管理」启用后再保存`);
      }
      if (token.expiredTime && token.expiredTime > 0 && token.expiredTime * 1000 <= Date.now()) {
        throw new BadRequestException(`令牌「${token.name}」已过期，请到「令牌管理」延期`);
      }
      tokenCache.set(tokenId, token);
      return token;
    };

    // 先收集两个槽位涉及的令牌并校验权限，再执行任何写操作，避免半路失败写一半
    for (const slot of Object.values(slots)) {
      if (slot) await getCheckedToken(slot.tokenId);
    }

    const addedTokenModels: string[] = [];
    const addedChannelModels: string[] = [];
    const ensureWhitelist = async (slot: { tokenId: number; model: string } | null) => {
      if (!slot) return null;
      const token = tokenCache.get(slot.tokenId) || (await getCheckedToken(slot.tokenId));
      const allowed = this.parseModels(token.models);
      if (allowed.length > 0 && !allowed.includes(slot.model)) {
        const next = [...allowed, slot.model];
        await this.tokensService.update(token.id, { models: next.join(',') } as any);
        token.models = next.join(',');
        addedTokenModels.push(`${token.name} ← ${slot.model}`);
      }
      return token;
    };

    for (const slot of Object.values(slots)) await ensureWhitelist(slot);

    // 未 ready 的图片模型：自动加进对应渠道的 models 并重建 abilities
    if (slots.image) {
      const item = options.pools.image.find((x) => x.name === slots.image!.model) as any;
      if (item && item.ready === false) {
        if (await this.ensureChannelModel(item.channel_id, slots.image.model)) {
          addedChannelModels.push(slots.image.model);
        }
      }
    }

    const baseUrl = this.defaultBaseUrl();
    const values: Record<string, any> = {};

    // 1) 文本模型（唯一主模型）：所有流水线阶段、音乐、门禁修复、问答统一走它
    const mainSlot = slots.text;
    const mainToken = tokenCache.get(mainSlot.tokenId)!;
    values.llm_base_url = baseUrl;
    values.llm_api_key = mainToken.key;
    values.llm_model = mainSlot.model;
    values.llm_provider = 'gateway';
    values.clear_stage_models = true; // 收敛旧的逐阶段模型覆盖，统一跟随主模型（输出上限不动）

    // 不再维护第二套「云端增强」模型，清空旧 cloud_* 配置避免生成时本地/云端分流
    values.cloud_allow = false;
    values.cloud_model = '';
    values.cloud_base_url = '';
    values.cloud_api_key = '';
    values.cloud_mode = 'ask';

    // 2) 图片模型（唯一图片槽位）
    const activeImgSlot = slots.image;
    if (activeImgSlot) {
      const it = tokenCache.get(activeImgSlot.tokenId)!;
      values.image_model = activeImgSlot.model;
      values.image_base_url = baseUrl;
      values.image_api_key = it.key;
    } else {
      values.image_model = '';
      values.image_base_url = '';
      values.image_api_key = '';
    }

    const meta = (slot: { tokenId: number; model: string } | null) => {
      if (!slot) return null;
      const t = tokenCache.get(slot.tokenId)!;
      return { token_id: t.id, token_name: t.name, model: slot.model };
    };
    const textMeta = meta(slots.text);
    const imgMeta = meta(slots.image);
    values.model_bindings = {
      text: textMeta,
      image: imgMeta,
      // 旧字段镜像：兼容未刷新的旧页面与旧调用方读取
      local_text: textMeta,
      cloud_text: null,
      local_image: imgMeta,
      cloud_image: null,
      image_source: '',
      main_is_cloud: false,
      updated_at: new Date().toISOString(),
    };

    const res = await this.callGrant('/api/llm-patch', { values }, 'POST');
    if (!res?.ok) {
      this.logger.error(`短剧模型设置下发失败: ${res?.error}`);
      throw new BadRequestException(`下发到短剧工坊失败：${res?.error || '授权下发代理未响应'}`);
    }

    // 主文本登记到 token_grants：保持与令牌管理「授权应用 / 本令牌已授权 / 令牌禁用自动撤销」一致
    await this.grantRepo
      .createQueryBuilder()
      .update(TokenGrant)
      .set({ status: 'revoked', revokedAt: new Date() })
      .where('targetKey = :t AND status = :s', { t: 'drama-workshop', s: 'active' })
      .execute();

    const record = await this.grantRepo.save(
      this.grantRepo.create({
        tokenId: mainToken.id,
        tokenName: mainToken.name,
        targetKey: 'drama-workshop',
        targetLabel: '短剧工坊',
        model: mainSlot.model,
        baseUrl,
        status: 'active',
        grantedBy: user?.id || null,
        grantedByName: user?.nickname || user?.username || null,
        message: `统一设置绑定文本模型 ${mainSlot.model}`,
      } as Partial<TokenGrant>),
    );

    await this.logsBufferService.add({
      type: 'grant',
      model: mainSlot.model,
      tokenId: mainToken.id,
      tokenName: mainToken.name,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      success: true,
      errorMessage: `统一设置绑定模型（文本 ${mainSlot.model}，图片 ${activeImgSlot?.model || '未设置'}，令牌 ${mainToken.name}）`,
      userIp: user?.id,
    });

    return {
      ok: true,
      grantId: record.id,
      model_bindings: values.model_bindings,
      added_token_models: addedTokenModels,
      added_channel_models: addedChannelModels,
    };
  }

  /** 撤销槽位对某令牌的引用（令牌被禁用时联动） */
  private async clearSlotOnRevoked(slotKey: string, tokenId: number) {
    const cfgRes = await this.callGrant('/api/llm-config', undefined, 'GET');
    const cfg = cfgRes?.ok ? cfgRes.config : null;
    const mb = cfg?.model_bindings && typeof cfg.model_bindings === 'object' ? cfg.model_bindings : null;
    if (!mb) return;
    const matches = (s: any) => s && Number(s.token_id) === tokenId;

    const values: Record<string, any> = {};
    let changed = false;
    if (slotKey === 'text' && (matches(mb.text) || matches(mb.local_text) || matches(mb.cloud_text))) {
      values.llm_model = '';
      values.llm_api_key = '';
      values.llm_base_url = '';
      mb.text = null;
      mb.local_text = null;
      mb.cloud_text = null;
      changed = true;
    } else if (slotKey === 'image' && (matches(mb.image) || matches(mb.local_image) || matches(mb.cloud_image))) {
      values.image_model = '';
      values.image_api_key = '';
      values.image_base_url = '';
      mb.image = null;
      mb.local_image = null;
      mb.cloud_image = null;
      mb.image_source = '';
      changed = true;
    } else if (slotKey === 'cloud_text' && Number(mb.cloud_text?.token_id) === tokenId) {
      mb.cloud_text = null;
      values.cloud_allow = false;
      values.cloud_model = '';
      values.cloud_base_url = '';
      values.cloud_api_key = '';
      changed = true;
    } else if ((slotKey === 'local_image' || slotKey === 'cloud_image') && Number(mb[slotKey]?.token_id) === tokenId) {
      mb[slotKey] = null;
      if (matches(mb.image)) {
        mb.image = null;
        values.image_model = '';
        values.image_base_url = '';
        values.image_api_key = '';
      }
      values.image_model = values.image_model || '';
      values.image_base_url = values.image_base_url || '';
      values.image_api_key = values.image_api_key || '';
      mb.image_source = '';
      changed = true;
    }
    if (changed) {
      values.model_bindings = mb;
      await this.callGrant('/api/llm-patch', { values }, 'POST');
    }
  }
}
