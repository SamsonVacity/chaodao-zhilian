"""
Phase 8 验证测试：Prompt 模板系统 + 题材 Agent
"""
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from prompts.registry import registry
from prompts.renderer import renderer


def test_load_prompts():
    """测试 Prompt 加载"""
    count = registry.load_from_directory(
        os.path.join(os.path.dirname(os.path.dirname(__file__)), "prompts")
    )
    assert count > 0, f"Expected >0 templates, got {count}"
    print(f"[PASS] Loaded {count} prompt templates")
    print(f"       Categories: {registry.list_categories()}")
    return count


def test_variable_interpolation():
    """测试变量插值"""
    result = renderer.render(
        "第{{ chapter }}章：{{ title }}",
        {"chapter": 5, "title": "风云突变"},
    )
    assert result == "第5章：风云突变", f"Got: {result}"
    print("[PASS] Variable interpolation")


def test_default_filter():
    """测试默认值过滤器"""
    result = renderer.render(
        '题材：{{ genre | default("武侠") }}',
        {},
    )
    assert "武侠" in result, f"Got: {result}"
    print(f"[PASS] Default filter: {result}")


def test_conditional():
    """测试条件渲染"""
    result = renderer.render(
        "{% if name %}{{ name }}来了{% endif %}",
        {"name": "张三"},
    )
    assert result == "张三来了", f"Got: {result}"
    print(f"[PASS] Conditional (true): {result}")

    result = renderer.render(
        "{% if not name %}无人{% endif %}",
        {},
    )
    assert result == "无人", f"Got: {result}"
    print(f"[PASS] Conditional (false): {result}")


def test_template_render():
    """测试模板渲染"""
    template = registry.get("generation.chapter_draft")
    assert template is not None, "Template not found"

    system, user = renderer.render_template(
        template.system_prompt,
        template.user_prompt,
        {
            "chapter_number": 3,
            "chapter_title": "",
            "phase": "development",
            "word_budget": 3000,
            "beat_contract": "OPENING_HOOK: test beat",
            "context": "Previous chapter: hero entered forest.",
            "character_focus": "",
            "foreshadows_active": "",
            "genre": "武侠",
            "genre_style_notes": "",
        },
    )
    assert len(system) > 0, "System prompt empty"
    assert len(user) > 0, "User prompt empty"
    assert "3" in user, "Missing chapter number in user prompt"
    assert "OPENING_HOOK" in user, "Missing beat in user prompt"
    assert "forest" in user, "Missing context in user prompt"
    print(f"[PASS] Template render: system={len(system)} chars, user={len(user)} chars")


def test_theme_agents():
    """测试题材 Agent"""
    from engine.theme.agents.wuxia import WuxiaThemeAgent
    from engine.theme.agents.urban import UrbanThemeAgent
    from engine.theme.agents.fantasy import FantasyThemeAgent
    from engine.theme.theme_registry import theme_registry

    # 注册
    theme_registry.register(WuxiaThemeAgent(), aliases=["武侠", "wuxia"])
    theme_registry.register(UrbanThemeAgent(), aliases=["都市", "urban"])
    theme_registry.register(FantasyThemeAgent(), aliases=["奇幻", "fantasy"])

    assert theme_registry.count == 3, f"Expected 3 themes, got {theme_registry.count}"

    # 获取题材
    wuxia = theme_registry.get("wuxia")
    assert wuxia is not None, "Wuxia theme not found"
    enhancement = wuxia.get_system_prompt_enhancement()
    assert len(enhancement) > 100, f"Enhancement too short: {len(enhancement)}"
    print(f"[PASS] Theme agents: {theme_registry.count} themes registered")

    # 测试集成器
    from engine.theme.theme_integrator import ThemeIntegrator
    integrator = ThemeIntegrator("wuxia")
    ctx = integrator.build_genre_context()
    assert ctx["theme_id"] == "wuxia"
    assert len(ctx["style_guide"]) > 0
    assert len(ctx["beat_weights"]) > 0
    print(f"[PASS] Theme integrator: context built for {ctx['theme_id']}")


def test_fusion_config():
    """测试融合配置"""
    from engine.theme.fusion_config import create_fusion_config
    from engine.theme.theme_registry import theme_registry

    # 确保 agents 已注册
    if theme_registry.count == 0:
        from engine.theme.agents.wuxia import WuxiaThemeAgent
        from engine.theme.agents.urban import UrbanThemeAgent
        theme_registry.register(WuxiaThemeAgent())
        theme_registry.register(UrbanThemeAgent())

    fusion = create_fusion_config("wuxia", [("urban", 0.3)])
    weights = fusion.get_effective_beat_weights()
    assert len(weights) > 0, "No beat weights"
    print(f"[PASS] Fusion config: {len(weights)} beat weights computed")


if __name__ == "__main__":
    print("=" * 60)
    print("Phase 8 Verification Tests")
    print("=" * 60)

    test_load_prompts()
    test_variable_interpolation()
    test_default_filter()
    test_conditional()
    test_template_render()
    test_theme_agents()
    test_fusion_config()

    print("\n" + "=" * 60)
    print("ALL TESTS PASSED!")
    print("=" * 60)
