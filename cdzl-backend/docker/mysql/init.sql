-- 超导智联 数据库初始化脚本
-- 表结构由 TypeORM 自动同步，此脚本仅用于创建数据库和设置字符集

CREATE DATABASE IF NOT EXISTS superlink
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE superlink;

-- 确保 timezone 支持
SET time_zone = '+00:00';