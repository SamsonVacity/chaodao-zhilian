import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { createHmac } from 'crypto';
import { Webhook, WebhookEvent } from './webhook.entity';

export { WebhookEvent } from './webhook.entity';

export interface WebhookPayload {
  event: WebhookEvent;
  timestamp: string;
  data: Record<string, any>;
}

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);
  private readonly MAX_RETRIES = 3;
  private readonly MAX_FAILURES = 10;

  constructor(
    @InjectRepository(Webhook)
    private readonly webhookRepo: Repository<Webhook>,
  ) {}

  async findAll(params?: { page?: number; pageSize?: number }) {
    const page = params?.page || 1;
    const pageSize = Math.min(params?.pageSize || 20, 100);
    const [data, total] = await this.webhookRepo.findAndCount({
      order: { id: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    return { data, total };
  }

  async findOne(id: number) {
    const webhook = await this.webhookRepo.findOne({ where: { id } });
    if (!webhook) throw new Error(`Webhook #${id} 不存在`);
    return webhook;
  }

  async create(dto: Partial<Webhook>) {
    const webhook = this.webhookRepo.create(dto);
    return this.webhookRepo.save(webhook);
  }

  async update(id: number, dto: Partial<Webhook>) {
    const webhook = await this.findOne(id);
    Object.assign(webhook, dto);
    return this.webhookRepo.save(webhook);
  }

  async remove(id: number) {
    const webhook = await this.findOne(id);
    await this.webhookRepo.remove(webhook);
  }

  async trigger(event: WebhookEvent, data: Record<string, any>) {
    const webhooks = await this.webhookRepo.find({ where: { enabled: true } });

    for (const webhook of webhooks) {
      const events: string[] = JSON.parse(webhook.events || '[]');
      if (!events.includes(event)) continue;

      this.deliverWithRetry(webhook, event, data);
    }
  }

  private async deliverWithRetry(
    webhook: Webhook,
    event: WebhookEvent,
    data: Record<string, any>,
  ) {
    const payload: WebhookPayload = {
      event,
      timestamp: new Date().toISOString(),
      data,
    };

    const body = JSON.stringify(payload);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-CDZL-Event': event,
      'X-CDZL-Delivery': Date.now().toString(),
    };

    if (webhook.secret) {
      const signature = createHmac('sha256', webhook.secret)
        .update(body)
        .digest('hex');
      headers['X-CDZL-Signature'] = `sha256=${signature}`;
    }

    webhook.lastTriggeredAt = new Date();
    await this.webhookRepo.save(webhook);

    for (let attempt = 0; attempt < this.MAX_RETRIES; attempt++) {
      try {
        const resp = await fetch(webhook.url, {
          method: 'POST',
          headers,
          body,
          signal: AbortSignal.timeout(10000),
        });

        if (resp.ok) {
          webhook.lastSuccessAt = new Date();
          webhook.failureCount = 0;
          await this.webhookRepo.save(webhook);
          return;
        }

        this.logger.warn(
          `Webhook #${webhook.id} 返回 ${resp.status}, attempt ${attempt + 1}/${this.MAX_RETRIES}`,
        );
      } catch (err: any) {
        this.logger.warn(
          `Webhook #${webhook.id} 投递失败: ${err.message}, attempt ${attempt + 1}/${this.MAX_RETRIES}`,
        );
      }
    }

    webhook.failureCount++;
    if (webhook.failureCount >= this.MAX_FAILURES) {
      webhook.enabled = false;
      this.logger.warn(`Webhook #${webhook.id} 连续失败 ${webhook.failureCount} 次，已自动禁用`);
    }
    await this.webhookRepo.save(webhook);
  }
}
