"""
PromptRenderer — Jinja2 风格变量插值渲染器

支持的语法：
- {{ variable }} — 简单变量替换
- {{ variable | default("fallback") }} — 带默认值
- {{ variable | upper }} — 大写转换
- {% if variable %}...{% endif %} — 条件块
- {% for item in list %}...{% endfor %} — 循环块
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional


class PromptRenderer:
    """
    轻量级 Prompt 模板渲染器

    支持 Jinja2 核心语法子集，无需外部依赖。
    """

    def __init__(self):
        self._filters = {
            "default": lambda val, fallback="": val if val else fallback,
            "upper": lambda val: str(val).upper() if val else "",
            "lower": lambda val: str(val).lower() if val else "",
            "title": lambda val: str(val).title() if val else "",
            "length": lambda val: len(val) if val else 0,
            "join": lambda val, sep=", ": sep.join(map(str, val)) if isinstance(val, (list, tuple)) else str(val),
        }

    def render(self, template: str, variables: Dict[str, Any]) -> str:
        """
        渲染模板字符串

        Args:
            template: 包含 {{ }} 和 {% %} 的模板字符串
            variables: 变量字典

        Returns:
            渲染后的字符串
        """
        if not template:
            return ""

        result = template

        # 1. 处理 {% for item in list %}...{% endfor %}
        result = self._render_loops(result, variables)

        # 2. 处理 {% if variable %}...{% endif %} 和 {% if not variable %}...{% endif %}
        result = self._render_conditionals(result, variables)

        # 3. 处理 {{ variable | filter(args) }} 和 {{ variable }}
        result = self._render_variables(result, variables)

        return result

    def _render_variables(self, template: str, variables: Dict[str, Any]) -> str:
        """渲染 {{ variable }} 和 {{ variable | filter }} 语法"""

        def replace_var(match):
            full = match.group(1).strip()
            parts = [p.strip() for p in full.split("|")]
            var_name = parts[0]

            # 获取变量值（可能为 None 表示未提供）
            value = variables.get(var_name)

            # 应用过滤器（即使变量未提供，default 过滤器仍需生效）
            for filter_expr in parts[1:]:
                value = self._apply_filter(value, filter_expr)

            if value is not None and value != "":
                return str(value)
            elif var_name in variables:
                # 变量存在但值为空/None，返回空字符串
                return ""
            else:
                # 变量不存在且没有 default 过滤器生效，保留原样
                return f"{{{{ {full} }}}}"

        return re.sub(r"\{\{(.+?)\}\}", replace_var, template)

    def _render_conditionals(self, template: str, variables: Dict[str, Any]) -> str:
        """渲染 {% if variable %}...{% endif %} 语法"""

        def replace_if(match):
            cond_expr = match.group(1).strip()
            body = match.group(2)

            negate = False
            if cond_expr.startswith("not "):
                negate = True
                cond_expr = cond_expr[4:].strip()

            var_name = cond_expr.split()[0] if " " in cond_expr else cond_expr
            value = variables.get(var_name)

            condition_met = bool(value) if not negate else not bool(value)
            return body if condition_met else ""

        return re.sub(
            r"\{%\s*if\s+(.+?)\s*%\}(.*?)\{%\s*endif\s*%\}",
            replace_if,
            template,
            flags=re.DOTALL,
        )

    def _render_loops(self, template: str, variables: Dict[str, Any]) -> str:
        """渲染 {% for item in list %}...{% endfor %} 语法"""

        def replace_for(match):
            item_name = match.group(1).strip()
            list_name = match.group(2).strip()
            body = match.group(3)

            items = variables.get(list_name, [])
            if not isinstance(items, (list, tuple)):
                return ""

            results = []
            for item in items:
                loop_vars = dict(variables)
                loop_vars[item_name] = item
                rendered = self.render(body, loop_vars)
                results.append(rendered)

            return "\n".join(results)

        return re.sub(
            r"\{%\s*for\s+(\w+)\s+in\s+(\w+)\s*%\}(.*?)\{%\s*endfor\s*%\}",
            replace_for,
            template,
            flags=re.DOTALL,
        )

    def _apply_filter(self, value: Any, filter_expr: str) -> Any:
        """应用单个过滤器"""
        # 解析过滤器名和参数
        match = re.match(r"(\w+)(?:\((.*)\))?", filter_expr)
        if not match:
            return value

        filter_name = match.group(1)
        args_str = match.group(2) or ""

        if filter_name not in self._filters:
            return value

        filter_fn = self._filters[filter_name]

        # 解析参数（支持带引号的字符串参数）
        args = []
        if args_str:
            # 使用更精确的解析：匹配引号字符串或裸词
            arg_matches = re.findall(r"""'([^']*)'|"([^"]*)"|(\S+)""", args_str)
            for m in arg_matches:
                # m 是 tuple: (single_quoted, double_quoted, bare)
                arg = m[0] or m[1] or m[2]
                args.append(arg)

        try:
            return filter_fn(value, *args)
        except Exception:
            return value

    def render_template(
        self,
        system_prompt: str,
        user_prompt: str,
        variables: Dict[str, Any],
    ) -> tuple:
        """
        渲染 system 和 user prompt

        Returns:
            (rendered_system, rendered_user)
        """
        system = self.render(system_prompt, variables)
        user = self.render(user_prompt, variables)
        return system, user


# 全局单例
renderer = PromptRenderer()
