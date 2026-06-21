#!/bin/bash
# 超导智联 - 本地开发模式（热重载）
# 用法: bash dev.sh [all|frontend|backend|models|plotpilot|status|stop]
#
# 与 deploy.sh 的区别：
# - deploy.sh = Docker 构建部署（生产/测试用）
# - dev.sh   = 本地 nest start --watch + vite dev（开发用，改代码即时生效）
#
# 前提：npm install 已执行过

set -e

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
PID_DIR="$PROJECT_DIR/.dev-pids"
LOG_DIR="$PROJECT_DIR/.dev-logs"
SERVICE="${1:-all}"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

log()  { echo -e "${GREEN}[✓]${NC} $1"; }
warn() { echo -e "${YELLOW}[!]${NC} $1"; }
err()  { echo -e "${RED}[✗]${NC} $1"; }
info() { echo -e "${CYAN}[→]${NC} $1"; }

# 确保目录存在
mkdir -p "$PID_DIR" "$LOG_DIR"

# 检查端口是否被占用
check_port() {
    local port=$1
    if lsof -i :"$port" -t -sTCP:LISTEN >/dev/null 2>&1; then
        return 1  # 占用
    fi
    return 0  # 空闲
}

# 杀掉旧进程（如果存在）
kill_if_running() {
    local name=$1
    local pid_file="$PID_DIR/$name.pid"
    if [ -f "$pid_file" ]; then
        local old_pid=$(cat "$pid_file")
        if kill -0 "$old_pid" 2>/dev/null; then
            warn "$name 已在运行 (PID: $old_pid)，先停止..."
            kill "$old_pid" 2>/dev/null || true
            sleep 1
        fi
        rm -f "$pid_file"
    fi
}

# 启动前端（Vite dev server）
start_frontend() {
    local port=8080
    if check_port $port; then
        info "启动 Frontend (Vite, port $port)..."
        cd "$PROJECT_DIR/cdzl-frontend"
        nohup npm run dev > "$LOG_DIR/frontend.log" 2>&1 &
        echo $! > "$PID_DIR/frontend.pid"
        log "Frontend 已启动 → http://localhost:$port"
    else
        warn "Frontend 端口 $port 已被占用，跳过"
    fi
}

# 启动 PlotPilot（Python FastAPI，watch 模式）
start_plotpilot() {
    local port=18005
    if check_port $port; then
        info "启动 PlotPilot 墨枢叙事引擎 (port $port)..."
        cd "$PROJECT_DIR/cdzl-plotpilot"
        # 加载环境变量
        if [ -f "$PROJECT_DIR/.env" ]; then
            set -a
            source "$PROJECT_DIR/.env"
            set +a
        fi
        nohup python run.py serve --host 0.0.0.0 --port $port --reload > "$LOG_DIR/plotpilot.log" 2>&1 &
        echo $! > "$PID_DIR/plotpilot.pid"
        log "PlotPilot 已启动 → http://localhost:$port"
    else
        warn "PlotPilot 端口 $port 已被占用，跳过"
    fi
}

# 启动 NestJS 后端（watch 模式）
start_backend() {
    local name=$1
    local port=$2
    local dir=$3
    local env_file=$4

    if check_port $port; then
        info "启动 $name (port $port, watch mode)..."
        cd "$PROJECT_DIR/$dir"
        # 如果有 .env 文件，加载它
        if [ -n "$env_file" ] && [ -f "$env_file" ]; then
            set -a
            source "$env_file"
            set +a
        fi
        nohup npx nest start --watch > "$LOG_DIR/$name.log" 2>&1 &
        echo $! > "$PID_DIR/$name.pid"
        log "$name 已启动 → http://localhost:$port"
    else
        warn "$name 端口 $port 已被占用，跳过"
    fi
}

