"""CDZL-PlotPilot 启动入口 — 替代 python -m PlotPilot"""
import sys
from cli import main

if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
