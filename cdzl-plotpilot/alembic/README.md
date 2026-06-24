# Alembic 迁移目录

## 使用方法

### 执行迁移（Docker 部署时自动执行）

```bash
# 本地执行（需设置 DATABASE_URL 环境变量）
DATABASE_URL="postgresql://superlink:Superlink@2026!@192.168.31.168:5433/superlink" \
  alembic upgrade head
```

### 查看当前版本

```bash
alembic current
```

### 查看迁移历史

```bash
alembic history
```

### 回滚一个版本

```bash
alembic downgrade -1
```

### 新建迁移（开发用）

```bash
alembic revision -m "描述本次迁移"
```

## 迁移文件

- `001_initial_plotpilot_schema.py` — 初始建表（从原版 SQLite schema.sql 转换为 PostgreSQL）
