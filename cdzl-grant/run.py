#!/usr/bin/env python3
"""cdzl-grant 启动入口。"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from cdzl_grant.server import main  # noqa: E402

if __name__ == "__main__":
    main()
