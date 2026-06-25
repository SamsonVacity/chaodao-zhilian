"""
批量 JWT 鉴权补全脚本
为所有含 novel_id 的端点添加 get_current_user + verify_novel_ownership
"""
import re
import os

BASE = os.path.dirname(os.path.abspath(__file__))
API_DIR = os.path.join(BASE, "interfaces", "api", "v1")

# 所有需要处理的文件及导入修改
FILES = {
    "world/cast.py": {
        "import_add": "    get_current_user,\n    verify_novel_ownership,\n",
        "has_novel_service": False,
    },
    "world/knowledge.py": {
        "import_add": "    get_current_user,\n    verify_novel_ownership,\n",
        "has_novel_service": False,
    },
}

def fix_async_endpoint(filepath, has_novel_service):
    """为文件中的所有 async def 端点添加鉴权"""
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()
    
    lines = content.split('\n')
    new_lines = []
    i = 0
    modified = False
    
    while i < len(lines):
        line = lines[i]
        new_lines.append(line)
        
        # 检测 async def ...(novel_id: str,
        if line.strip().startswith('async def ') and 'novel_id' in lines[i+1] if i+1 < len(lines) else False:
            func_name = line.strip().split('(')[0].replace('async def ', '').strip()
            # 收集函数签名直到找到 ):
            j = i + 1
            while j < len(lines) and ')' not in lines[j]:
                j += 1
            
            if j < len(lines):
                # 检查是否已有 user 参数
                sig_lines = lines[i:j+1]
                sig_text = '\n'.join(sig_lines)
                if 'Depends(get_current_user)' in sig_text:
                    # 已有鉴权，跳过
                    i += 1
                    continue
                
                # 在 novel_id 参数后添加 user 参数
                for k in range(i+1, j+1):
                    if k > len(lines)-1:
                        break
                    check_line = lines[k]
                    if 'novel_id: str' in check_line and ',' in check_line:
                        # 在 novel_id 行后插入 user 参数
                        indent = ' ' * (len(check_line) - len(check_line.lstrip()))
                        new_lines.append(f'{indent}user: dict = Depends(get_current_user),')
                        modified = True
                        break
                
                # 在函数体开头（第一个非空非注释行）插入 verify_novel_ownership
                body_start = j + 1
                while body_start < len(lines):
                    stripped = lines[body_start].strip()
                    if stripped and not stripped.startswith('#'):
                        indent = ' ' * (len(lines[body_start]) - len(lines[body_start].lstrip()))
                        new_lines.append(f'{indent}await verify_novel_ownership(novel_id, user)')
                        modified = True
                        break
                    body_start += 1
                    if body_start > j + 10:  # 不要跑太远
                        break
        
        i += 1
    
    if modified:
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write('\n'.join(new_lines))
        print(f"✓ {filepath}")
    else:
        print(f"→ {filepath} (无需修改)")

# 处理所有文件
for rel_path, config in FILES.items():
    filepath = os.path.join(API_DIR, rel_path)
    if os.path.exists(filepath):
        fix_async_endpoint(filepath, config["has_novel_service"])
    else:
        print(f"✗ {filepath} 不存在")

print("\n完成！")
