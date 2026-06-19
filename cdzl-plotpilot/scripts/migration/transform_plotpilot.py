#!/usr/bin/env python3
"""PlotPilot → cdzl-frontend 批量迁移：Naive→EL 标签替换 + API 适配"""
import re, os

TARGET = r"D:\WorkBuddy Work\chaodao-zhilian\cdzl-frontend\src\plotpilot"

# 标签映射 (<n-xxx>...</n-xxx> → <el-xxx>...</el-xxx>)
TAG_REPLACE = {
    "n-button": "el-button", "n-input": "el-input",
    "n-input-number": "el-input-number", "n-select": "el-select",
    "n-option": "el-option", "n-option-group": "el-option-group",
    "n-checkbox": "el-checkbox", "n-checkbox-group": "el-checkbox-group",
    "n-radio": "el-radio", "n-radio-group": "el-radio-group",
    "n-switch": "el-switch", "n-slider": "el-slider",
    "n-date-picker": "el-date-picker", "n-time-picker": "el-time-picker",
    "n-upload": "el-upload", "n-rate": "el-rate",
    "n-color-picker": "el-color-picker", "n-cascader": "el-cascader",
    "n-card": "el-card", "n-tag": "el-tag",
    "n-progress": "el-progress", "n-tree": "el-tree",
    "n-badge": "el-badge", "n-avatar": "el-avatar",
    "n-skeleton": "el-skeleton", "n-empty": "el-empty",
    "n-result": "el-result", "n-statistic": "el-statistic",
    "n-descriptions": "el-descriptions",
    "n-descriptions-item": "el-descriptions-item",
    "n-image": "el-image", "n-carousel": "el-carousel",
    "n-carousel-item": "el-carousel-item",
    "n-steps": "el-steps", "n-step": "el-step",
    "n-timeline": "el-timeline", "n-timeline-item": "el-timeline-item",
    "n-collapse": "el-collapse",
    "n-collapse-item": "el-collapse-item",
    "n-divider": "el-divider",
    "n-menu": "el-menu", "n-menu-item": "el-menu-item",
    "n-submenu": "el-sub-menu", "n-breadcrumb": "el-breadcrumb",
    "n-breadcrumb-item": "el-breadcrumb-item",
    "n-page-header": "el-page-header",
    "n-tabs": "el-tabs", "n-tab-pane": "el-tab-pane",
    "n-tab": "el-tab-pane", "n-dropdown": "el-dropdown",
    "n-dropdown-item": "el-dropdown-item",
    "n-back-top": "el-backtop",
    "n-modal": "el-dialog", "n-drawer": "el-drawer",
    "n-popover": "el-popover", "n-tooltip": "el-tooltip",
    "n-popconfirm": "el-popconfirm", "n-alert": "el-alert",
    "n-spin": "el-loading", "n-watermark": "el-watermark",
    "n-space": "el-space",
    "n-grid": "el-row", "n-gi": "el-col",
    "n-row": "el-row", "n-col": "el-col",
    "n-layout": "el-container",
    "n-layout-content": "el-main",
    "n-layout-header": "el-header",
    "n-layout-sider": "el-aside",
    "n-layout-footer": "el-footer",
    "n-scrollbar": "el-scrollbar",
    "n-form": "el-form", "n-form-item": "el-form-item",
    "n-form-item-gi": "el-form-item",
    "n-auto-complete": "el-autocomplete",
    "n-dynamic-input": "el-input",
    "n-data-table": "el-table",
    "n-icon": "el-icon",
    "n-float-button": "el-button",
    "n-text": "span", "n-p": "p",
    "n-h1": "h1", "n-h2": "h2", "n-h3": "h3",
    "n-h4": "h4", "n-h5": "h5", "n-h6": "h6",
    "n-ul": "ul", "n-ol": "ol", "n-li": "li",
    "n-blockquote": "blockquote", "n-a": "a",
    "n-code": "code", "n-ellipsis": "span",
    "n-gradient-text": "span", "n-time": "span",
    "n-log": "pre", "n-thing": "div",
    "n-flex": "div",
    "n-table": "el-table",
    "n-th": "el-table-column",
    "n-float-button-group": "div",
    "n-config-provider": "",
    "n-message-provider": "",
    "n-dialog-provider": "",
    "n-notification-provider": "",
    "n-loading-bar-provider": "",
    "n-global-style": "",
    "n-icon-wrapper": "span",
    "n-anchor": "el-anchor",
}

