import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { json, urlencoded } from 'express';
import { AppModule } from './app.module';
import { StructuredLogger } from './common/structured-logger';
import { setupOutboundProxy } from './common/outbound-proxy';

async function bootstrap() {
  const logger = new Logger('Bootstrap');

  // 出网代理要在任何 fetch 之前配置好：外部 AI API 直连会被掐断
  setupOutboundProxy();

  const app = await NestFactory.create(AppModule, {
    // 【2026-12-14】关掉 Nest 默认 body-parser 再手动注册：
    // 默认 json limit 只有 100kb，而多模态对话会把图片以
    // data:image/png;base64,… 放进 messages[].content[]，一张普通图就几百 KB，
    // 请求在进控制器前就被 413 掐掉（表现为「插一张图就调不通」）。
    // 这里放宽到 64MB，与图片编辑/音频上传的上限保持一致。
    bodyParser: false,
    logger: (process.env.LOG_FORMAT || 'pretty') === 'json' 
      ? new StructuredLogger() 
      : ['error', 'warn', 'log', 'debug'],
  });

  app.use(json({ limit: '64mb' }));
  app.use(urlencoded({ extended: true, limit: '64mb' }));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: false,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  const corsOrigins = process.env.CORS_ORIGINS?.split(',').map(s => s.trim()) || true;
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });

  const config = new DocumentBuilder()
    .setTitle('CDZL-Models API')
    .setDescription('超导智联 AI 模型聚合管理服务')
    .setVersion('0.2.0')
    .addBearerAuth()
    .addTag('health', '健康检查')
    .addTag('Prometheus 指标', 'Prometheus 格式指标导出')
    .addTag('AI 代理转发', 'OpenAI 兼容代理 API')
    .addTag('渠道管理', 'AI 渠道配置')
    .addTag('令牌管理', 'API Key 令牌')
    .addTag('模型管理', '模型列表与同步')
    .addTag('费率管理', '定价与阶梯计费')
    .addTag('数据看板', '统计与趋势')
    .addTag('Webhook 管理', '事件回调')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  const port = process.env.PORT || 3001;
  await app.listen(port);
  logger.log(`CDZL-Models 服务启动成功: http://localhost:${port}`);
  logger.log(`Swagger 文档: http://localhost:${port}/api/docs`);
  logger.log(`健康检查: http://localhost:${port}/health`);
  logger.log(`Prometheus 指标: http://localhost:${port}/metrics`);

  // 安全检查：JWT_SECRET 未设置时告警
  if (!process.env.JWT_SECRET) {
    logger.warn('⚠️  环境变量 JWT_SECRET 未设置 — JWT 鉴权将不可用（API Key 鉴权不受影响）');
  }
}

bootstrap();
