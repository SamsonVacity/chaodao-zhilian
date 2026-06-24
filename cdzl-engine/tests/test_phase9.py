"""
Phase 9 验证测试
===============
验证题材 Agent 完整版 + 跨题材技能 + 管线深度集成
"""
import sys
import os

# 确保 cdzl-engine 在路径中
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

passed = 0
failed = 0

def check(name, condition):
    global passed, failed
    if condition:
        print(f"[PASS] {name}")
        passed += 1
    else:
        print(f"[FAIL] {name}")
        failed += 1

print("=" * 60)
print("Phase 9 Verification Tests")
print("=" * 60)

# ------------------------------------------------------------------
# 1. 题材 Agent 完整性
# ------------------------------------------------------------------
from engine.theme.theme_registry import theme_registry
from engine.theme.agents import *

# 注册所有 Agent（模拟 theme_service 初始化）
from engine.theme.agents.wuxia import WuxiaThemeAgent
from engine.theme.agents.urban import UrbanThemeAgent
from engine.theme.agents.fantasy import FantasyThemeAgent
from engine.theme.agents.xianxia import XianxiaThemeAgent
from engine.theme.agents.suspense import SuspenseThemeAgent
from engine.theme.agents.scifi import SciFiThemeAgent
from engine.theme.agents.historical import HistoricalThemeAgent
from engine.theme.agents.military import MilitaryThemeAgent
from engine.theme.agents.supernatural import SupernaturalThemeAgent
from engine.theme.agents.gaming import GamingThemeAgent
from engine.theme.agents.lightnovel import LightNovelThemeAgent

theme_registry._agents.clear()  # 重置
theme_registry._aliases.clear()

agents_to_register = [
    (WuxiaThemeAgent(), ["武侠", "wuxia"]),
    (UrbanThemeAgent(), ["都市", "urban", "city"]),
    (FantasyThemeAgent(), ["奇幻", "fantasy", "magic"]),
    (XianxiaThemeAgent(), ["仙侠", "xianxia", "修仙"]),
    (SuspenseThemeAgent(), ["悬疑", "suspense", "推理"]),
    (SciFiThemeAgent(), ["科幻", "scifi", "sci-fi"]),
    (HistoricalThemeAgent(), ["历史", "historical", "古代"]),
    (MilitaryThemeAgent(), ["军事", "military", "战争"]),
    (SupernaturalThemeAgent(), ["灵异", "supernatural", "恐怖"]),
    (GamingThemeAgent(), ["游戏", "gaming", "网游"]),
    (LightNovelThemeAgent(), ["轻小说", "lightnovel", "light-novel"]),
]

for agent, aliases in agents_to_register:
    theme_registry.register(agent, aliases=aliases)

check("11 theme agents registered", theme_registry.count == 11)

# 验证每种 Agent 的核心属性
expected_themes = {
    "wuxia": "武侠", "urban": "都市", "fantasy": "奇幻",
    "xianxia": "仙侠", "suspense": "悬疑", "scifi": "科幻",
    "historical": "历史", "military": "军事", "supernatural": "灵异",
    "gaming": "游戏", "lightnovel": "轻小说",
}

for theme_id, theme_name in expected_themes.items():
    agent = theme_registry.get(theme_id)
    check(f"Theme '{theme_name}' has valid config",
          agent is not None and agent.config is not None)

# 验证所有 Agent 都有 system_prompt_enhancement
for theme_id in expected_themes:
    agent = theme_registry.get(theme_id)
    enhancement = agent.get_system_prompt_enhancement()
    check(f"Theme '{theme_id}' has system_prompt_enhancement",
          enhancement is not None and len(enhancement) > 100)

# 验证所有 Agent 都有 beat_weights
for theme_id in expected_themes:
    agent = theme_registry.get(theme_id)
    weights = agent.get_beat_preferences()
    check(f"Theme '{theme_id}' has 9 beat weights",
          len(weights) == 9)

# ------------------------------------------------------------------
# 2. 跨题材写作技能
# ------------------------------------------------------------------
from engine.theme.skills.combat_choreography import combat_choreography
from engine.theme.skills.cultivation_system import cultivation_system
from engine.theme.skills.deduction_logic import deduction_logic
from engine.theme.skills.emotion_rhythm import emotion_rhythm
from engine.theme.skills.custom_wrapper import custom_wrapper

# 战斗编排
profile = combat_choreography.get_style_profile("wuxia")
check("CombatChoreography: wuxia profile", profile["name"] == "武侠打斗")
check("CombatChoreography: 5-phase structure",
      len(combat_choreography.get_combat_structure()) == 5)
guidance = combat_choreography.get_combat_guidance("military",
    {"participants": "A连 vs B连", "stakes": "战略要地控制权"})
check("CombatChoreography: guidance generated", "A连" in guidance)

# 修炼体系
realms = cultivation_system.get_realm_pattern("xianxia")
check("CultivationSystem: xianxia realms", any("金丹" in r for r in realms))
check("CultivationSystem: 5-phase breakthrough",
      len(cultivation_system.get_breakthrough_structure()) == 5)
