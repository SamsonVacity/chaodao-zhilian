#!/bin/bash
# ============================================================================
# cdzl-engine 环境初始化脚本
# ============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

echo "=========================================="
echo " cdzl-engine 环境初始化"
echo "=========================================="
echo ""

# ─── Python 环境检查 ───
PYTHON="python3"
if ! command -v $PYTHON &>/dev/null; then
    PYTHON="python"
fi
echo "[1/5] Python: $($PYTHON --version)"

# ─── 创建虚拟环境 ───
VENV_DIR="$PROJECT_DIR/.venv"
if [ ! -d "$VENV_DIR" ]; then
    echo "[2/5] 创建虚拟环境..."
    $PYTHON -m venv "$VENV_DIR"
else
    echo "[2/5] 虚拟环境已存在，跳过"
fi

source "$VENV_DIR/bin/activate"

# ─── 安装依赖 ───
echo "[3/5] 安装 Python 依赖..."
pip install --upgrade pip -q
pip install -r "$PROJECT_DIR/requirements.txt" -q 2>/dev/null || \
    pip install fastapi uvicorn pydantic httpx pytest pytest-asyncio python-docx -q

# ─── 环境变量 ───
ENV_FILE="$PROJECT_DIR/.env"
if [ ! -f "$ENV_FILE" ]; then
    echo "[4/5] 创建 .env 配置文件..."
    cat > "$ENV_FILE" << 'ENVEOF'
# cdzl-engine 配置
ENGINE_PORT=18006
LLM_API_KEY=your-api-key-here
LLM_API_BASE=https://api.openai.com/v1
LLM_MODEL=gpt-4
DATABASE_URL=postgresql://postgres:postgres@192.168.31.168:5433/superlink
ENVEOF
    echo "  请编辑 $ENV_FILE 填入实际配置"
else
    echo "[4/5] .env 已存在，跳过"
fi

# ─── 数据库初始化 ───
echo "[5/5] 数据库迁移..."
$PYTHON -c "
from infrastructure.persistence.sqlite import SQLiteConnection, SQLiteConfig, SQLiteMigration
config = SQLiteConfig(db_path='data/engine.db')
conn = SQLiteConnection(config)
migration = SQLiteMigration.create_default(conn)
ver = migration.migrate()
print(f'  数据库版本: v{ver}')
conn.close_all()
" 2>/dev/null || echo "  SQLite 初始化跳过（可忽略）"

echo ""
echo "=========================================="
echo " 初始化完成！"
echo " 启动服务: cd $PROJECT_DIR && uvicorn main:app --host 0.0.0.0 --port 18006"
echo "=========================================="
