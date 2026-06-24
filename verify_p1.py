"""P1 文件语法验证脚本"""
import py_compile
import os

base = os.path.dirname(os.path.abspath(__file__))
files = [
    "services/style_analyzer_service.py",
    "services/chapter_review_service.py",
    "services/foreshadow_service.py",
    "services/tension_ecg_service.py",
    "routers/style_analyzer_router.py",
    "routers/chapter_review_router.py",
    "routers/foreshadow_router.py",
    "routers/tension_ecg_router.py",
]

all_ok = True
for f in files:
    path = os.path.join(base, f)
    try:
        py_compile.compile(path, doraise=True)
        print(f"  {f} OK")
    except py_compile.PyCompileError as e:
        print(f"  {f} ERROR: {e}")
        all_ok = False

print("ALL OK" if all_ok else "SOME ERRORS")
exit(0 if all_ok else 1)
