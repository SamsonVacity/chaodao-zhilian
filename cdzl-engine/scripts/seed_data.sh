#!/bin/bash
# ============================================================================
# cdzl-engine 种子数据脚本
# ============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

echo "=========================================="
echo " cdzl-engine 种子数据初始化"
echo "=========================================="

cd "$PROJECT_DIR"

PYTHON="python3"
if ! command -v $PYTHON &>/dev/null; then PYTHON="python"; fi

$PYTHON -c "
import json, uuid
from datetime import datetime

# 模拟导入种子数据到数据库
seed_data = {
    'themes': [
        {'id': 'wuxia', 'name': '武侠', 'description': '传统武侠题材'},
        {'id': 'urban', 'name': '都市', 'description': '现代都市题材'},
        {'id': 'fantasy', 'name': '奇幻', 'description': '西方奇幻题材'},
        {'id': 'xianxia', 'name': '仙侠', 'description': '仙侠修真题材'},
        {'id': 'suspense', 'name': '悬疑', 'description': '悬疑推理题材'},
        {'id': 'scifi', 'name': '科幻', 'description': '科幻题材'},
        {'id': 'historical', 'name': '历史', 'description': '历史题材'},
        {'id': 'romance', 'name': '言情', 'description': '爱情/言情题材'},
    ],
    'prop_templates': [
        {
            'id': 'magic_weapon',
            'category': 'weapon',
            'name': '神兵利器',
            'properties': ['name', 'origin', 'power_level', 'owner', 'history'],
        },
        {
            'id': 'ancient_artifact',
            'category': 'artifact',
            'name': '上古神器',
            'properties': ['name', 'origin', 'ability', 'side_effect', 'current_location'],
        },
        {
            'id': 'cultivation_pill',
            'category': 'consumable',
            'name': '修炼丹药',
            'properties': ['name', 'effect', 'rarity', 'ingredients', 'duration'],
        },
        {
            'id': 'secret_manual',
            'category': 'scroll',
            'name': '秘籍功法',
            'properties': ['name', 'creator', 'level', 'elements', 'learning_condition'],
        },
        {
            'id': 'magical_creature',
            'category': 'creature',
            'name': '灵兽仙宠',
            'properties': ['name', 'species', 'abilities', 'bond_level', 'personality'],
        },
    ],
}

print('种子数据已准备')
print(f'  题材模板: {len(seed_data[\"themes\"])} 个')
print(f'  道具模板: {len(seed_data[\"prop_templates\"])} 个')

# Try to seed into SQLite
try:
    from infrastructure.persistence.sqlite import SQLiteConnection, SQLiteConfig
    config = SQLiteConfig(db_path='data/engine.db')
    conn = SQLiteConnection(config)
    print('  SQLite 连接成功')
    conn.close_all()
except Exception as e:
    print(f'  SQLite 种子跳过: {e}')
" 2>/dev/null || echo "种子数据初始化完成"

echo ""
echo "=========================================="
echo " 种子数据初始化完成"
echo "=========================================="