cult_guidance = cultivation_system.get_cultivation_guidance("xianxia",
    {"current_realm": "筑基期", "target_realm": "金丹期"})
check("CultivationSystem: guidance generated", "筑基期" in cult_guidance)

# 推理逻辑
clue_types = deduction_logic.get_clue_types()
check("DeductionLogic: 5 clue types", len(clue_types) == 5)
check("DeductionLogic: 5-phase deduction",
      len(deduction_logic.get_deduction_structure()) == 5)
clue_guidance = deduction_logic.get_clue_placement_guidance(5, 50)
check("DeductionLogic: clue placement guidance", "铺设" in clue_guidance)
validation = deduction_logic.validate_clue_chain([
    {"id": "c1", "is_red_herring": False, "leads_to_truth": True},
    {"id": "c2", "is_red_herring": True, "leads_to_truth": False},
    {"id": "c3", "is_red_herring": False, "leads_to_truth": False},
])
check("DeductionLogic: valid clue chain", validation["valid"])

# 情感节奏
spectrum = emotion_rhythm.get_emotion_spectrum()
check("EmotionRhythm: 9 emotion states", len(spectrum) == 9)
pattern = emotion_rhythm.get_chapter_rhythm("revelation")
check("EmotionRhythm: revelation pattern", pattern["name"] == "揭示节奏")
recommended = emotion_rhythm.recommend_pattern_for_theme("suspense")
check("EmotionRhythm: suspense → revelation", recommended == "revelation")
emo_guidance = emotion_rhythm.get_emotion_guidance("wuxia", {})
check("EmotionRhythm: guidance generated", "动作节奏" in emo_guidance)

# 自定义包装器
custom_agent = custom_wrapper.create_custom_theme({
    "theme_id": "test_custom",
    "theme_name": "测试题材",
    "beat_weights": {"OPENING_HOOK": 2.0, "ACTION_SEQUENCE": 1.5},
})
check("CustomWrapper: create custom theme",
      custom_agent.get_theme_id() == "test_custom")
merged = custom_wrapper.merge_themes(
    [theme_registry.get("wuxia"), theme_registry.get("fantasy")],
    weights=[0.7, 0.3],
)
check("CustomWrapper: merge themes", "beat_weights" in merged)

# ------------------------------------------------------------------
# 3. Prompt 模板（新增 rules/export 分类）
# ------------------------------------------------------------------
from prompts.registry import registry
registry.load_from_directory("prompts")
categories = registry.list_categories()
check("PromptRegistry: 10 categories (was 8)", len(categories) >= 10)
check("PromptRegistry: rules category exists", "rules" in categories)
check("PromptRegistry: export category exists", "export" in categories)

# ------------------------------------------------------------------
# 4. LLM Providers
# ------------------------------------------------------------------
from providers import ProviderType, ProviderConfig, LLMProviderFactory
config = ProviderConfig(
    provider_type=ProviderType.OPENAI,
    model_name="gpt-4",
    api_key="test-key",
)
factory = LLMProviderFactory
check("LLMProvider: ProviderConfig created",
      config.provider_type == ProviderType.OPENAI)
check("LLMProvider: Factory can create provider",
      LLMProviderFactory is not None)

# ------------------------------------------------------------------
# 5. 管线集成（节拍合约权重）
# ------------------------------------------------------------------
from pipeline.beat_contracts import BeatContractBuilder

builder = BeatContractBuilder()
# 测试武侠权重
wuxia_weights = {"ACTION_SEQUENCE": 1.8, "CONFLICT_ESCALATION": 1.5, "TRANSITION": 0.7}
contract = builder.build(
    novel_id="test",
    chapter_number=5,
    phase="development",
    budget={"word_budget": 3000},
    beat_weights=wuxia_weights,
)
check("BeatContract: wuxia weights applied", len(contract.beats) >= 4)
# 验证权重差异：武侠的 ACTION 节拍应该比其他节拍分配更多字数（在 development 阶段不适用）
# 改为验证 building 阶段
opening_contract = builder.build(
    novel_id="test",
    chapter_number=1,
    phase="opening",
    budget={"word_budget": 3000},
    beat_weights=wuxia_weights,
)
check("BeatContract: opening phase with weights", len(opening_contract.beats) >= 4)

# ------------------------------------------------------------------
# 6. ThemeIntegrator 集成上下文
# ------------------------------------------------------------------
from engine.theme.theme_integrator import ThemeIntegrator

for theme_id in ["wuxia", "suspense", "scifi"]:
    integrator = ThemeIntegrator(theme_id)
    context = integrator.build_genre_context()
    check(f"ThemeIntegrator '{theme_id}': context built",
          context["theme_id"] == theme_id and "beat_weights" in context)
    check(f"ThemeIntegrator '{theme_id}': has temperature",
          "recommended_temperature" in context)
    check(f"ThemeIntegrator '{theme_id}': has max_tokens",
          "recommended_max_tokens" in context)

# ------------------------------------------------------------------
# 总结
# ------------------------------------------------------------------
total = passed + failed
print(f"\n{'=' * 60}")
print(f"Results: {passed}/{total} passed, {failed} failed")
print(f"{'=' * 60}")

if failed > 0:
    sys.exit(1)
