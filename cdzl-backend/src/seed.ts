/**
 * 超导智联 - 种子数据脚本
 * 运行: npx ts-node src/seed.ts
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ProductsService } from './products/products.service';
import { CategoriesService } from './categories/categories.service';
import { UsersService } from './users/users.service';
import { hashPassword } from './auth/password-utils';

async function seed() {
  const app = await NestFactory.createApplicationContext(AppModule);

  const usersService = app.get(UsersService);
  const categoriesService = app.get(CategoriesService);
  const productsService = app.get(ProductsService);

  // ===== 1. 创建默认角色 =====
  const ds = app.get(require('typeorm').DataSource);
  
  const defaultRoles = [
    { name: 'admin', displayName: '管理员', description: '系统管理员，拥有全部权限', permissions: ['*'], sortOrder: 1, avatar: '/avatars/avatar-admin.svg' },
    { name: 'maintainer', displayName: '维护者', description: '系统维护者，可管理指定模块', permissions: ['read:all', 'write:modules', 'manage:tokens', 'manage:channels'], sortOrder: 2, avatar: '/avatars/avatar-admin.svg' },
    { name: 'editor', displayName: '编辑者', description: '内容编辑者，可编辑和发布内容', permissions: ['read:all', 'write:content', 'publish:content'], sortOrder: 3, avatar: '/avatars/avatar-editor.svg' },
    { name: 'senior', displayName: '高级用户', description: '高级用户，拥有扩展权限', permissions: ['read:all', 'write:own', 'use:advanced'], sortOrder: 4, avatar: '/avatars/avatar-user.svg' },
    { name: 'user', displayName: '普通用户', description: '基础用户权限', permissions: ['read:public', 'write:own'], sortOrder: 5, avatar: '/avatars/avatar-user.svg' },
    { name: 'guest', displayName: '访客', description: '仅可查看公开内容', permissions: ['read:public'], sortOrder: 6, avatar: '/avatars/avatar-guest.svg' },
    { name: 'vip', displayName: 'VIP', description: 'VIP 用户，享受高级服务', permissions: ['read:all', 'write:own', 'use:premium', 'use:advanced'], sortOrder: 7, avatar: '/avatars/avatar-vip.svg' },
  ];

  for (const role of defaultRoles) {
    const exists = await ds.query(`SELECT 1 FROM roles WHERE name = $1`, [role.name]);
    if (exists.length === 0) {
      await ds.query(
        `INSERT INTO roles (name, "displayName", description, permissions, "sortOrder") VALUES ($1, $2, $3, $4, $5)`,
        [role.name, role.displayName, role.description, JSON.stringify(role.permissions), role.sortOrder],
      );
      console.log(`✅ Role "${role.displayName}" created`);
    } else {
      console.log(`ℹ️  Role "${role.displayName}" already exists`);
    }
  }

  // ===== 2. 创建管理员用户并关联角色 =====
  const adminRole = await ds.query(`SELECT id FROM roles WHERE name = 'admin'`);
  const adminRoleId = adminRole[0]?.id;

  let admin = await usersService.findByUsername('admin');
  if (!admin) {
    const hashedPassword = hashPassword(process.env.SEED_ADMIN_PASSWORD || 'admin123');
    admin = await usersService.create({
      username: 'admin',
      email: 'admin@superlink.dev',
      password: hashedPassword,
      nickname: '管理员',
      role: 'admin',
      roleId: adminRoleId,
    });
    console.log('✅ Admin user created (role=admin, pw=pbkdf2)');
  } else if (admin.role !== 'admin' || admin.roleId !== adminRoleId) {
    await usersService.update(admin.id, { role: 'admin', roleId: adminRoleId });
    console.log('✅ Admin user role updated to admin');
  } else {
    console.log('ℹ️  Admin user already exists');
  }

  // ===== 3. 创建测试用户 =====
  const userRole = await ds.query(`SELECT id FROM roles WHERE name = 'user'`);
  const userRoleId = userRole[0]?.id;

  let testUser = await usersService.findByUsername('test');
  if (!testUser) {
    const hashedPassword = hashPassword(process.env.SEED_TEST_PASSWORD || 'test123');
    testUser = await usersService.create({
      username: 'test',
      email: 'test@superlink.dev',
      password: hashedPassword,
      nickname: '测试用户',
      role: 'user',
      roleId: userRoleId,
    });
    console.log('✅ Test user created (role=user, pw=test123)');
  } else {
    console.log('ℹ️  Test user already exists');
  }

  // Create categories
  const catData = [
    { name: '计算设备', description: '服务器、工作站等计算设备', sortOrder: 1 },
    { name: '网络设备', description: '路由器、交换机、防火墙', sortOrder: 2 },
    { name: '存储设备', description: 'NAS、SAN、硬盘阵列', sortOrder: 3 },
    { name: '监控设备', description: '摄像头、传感器、IoT 设备', sortOrder: 4 },
    { name: '配件耗材', description: '线缆、电源、支架等', sortOrder: 5 },
  ];

  const categories: any[] = [];
  for (const cat of catData) {
    const existing = await categoriesService.findAll();
    const found = existing.find((c: any) => c.name === cat.name);
    if (found) {
      categories.push(found);
      console.log(`ℹ️  Category "${cat.name}" already exists`);
    } else {
      const created = await categoriesService.create(cat);
      categories.push(created);
      console.log(`✅ Category "${cat.name}" created`);
    }
  }

  // Create products
  const productData = [
    { name: '超导智联计算主机 H100', sku: 'SL-CMP-H100', price: 159999.00, categoryId: categories[0]?.id, status: 'published', description: '高性能 AI 训练服务器，搭载 NVIDIA H100 GPU' },
    { name: '超导智联计算主机 A100', sku: 'SL-CMP-A100', price: 89999.00, categoryId: categories[0]?.id, status: 'published', description: '通用 AI 推理服务器，搭载 NVIDIA A100 GPU' },
    { name: '超导智联边缘节点 E200', sku: 'SL-CMP-E200', price: 29999.00, categoryId: categories[0]?.id, status: 'published', description: '边缘计算节点，适用于工厂/园区部署' },
    { name: '超导智联核心交换机 S5000', sku: 'SL-NET-S5000', price: 45999.00, categoryId: categories[1]?.id, status: 'published', description: '48口万兆核心交换机，支持 SDN' },
    { name: '超导智联接入交换机 S1000', sku: 'SL-NET-S1000', price: 5999.00, categoryId: categories[1]?.id, status: 'published', description: '24口千兆接入交换机' },
    { name: '超导智联防火墙 FW-2000', sku: 'SL-NET-FW2000', price: 19999.00, categoryId: categories[1]?.id, status: 'published', description: '下一代防火墙，支持 IPS/IDS' },
    { name: '超导智联全闪存储 SF-100', sku: 'SL-STR-SF100', price: 129999.00, categoryId: categories[2]?.id, status: 'published', description: '100TB 全闪存存储阵列' },
    { name: '超导智联混合存储 SH-500', sku: 'SL-STR-SH500', price: 59999.00, categoryId: categories[2]?.id, status: 'published', description: '500TB 混合存储（SSD + HDD）' },
    { name: '超导智联智能摄像头 IC-4K', sku: 'SL-MON-IC4K', price: 2999.00, categoryId: categories[3]?.id, status: 'published', description: '4K 智能摄像头，支持 AI 识别' },
    { name: '超导智联环境传感器 ES-200', sku: 'SL-MON-ES200', price: 599.00, categoryId: categories[3]?.id, status: 'published', description: '温湿度/烟雾/振动多功能传感器' },
    { name: '超导智联理线架 CM-100', sku: 'SL-ACC-CM100', price: 199.00, categoryId: categories[4]?.id, status: 'published', description: '机柜理线架，1U 标准' },
    { name: '超导智联电源模块 PSU-2000', sku: 'SL-ACC-PSU2000', price: 2999.00, categoryId: categories[4]?.id, status: 'published', description: '2000W 冗余电源模块' },
  ];

  for (const prod of productData) {
    try {
      await productsService.create({ ...prod, status: 'published' as any }, admin.id);
      console.log(`✅ Product "${prod.name}" created`);
    } catch (err: any) {
      if (err.code === '23505' || err.message?.includes('duplicate')) {
        console.log(`ℹ️  Product "${prod.name}" already exists`);
      } else {
        console.log(`❌ Failed to create "${prod.name}": ${err.message}`);
      }
    }
  }

  // Create default services — 8 颗星辰
  const { ServicesService } = await import('./services/services.service');
  const servicesService = app.get(ServicesService);
  const serviceData = [
    {
      name: 'cloud-forge', displayName: '云锻造', description: '一键部署全球基础设施。从代码到上线只需 90 秒。自动扩缩容、多云编排，成本优化一站搞定。',
      url: 'https://www.cdzl.cloud/cloud-forge', status: 'active', showOnStar: true,
      starIcon: '🔥', starColor: '#7C3AED', starColor2: '#6D28D9', starSubtitle: 'Cloud Forge Platform', sortOrder: 1,
    },
    {
      name: 'mirror-world', displayName: '镜像世界', description: '企业数字孪生平台，1:1 映射物理世界。实时监控、模拟预测、智能决策，让每个选择都有据可依。',
      url: 'https://www.cdzl.cloud/mirror-world', status: 'active', showOnStar: true,
      starIcon: '🪞', starColor: '#06B6D4', starColor2: '#0891B2', starSubtitle: 'Mirror World Digital Twin', sortOrder: 2,
    },
    {
      name: 'voice-soul', displayName: '声魂', description: '超高拟真语音合成与识别引擎。支持 50+ 语言、情感表达、方言适配。让机器开口说话，让声音变为指令。',
      url: 'https://www.cdzl.cloud/voice-soul', status: 'active', showOnStar: true,
      starIcon: '🎵', starColor: '#F59E0B', starColor2: '#D97706', starSubtitle: 'Voice Soul TTS/STT', sortOrder: 3,
    },
    {
      name: 'code-genie', displayName: '码灵', description: 'AI 原生开发助手。理解需求、生成代码、自动测试、持续优化。不是补全，是真正的编程伙伴。',
      url: 'https://www.cdzl.cloud/code-genie', status: 'active', showOnStar: true,
      starIcon: '✨', starColor: '#7C3AED', starColor2: '#A855F7', starSubtitle: 'Code Genie AI Assistant', sortOrder: 4,
    },
    {
      name: 'flow-market', displayName: '流市场', description: '数据资产交易市场。企业间安全交换数据、模型、算力。隐私计算保障数据可用不可见，智能合约自动结算。',
      url: 'https://www.cdzl.cloud/flow-market', status: 'active', showOnStar: true,
      starIcon: '📊', starColor: '#F59E0B', starColor2: '#EF4444', starSubtitle: 'Flow Market Data Exchange', sortOrder: 5,
    },
    {
      name: 'plotpilot', displayName: '墨枢', description: '开源叙事引擎内核——持久记忆、知识图谱、自动推进流水线。长篇 AI 创作的基础设施基石，让故事自己生长。',
      url: 'https://www.cdzl.cloud/moshu', status: 'active', showOnStar: true,
      starIcon: '📖', starColor: '#06B6D4', starColor2: '#0EA5E9', starSubtitle: 'PlotPilot Narrative Engine', sortOrder: 6,
    },
    {
      name: 'webssh', displayName: '远程终端', description: '浏览器内 SSH 终端——连接服务器、执行命令、管理部署，无需安装客户端。',
      url: 'https://www.cdzl.cloud/webssh', status: 'active', showOnStar: true,
      starIcon: '🖥️', starColor: '#7C3AED', starColor2: '#6366F1', starSubtitle: 'WebSSH Terminal', sortOrder: 7,
    },
    {
      name: 'drama-workshop', displayName: '短剧工坊', description: 'AI 短剧漫剧创作工坊——从剧本到分镜到视频，一站式自动化生产。',
      url: 'https://www.cdzl.cloud/drama-workshop', status: 'active', showOnStar: true,
      starIcon: '🎬', starColor: '#F59E0B', starColor2: '#DC2626', starSubtitle: 'Drama Workshop', sortOrder: 8,
    },
  ];
  for (const svc of serviceData) {
    const exists = await servicesService.findByName(svc.name);
    if (exists) {
      console.log(`ℹ️  Service "${svc.displayName}" already exists`);
    } else {
      await servicesService.create(svc as any);
      console.log(`✅ Service "${svc.displayName}" created`);
    }
  }

  console.log('\n🎉 Seed complete!');
  await app.close();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});