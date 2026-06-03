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

  // Create admin user if not exists (使用 pbkdf2，与主后端统一)
  let admin = await usersService.findByUsername('admin');
  if (!admin) {
    const hashedPassword = hashPassword('admin123');
    admin = await usersService.create({
      username: 'admin',
      email: 'admin@superlink.dev',
      password: hashedPassword,
      nickname: '管理员',
      role: 'admin' as any,
    });
    console.log('✅ Admin user created (role=admin, pw=pbkdf2)');
  } else if (admin.role !== 'admin') {
    await usersService.update(admin.id, { role: 'admin' as any });
    console.log('✅ Admin user role updated to admin');
  } else {
    console.log('ℹ️  Admin user already exists');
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

  // Create default services
  const { ServicesService } = await import('./services/services.service');
  const servicesService = app.get(ServicesService);
  const serviceData = [
    { name: 'superlink-main', displayName: '超导智联主站', url: 'https://www.cdzl.cloud', status: 'active' },
    { name: 'superlink-admin', displayName: '管理后台', url: 'https://www.cdzl.cloud/admin', status: 'active' },
  ];
  for (const svc of serviceData) {
    await servicesService.upsert(svc as any);
    console.log(`✅ Service "${svc.displayName}" upserted`);
  }

  // Create default roles (roles 表是 admin-backend 的 entity，用原生 SQL)
  const ds = app.get(require('typeorm').DataSource);
  const defaultRoles = [
    { name: 'admin', displayName: '管理员', description: '系统管理员', permissions: JSON.stringify(['*']), sortOrder: 1 },
    { name: 'user', displayName: '普通用户', description: '基础权限', permissions: JSON.stringify(['read:own', 'write:own']), sortOrder: 2 },
    { name: 'moderator', displayName: '审核员', description: '内容审核', permissions: JSON.stringify(['read:all', 'write:own', 'moderate']), sortOrder: 3 },
  ];
  for (const role of defaultRoles) {
    const exists = await ds.query(`SELECT 1 FROM roles WHERE name = $1`, [role.name]);
    if (exists.length === 0) {
      await ds.query(
        `INSERT INTO roles (name, "displayName", description, permissions, "sortOrder") VALUES ($1, $2, $3, $4, $5)`,
        [role.name, role.displayName, role.description, role.permissions, role.sortOrder],
      );
      console.log(`✅ Role "${role.displayName}" created`);
    } else {
      console.log(`ℹ️  Role "${role.displayName}" already exists`);
    }
  }

  console.log('\n🎉 Seed complete!');
  await app.close();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});