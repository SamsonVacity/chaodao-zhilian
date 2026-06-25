"""批量 JWT 鉴权补全脚本 — 处理所有剩余路由文件"""
import re
import os

BASE = os.path.dirname(os.path.abspath(__file__))
API_V1 = os.path.join(BASE, "interfaces", "api", "v1")

FILES_TO_PATCH = [
    "world/cast.py",
    "world/knowledge.py",
    "world/knowledge_graph_routes.py",
    "world/worldbuilding_routes.py",
    "blueprint/confluence_routes.py",
    "blueprint/continuous_planning_routes.py",
    "blueprint/story_structure.py",
    "analyst/foreshadow_ledger.py",
    "analyst/narrative_state.py",
    "analyst/voice.py",
    "audit/chapter_review_routes.py",
    "audit/macro_refactor.py",
]

for rel_path in FILES_TO_PATCH:
    filepath = os.path.join(API_V1, rel_path)
    if not os.path.exists(filepath):
        print(f"⚠️ 跳过: {rel_path} (不存在)")
        continue
    
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()
    
    original = content
    modified = False
    
    # 提取文件名的一部分作为基名（用于从 dependences import 的相对层级）
    depth = rel_path.count('/') + 1
    prefix = '../' * depth if depth > 1 else ''
    
    # 检查是否所有端点已有 get_current_user — 只有 all endpoints already patched 才跳过
    # 简单判断：如果文件中存在 Depends(get_current_user) 则可能已有部分鉴权，但仍需逐个检查
    pass
    
    # 1. 修改接口依赖导入 — 添加 get_current_user, verify_novel_ownership
    # 匹配 from interfaces.api.dependencies import ( ... )
    import_pattern = r'(from interfaces\.api\.dependencies import\s*\()'
    import_match = re.search(import_pattern, content)
    
    if import_match:
        # Simple import line
        simple_import = r"from interfaces\.api\.dependencies import ([^\n(]+)"
        simple_match = re.search(simple_import, content)
        if simple_match:
            content = re.sub(
                simple_import,
                r"\g<0>, get_current_user, verify_novel_ownership",
                content
            )
            modified = True
        else:
            # Multi-line import block: find the closing paren and add before it
            # Look for the last import item before closing paren
            multi_pattern = r'(from interfaces\.api\.dependencies import\s*\([^)]*?)(\n\s*\))'
            multi_match = re.search(multi_pattern, content, re.DOTALL)
            if multi_match:
                content = re.sub(
                    multi_pattern,
                    r'\1    get_current_user,\n    verify_novel_ownership,\n\2',
                    content,
                    flags=re.DOTALL
                )
                modified = True
    
    # 2. 为每个 async def 端点添加 user 参数和 await verify_novel_ownership
    # 匹配 async def 函数，且在参数中有 novel_id: str
    lines = content.split('\n')
    new_lines = []
    i = 0
    skip_to = -1
    added_count = 0
    
    while i < len(lines):
        if i <= skip_to:
            i += 1
            continue
        
        line = lines[i]
        
        # 检测 async def 函数定义
        if re.match(r'^\s*async def ', line):
            func_start = i
            
            # 收集函数签名（直到找到 ):）
            sig_lines = []
            j = i
            while j < len(lines):
                sig_lines.append(lines[j])
                if ')' in lines[j] and not lines[j].strip().startswith('#'):
                    # 检查冒号结尾
                    if lines[j].rstrip().endswith(':'):
                        break
                    if j + 1 < len(lines) and lines[j + 1].strip() == ':':
                        sig_lines.append(lines[j + 1])
                        j += 1
                        break
                j += 1
                if j - i > 10:
                    break
            
            sig_text = '\n'.join(sig_lines)
            
            # 检查是否已有鉴权
            if 'Depends(get_current_user)' in sig_text:
                new_lines.append(line)
                i += 1
                continue
            
            # 检查是否有 novel_id 参数
            if 'novel_id' not in sig_text:
                new_lines.append(line)
                i += 1
                continue
            
            # 有 novel_id，需要加鉴权
            # 找到 novel_id: str 行并在其后插入 user 参数
            for k, sl in enumerate(sig_lines):
                if 'novel_id: str' in sl:
                    indent = ' ' * (len(sl) - len(sl.lstrip()) + 4)
                    # Insert after novel_id line
                    sig_lines.insert(k + 1, f'{indent}user: dict = Depends(get_current_user),')
                    break
            
            # 输出修改后的签名
            for sl in sig_lines:
                new_lines.append(sl)
            
            # 找到函数体的第一行代码（跳过 docstring，空行，注释）
            body_idx = j + 1
            while body_idx < len(lines):
                stripped = lines[body_idx].strip()
                if stripped and not stripped.startswith('#') and not stripped.startswith('"""') and not stripped.startswith("'''"):
                    break
                # 跳过 docstring
                if stripped.startswith('"""') or stripped.startswith("'''"):
                    # 多行 docstring
                    if stripped.count('"""') >= 2 or stripped.count("'''") >= 2:
                        body_idx += 1
                    else:
                        body_idx += 1
                        while body_idx < len(lines) and ('"""' not in lines[body_idx] and "'''" not in lines[body_idx]):
                            body_idx += 1
                        body_idx += 1
                else:
                    body_idx += 1
                if body_idx - j > 15:
                    break
            
            # 插入 verify_novel_ownership
            if body_idx < len(lines):
                body_indent = ' ' * (len(lines[body_idx]) - len(lines[body_idx].lstrip()))
                new_lines.append(f'{body_indent}await verify_novel_ownership(novel_id, user)')
                added_count += 1
            
            i = j + 1
            skip_to = body_idx - 1
            continue
        
        # 检测 def (sync) 函数定义，同样检查 novel_id
        if re.match(r'^\s*def ', line) and 'async def' not in line:
            func_start = i
            sig_lines = []
            j = i
            while j < len(lines):
                sig_lines.append(lines[j])
                if ')' in lines[j] and not lines[j].strip().startswith('#'):
                    if lines[j].rstrip().endswith(':'):
                        break
                    if j + 1 < len(lines) and lines[j + 1].strip() == ':':
                        sig_lines.append(lines[j + 1])
                        j += 1
                        break
                j += 1
                if j - i > 10:
                    break
            
            sig_text = '\n'.join(sig_lines)
            
            if 'Depends(get_current_user)' in sig_text or 'Depends(require_admin)' in sig_text:
                new_lines.append(line)
                i += 1
                continue
            
            if 'novel_id' not in sig_text:
                new_lines.append(line)
                i += 1
                continue
            
            # sync 函数 — 使用 _resolve_user_filter 模式
            for k, sl in enumerate(sig_lines):
                if 'novel_id: str' in sl:
                    indent = ' ' * (len(sl) - len(sl.lstrip()) + 4)
                    sig_lines.insert(k + 1, f'{indent}user: dict = Depends(get_current_user),')
                    break
            
            for sl in sig_lines:
                new_lines.append(sl)
            
            # 找到函数体
            body_idx = j + 1
            while body_idx < len(lines):
                stripped = lines[body_idx].strip()
                if stripped and not stripped.startswith('#') and not stripped.startswith('"""') and not stripped.startswith("'''"):
                    break
                if stripped.startswith('"""') or stripped.startswith("'''"):
                    if stripped.count('"""') >= 2 or stripped.count("'''") >= 2:
                        body_idx += 1
                    else:
                        body_idx += 1
                        while body_idx < len(lines) and ('"""' not in lines[body_idx] and "'''" not in lines[body_idx]):
                            body_idx += 1
                        body_idx += 1
                else:
                    body_idx += 1
                if body_idx - j > 15:
                    break
            
            if body_idx < len(lines):
                body_indent = ' ' * (len(lines[body_idx]) - len(lines[body_idx].lstrip()))
                new_lines.append(f'{body_indent}user_filter = _resolve_user_filter(user)')
                new_lines.append(f'{body_indent}if user_filter is not None:')
                new_lines.append(f'{body_indent}    from interfaces.api.dependencies import get_novel_service as _gns')
                new_lines.append(f'{body_indent}    if _gns().get_novel(novel_id, user_filter) is None:')
                new_lines.append(f'{body_indent}        raise HTTPException(status_code=404, detail="小说不存在或无权访问")')
                added_count += 1
            
            i = j + 1
            skip_to = body_idx - 1
            continue
        
        new_lines.append(line)
        i += 1
    
    content = '\n'.join(new_lines)
    modified = modified or added_count > 0
    
    if modified:
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(content)
        print(f"✅ {rel_path} ({added_count} 端点)")
    else:
        print(f"→ {rel_path} (无需修改)")

print("\n全部完成！")
