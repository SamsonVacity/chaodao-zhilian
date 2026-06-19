#!/usr/bin/env python3
"""上游同步工具：批量替换 Repository 文件中 SQL 占位符 ? → %s

用法:
  python tools/sync_upstream.py --check   # 预览变更
  python tools/sync_upstream.py --apply   # 执行替换
"""
import argparse
import os
import re
import sys
from pathlib import Path


def find_repository_files(root: Path) -> list[Path]:
    """查找所有 Repository Python 文件"""
    repos = []
    for path in root.rglob("*.py"):
        # 匹配文件名含 repository / repo（不区分大小写）
        name = path.stem.lower()
        if "repository" in name or "repo" in name or path.parent.name.lower().endswith("repository"):
            repos.append(path)
    return sorted(repos)


def needs_conversion(content: str) -> bool:
    """检查是否包含需要转换的 SQLite 占位符 ?"""
    # 匹配 SQL 语句中的 ? 占位符（不在字符串/注释中）
    # 简单检测：有 execute/fetch 等调用且参数中有 ?
    return "execute(" in content or "cursor." in content


def convert_placeholders(content: str, dry_run: bool = False) -> tuple[str, int]:
    """将 SQL 语句中的 ? 占位符替换为 %s
    
    策略：逐行处理，检测到 execute/fetch 等 SQL 执行调用的行，
    将其中的 ? 替换为 %s。
    """
    lines = content.split('\n')
    changes = 0
    new_lines = []

    # 匹配模式：cursor.execute(SQL字符串, 参数)
    sql_pattern = re.compile(r'(\.(?:execute|executemany|fetch_one|fetch_all)\s*\(\s*["\'])')
    
    i = 0
    while i < len(lines):
        line = lines[i]
        new_line = line
        did_change = False

        # 检查是否包含 SQL 执行调用
        if sql_pattern.search(line):
            # 替换该行中 ? 为 %s（但避免替换字符串字面量中的 ?）
            # 简单策略：替换所有 ? 为 %s（在 execute 上下文中安全）
            new_line = line.replace('?', '%s')
            if new_line != line:
                did_change = True
        
        if did_change:
            changes += 1
        
        new_lines.append(new_line)
        i += 1

    return '\n'.join(new_lines), changes


def main():
    parser = argparse.ArgumentParser(description='PlotPilot Repository SQL 占位符转换工具')
    parser.add_argument('--check', action='store_true', help='预览变更（不写入文件）')
    parser.add_argument('--apply', action='store_true', help='执行替换')
    parser.add_argument('--path', type=str, help='指定 PlotPilot 根目录')
    args = parser.parse_args()

    if not args.check and not args.apply:
        parser.print_help()
        sys.exit(1)

    root = Path(args.path) if args.path else Path(__file__).resolve().parents[1]
    
    repo_files = find_repository_files(root)
    print(f"找到 {len(repo_files)} 个 Repository 文件")

    total_changes = 0
    modified_files = []

    for filepath in repo_files:
        try:
            content = filepath.read_text(encoding='utf-8')
        except Exception as e:
            print(f"  跳过 {filepath}: {e}")
            continue

        # 跳过已经是 PG 占位符的文件（已含 %s）
        if '%s' in content:
            # 但仍需检查是否有混合的 ?
            if '?' in content:
                pass  # 继续处理
            else:
                continue

        new_content, changes = convert_placeholders(content)
        
        if changes > 0:
            total_changes += changes
            modified_files.append((filepath, changes))
            if args.check:
                print(f"  [预览] {filepath.relative_to(root)} — {changes} 处替换")
            elif args.apply:
                # 备份原内容到 .bak
                backup_path = filepath.with_suffix(filepath.suffix + '.bak')
                backup_path.write_text(content, encoding='utf-8')
                filepath.write_text(new_content, encoding='utf-8')
                print(f"  [已替换] {filepath.relative_to(root)} — {changes} 处替换")

    print(f"\n总计: {total_changes} 处占位符替换, {len(modified_files)} 个文件修改")

    if args.check:
        print("\n以上为预览，运行 --apply 执行替换")
    elif args.apply:
        print("\n替换完成！备份文件 (.bak) 已创建，确认无误后可删除。")


if __name__ == '__main__':
    main()