# 属性映射
ATTR_REPLACE = {
    ':type="error"': ':type="danger"',
    'type="error"': 'type="danger"',
    'ghost': 'plain',
    'tertiary': 'default',
    'secondary': 'default',
    'quaternary': 'text',
    '@update:value': '@update:model-value',
    '@update:show': '@update:model-value',
    '@update:checked': '@update:model-value',
    'on-update:value': '@update:model-value',
    'on-update:show': '@update:model-value',
    'on-update:checked': '@update:model-value',
    'on-positive-click': '@confirm',
    'on-negative-click': '@cancel',
    'label-placement': 'label-position',
    'size="tiny"': 'size="small"',
    'text-color': 'color',
    ':bordered': 'border',
}

# 文本替换
TEXT_REPLACE = {
    "'/api/v1'": "'/plotpilot'",
    '"/api/v1"': '"/plotpilot"',
    "'/api'": "'/plotpilot'",
    '"/api"': '"/plotpilot"',
    "'/book/'": "'/plotpilot/book/'",
    '"/book/"': '"/plotpilot/book/"',
    "router.push('/')": "router.push('/plotpilot')",
    'router.push("/")': 'router.push("/plotpilot")',
    "router.replace('/')": "router.replace('/plotpilot')",
    'router.replace("/")': 'router.replace("/plotpilot")',
    "name: 'Home'": "name: 'PlotPilotHome'",
    "VITE_API_BASE_URL || '/api/v1'": "'/plotpilot'",
    'VITE_API_BASE_URL || "/api/v1"': "'/plotpilot'",
}


def replace_tags(text):
    """替换 Naive UI 标签为 Element Plus 标签"""
    for old, new in TAG_REPLACE.items():
        if new == "":
            # 移除整个标签及其内容（用于 provider 类）
            text = re.sub(f'<{old}[^>]*>', '', text)
            text = re.sub(f'</{old}>', '', text)
            continue
        # 开始标签
        text = re.sub(f'<{old}(\\s|>)', f'<{new}\\1', text)
        text = re.sub(f'<{old}$', f'<{new}', text)
        # 结束标签
        text = text.replace(f'</{old}>', f'</{new}>')
    return text


def replace_attrs(text):
    """替换属性"""
    for old, new in ATTR_REPLACE.items():
        text = text.replace(old, new)
    return text


def replace_text(text):
    """文本级别替换"""
    for old, new in TEXT_REPLACE.items():
        text = text.replace(old, new)
    return text


def clean_imports(text):
    """清理不需要的导入"""
    # 移除 naive-ui 导入
    text = re.sub(r"import\s+\{[^}]*\}\s+from\s+['\"]naive-ui['\"]\s*;?\n?", '', text)
    text = re.sub(r"import\s+type\s+\{[^}]*\}\s+from\s+['\"]naive-ui['\"]\s*;?\n?", '', text)
    # 移除 @vicons 导入
    text = re.sub(r"import\s+\{[^}]*\}\s+from\s+['\"]@vicons/[^'\"]+['\"]\s*;?\n?", '', text)
    # 移除 Tauri
    text = re.sub(r"import\s+.*@tauri-apps.*\n?", '', text)
    text = re.sub(r'await\s+initApiClient\(\)\s*;?\n?', '', text)
    text = text.replace('void bootstrap()', '// bootstrap simplified for cdzl-frontend\nvoid bootstrap()')
    return text


def process_file(filepath):
    with open(filepath, 'r', encoding='utf-8', errors='replace') as f:
        content = f.read()

    original = content

    # 只处理 .vue 和 .ts 文件中的模板部分
    if filepath.endswith('.vue'):
        # 找 <template> 区域
        tmpl_match = re.search(r'<template>(.*?)</template>', content, re.DOTALL)
        if tmpl_match:
            tmpl = tmpl_match.group(1)
            tmpl_new = replace_tags(tmpl)
            tmpl_new = replace_attrs(tmpl_new)
            content = content.replace(tmpl, tmpl_new)

        # 找 <script> 区域做文本替换
        script_match = re.search(r'<script[^>]*>(.*?)</script>', content, re.DOTALL)
        if script_match:
            scr = script_match.group(1)
            scr_new = replace_text(scr)
            scr_new = clean_imports(scr_new)
            content = content.replace(scr, scr_new)
    else:
        # .ts 文件
        content = replace_text(content)
        content = clean_imports(content)

    if content != original:
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(content)
        return True
    return False


def main():
    count = changed = 0
    for root, dirs, files in os.walk(TARGET):
        for f in files:
            if f.endswith(('.vue', '.ts', '.js')):
                count += 1
                fp = os.path.join(root, f)
                try:
                    if process_file(fp):
                        changed += 1
                except Exception as e:
                    print(f"  ✗ {os.path.relpath(fp, TARGET)}: {e}")

    print(f"\n处理完成: {changed}/{count} 文件已修改")


if __name__ == '__main__':
    main()
