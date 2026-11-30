#!/usr/bin/env python3
"""入口：python run.py"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from cdzl_drama.server import serve  # noqa: E402

if __name__ == "__main__":
    serve()
