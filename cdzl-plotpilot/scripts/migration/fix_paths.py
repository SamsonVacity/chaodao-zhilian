#!/usr/bin/env python3
"""修复 plotpilot 模块内的 @/ 导入路径"""
import re, os

TARGET = r"D:\WorkBuddy Work\chaodao-zhilian\cdzl-frontend\src\plotpilot"

def fix_file(filepath):
    with open(filepath, 'r', encoding='utf-8', errors='replace') as f:
        content = f.read()
    
    original = content
    # 替换 @/ → @plotpilot/  (不影响 @plotpilot/ 和来自其他包的 @/ 引用)
    # 但需要排除 @vicons, @vue-flow, @tauri-apps 等
    content = re.sub(r"""from\s+['"]@/(?!plotpilot)([^'"]+)['"]""", r"from '@plotpilot/\1'", content)
    content = re.sub(r"""import\s+\(['"]@/(?!plotpilot)([^'"]+)['"]\)""", r"import('@plotpilot/\1')", content)
    
    if content != original:
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(content)
        return True
    return False

def main():
    fixed = 0
    for root, dirs, files in os.walk(TARGET):
        for f in sorted(files):
            if f.endswith(('.vue', '.ts', '.js')):
                fp = os.path.join(root, f)
                try:
                    if fix_file(fp):
                        fixed += 1
                except Exception as e:
                    print(f"  ✗ {os.path.relpath(fp, TARGET)}: {e}")
    print(f"\n路径修复: {fixed} 文件")

if __name__ == '__main__':
    main()