# 停止所有开发服务
stop_all() {
    info "停止所有开发服务..."
    local stopped=0
    for pid_file in "$PID_DIR"/*.pid; do
        [ -f "$pid_file" ] || continue
        local name=$(basename "$pid_file" .pid)
        local pid=$(cat "$pid_file")
        if kill -0 "$pid" 2>/dev/null; then
            info "停止 $name (PID: $pid)..."
            kill "$pid" 2>/dev/null || true
            sleep 0.5
            # 如果还没停，强制杀
            if kill -0 "$pid" 2>/dev/null; then
                kill -9 "$pid" 2>/dev/null || true
            fi
            stopped=$((stopped + 1))
        fi
        rm -f "$pid_file"
    done
    if [ $stopped -gt 0 ]; then
        log "已停止 $stopped 个服务"
    else
        log "没有运行中的开发服务"
    fi
}

# 显示状态
show_status() {
    echo ""
    echo -e "${CYAN}═══════════════════════════════════════${NC}"
    echo -e "${CYAN}  超导智联 · 开发服务状态${NC}"
    echo -e "${CYAN}═══════════════════════════════════════${NC}"
    echo ""
    for pid_file in "$PID_DIR"/*.pid; do
        [ -f "$pid_file" ] || continue
        local name=$(basename "$pid_file" .pid)
        local pid=$(cat "$pid_file")
        if kill -0 "$pid" 2>/dev/null; then
            echo -e "  ${GREEN}●${NC} $name (PID: $pid) — 运行中"
        else
            echo -e "  ${RED}●${NC} $name — 已停止"
            rm -f "$pid_file"
        fi
    done
    echo ""

    # 显示端口监听
    echo -e "  ${CYAN}端口监听:${NC}"
    for port in 18000 18002 18003 18005; do
        local proc=$(lsof -i :"$port" -t -sTCP:LISTEN 2>/dev/null | head -1)
        if [ -n "$proc" ]; then
            local cmd=$(ps -p "$proc" -o comm= 2>/dev/null || echo "?")
            echo -e "    :$port  ${GREEN}LISTEN${NC}  ($cmd, PID: $proc)"
        else
            echo -e "    :$port  ${RED}FREE${NC}"
        fi
    done
    echo ""
}

# ===== 主流程 =====
case "$SERVICE" in
    all)
        echo ""
        echo "=============================="
        echo "  超导智联 · 开发模式"
        echo "  $(date '+%Y-%m-%d %H:%M:%S')"
        echo "=============================="
        echo ""
        start_frontend
        start_backend "backend" 18002 "cdzl-backend" "$PROJECT_DIR/cdzl-backend/.env"
        start_backend "models" 18003 "cdzl-models" "$PROJECT_DIR/cdzl-models/.env"
        start_plotpilot
        echo ""
        log "全部启动完成 ✅"
        echo ""
        echo -e "  前端:      http://localhost:18000"
        echo -e "  后端:      http://localhost:18002"
        echo -e "  AI网关:    http://localhost:18003"
        echo -e "  墨枢引擎:  http://localhost:18005"
        echo ""
        echo -e "  日志目录:   $LOG_DIR/"
        echo -e "  停止服务:   bash dev.sh stop"
        echo -e "  查看状态:   bash dev.sh status"
        echo ""
        ;;
    frontend)
        kill_if_running "frontend"
        start_frontend
        ;;
    backend)
        kill_if_running "backend"
        start_backend "backend" 18002 "cdzl-backend" "$PROJECT_DIR/cdzl-backend/.env"
        ;;
    models)
        kill_if_running "models"
        start_backend "models" 18003 "cdzl-models" "$PROJECT_DIR/cdzl-models/.env"
        ;;
    plotpilot)
        kill_if_running "plotpilot"
        start_plotpilot
        ;;
    stop)
        stop_all
        ;;
    status)
        show_status
        ;;
    logs)
        echo -e "${CYAN}日志目录: $LOG_DIR/${NC}"
        ls -la "$LOG_DIR/" 2>/dev/null || echo "暂无日志"
        echo ""
        echo "查看实时日志:"
        echo "  tail -f $LOG_DIR/frontend.log"
        echo "  tail -f $LOG_DIR/backend.log"
        echo "  tail -f $LOG_DIR/models.log"
        echo "  tail -f $LOG_DIR/plotpilot.log"
        ;;
    *)
        err "未知服务: $SERVICE"
        echo ""
        echo "用法: bash dev.sh [all|frontend|backend|models|plotpilot|stop|status|logs]"
        echo ""
        echo "  all         启动所有服务（默认）"
        echo "  frontend    仅启动前端（Vite 热重载）"
        echo "  backend     仅启动主后端（NestJS watch）"
        echo "  models      仅启动 AI 网关（NestJS watch）"
        echo "  plotpilot   仅启动墨枢叙事引擎（FastAPI 热重载）"
        echo "  stop        停止所有开发服务"
        echo "  status      查看服务状态"
        echo "  logs        查看日志路径"
        exit 1
        ;;
esac
