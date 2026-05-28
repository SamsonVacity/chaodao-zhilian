import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api/v1');
  app.enableCors();
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));

  const config = new DocumentBuilder()
    .setTitle('超导智联 - 管理后台 API')
    .setDescription('用户管理、角色权限、服务注册、操作审计')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/v1/docs', app, document);

  const port = process.env.APP_PORT || 3100;
  await app.listen(port);
  console.log(`🔧 管理后台运行在 http://localhost:${port}/api/v1`);
  console.log(`📖 Swagger 文档: http://localhost:${port}/api/v1/docs`);
}
bootstrap();
