/**
 * 管理后台入口文件
 *
 * 功能：启动 NestJS 应用，配置全局管道、CORS、Swagger 文档
 * 端口：3100（可通过 APP_PORT 环境变量覆盖）
 * 文档：http://localhost:3100/api/v1/docs
 */
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // 设置全局路由前缀
  app.setGlobalPrefix('api/v1');

  // 启用跨域访问
  app.enableCors();

  // 设置 WebSocket 适配器
  app.useWebSocketAdapter(new IoAdapter(app));

  // 全局参数验证管道：自动转换类型、过滤未知字段
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));

  // Swagger API 文档配置
  const config = new DocumentBuilder()
    .setTitle('超导智联 - 管理后台 API')
    .setDescription('用户管理、角色权限、服务注册、操作审计')
    .setVersion('1.0')
    .addBearerAuth()  // 添加 JWT Bearer 认证
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/v1/docs', app, document);

  // 启动服务
  const port = process.env.APP_PORT || 3100;
  await app.listen(port);
  console.log(`🔧 管理后台运行在 http://localhost:${port}/api/v1`);
  console.log(`📖 Swagger 文档: http://localhost:${port}/api/v1/docs`);
}
bootstrap();
