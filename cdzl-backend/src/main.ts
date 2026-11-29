/**
 * 超导智联主后端入口文件
 *
 * 功能：启动 NestJS 应用，配置全局管道、过滤器、拦截器、CORS、Swagger
 * 端口：18002（可通过 APP_PORT 环境变量覆盖）
 * 前缀：/api/v1（可通过 APP_PREFIX 环境变量覆盖）
 */
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { AuditInterceptor } from './audit/audit.interceptor';
import { AuditService } from './audit/audit.service';
import { TerminalGateway } from './terminal/terminal.gateway';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);
  const logger = new Logger('Bootstrap');

  // 信任反向代理（nginx），使 req.ip 正确读取 X-Forwarded-For
  const express = app.getHttpAdapter().getInstance();
  express.set('trust proxy', true);

  // 全局路由前缀
  const prefix = configService.get<string>('APP_PREFIX', '/api/v1');
  app.setGlobalPrefix(prefix);

  // 全局参数验证管道：自动类型转换、隐式转换
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // 全局异常过滤器：统一错误响应格式
  app.useGlobalFilters(new HttpExceptionFilter());

  // 全局拦截器：审计（最外层，才能捕获到异常） + 访问日志 + 响应格式转换
  app.useGlobalInterceptors(
    new AuditInterceptor(app.get(AuditService)),
    new LoggingInterceptor(),
    new TransformInterceptor(),
  );

  // CORS 跨域配置
  const corsOrigins = (configService.get<string>('CORS_ORIGINS', '') || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const defaultOrigins = [
    'https://cdzl.cloud',
    'http://YOUR_HOST_IP:18000',
    'http://localhost:18000',
  ];
  app.enableCors({
    origin: corsOrigins.length > 0 ? corsOrigins : defaultOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  // WebSocket 适配器（审计日志实时推送）
  app.useWebSocketAdapter(new IoAdapter(app));

  // Swagger API 文档：仅非生产环境暴露。
  // 生产环境开放 /docs 与 /docs-json 等于把全部接口路径、参数与 DTO 结构交给外网，
  // 攻击者无需猜路径即可枚举攻击面。生产默认关闭；需要临时查阅时把 NODE_ENV 改回非 production 再重启。
  const isProduction = configService.get<string>('NODE_ENV', 'development') === 'production';
  if (isProduction) {
    logger.log('Swagger docs disabled (NODE_ENV=production)');
  } else {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('超导智联 API')
      .setDescription('超导智联平台后端接口文档')
      .setVersion('0.1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup(`${prefix}/docs`, app, document);
  }

  // 启动服务
  const port = configService.get<number>('APP_PORT', 18002);
  await app.listen(port);

  // 注册 raw WebSocket 升级处理（终端 SSH）
  const httpServer = app.getHttpServer();
  const terminalGw = app.get(TerminalGateway);
  httpServer.on('upgrade', (req: any, socket: any, head: Buffer) => {
    const url = new URL(req.url || '', 'http://localhost');
    if (url.pathname === '/ws/ssh') {
      terminalGw.handleUpgrade(req, socket, head);
    }
  });

  logger.log(`Application running on http://localhost:${port}${prefix}`);
  if (!isProduction) {
    logger.log(`Swagger docs at http://localhost:${port}${prefix}/docs`);
  }
}
bootstrap();
