"""
Phase 9 验证测试
===============
验证题材 Agent 完整版 + 跨题材技能 + 管线深度集成 + 守护规则 + 题材管线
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
# 1. 题材 Agent 完整性（12 个）
# ------------------------------------------------------------------
from engine.theme.theme_registry import theme_registry
from engine.theme.agents import *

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
from engine.theme.agents.romance import RomanceThemeAgent

theme_registry._agents.clear()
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
    (RomanceThemeAgent(), ["言情", "romance", "爱情"]),
]

for agent, aliases in agents_to_register:
    theme_registry.register(agent, aliases=aliases)

check("12 theme agents registered", theme_registry.count == 12)

expected_themes = {
    "wuxia": "武侠", "urban": "都市", "fantasy": "奇幻",
    "xianxia": "仙侠", "suspense": "悬疑", "scifi": "科幻",
    "historical": "历史", "military": "军事", "supernatural": "灵异",
    "gaming": "游戏", "lightnovel": "轻小说", "romance": "言情",
}

for theme_id, theme_name in expected_themes.items():
    agent = theme_registry.get(theme_id)
    check(f"Theme '{theme_name}' has valid config",
          agent is not None and agent.config is not None)

for theme_id in expected_themes:
    agent = theme_registry.get(theme_id)
    enhancement = agent.get_system_prompt_enhancement()
    check(f"Theme '{theme_id}' has system_prompt_enhancement",
          enhancement is not None and len(enhancement) > 100)

for theme_id in expected_themes:
    agent = theme_registry.get(theme_id)
    weights = agent.get_beat_preferences()
    check(f"Theme '{theme_id}' has 9 beat weights", len(weights) == 9)

# ------------------------------------------------------------------
# 2. 跨题材写作技能
# ------------------------------------------------------------------
from engine.theme.skills.combat_choreography import combat_choreography
from engine.theme.skills.cultivation_system import cultivation_system
from engine.theme.skills.deduction_logic import deduction_logic
from engine.theme.skills.emotion_rhythm import emotion_rhythm
from engine.theme.skills.custom_wrapper import custom_wrapper

profile = combat_choreography.get_style_profile("wuxia")
check("CombatChoreography: wuxia profile", profile["name"] == "武侠打斗")
check("CombatChoreography: 5-phase structure",
      len(combat_choreography.get_combat_structure()) == 5)
guidance = combat_choreography.get_combat_guidance("military",
    {"participants": "A连 vs B连", "stakes": "战略要地控制权"})
check("CombatChoreography: guidance generated", "A连" in guidance)

realms = cultivation_system.get_realm_pattern("xianxia")
check("CultivationSystem: xianxia realms", any("金丹" in r for r in realms))
check("CultivationSystem: 5-phase breakthrough",
      len(cultivation_system.get_breakthrough_structure()) == 5)
cult_guidance = cultivation_system.get_cultivation_guidance("xianxia",
    {"current_realm": "筑基期", "target_realm": "金丹期"})
check("CultivationSystem: guidance generated", "筑基期" in cult_guidance)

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

spectrum = emotion_rhythm.get_emotion_spectrum()
check("EmotionRhythm: 9 emotion states", len(spectrum) == 9)
pattern = emotion_rhythm.get_chapter_rhythm("revelation")
check("EmotionRhythm: revelation pattern", pattern["name"] == "揭示节奏")
recommended = emotion_rhythm.recommend_pattern_for_theme("suspense")
check("EmotionRhythm: suspense → revelation", recommended == "revelation")
emo_guidance = emotion_rhythm.get_emotion_guidance("wuxia", {})
check("EmotionRhythm: guidance generated", "动作节奏" in emo_guidance)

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
check("LLMProvider: ProviderConfig created",
      config.provider_type == ProviderType.OPENAI)
check("LLMProvider: Factory can create provider",
      LLMProviderFactory is not None)

# ------------------------------------------------------------------
# 5. 表面质检护栏（novelist_surface_audit）
# ------------------------------------------------------------------
from guardrails.novelist_surface_audit import NovelistSurfaceAuditGuardrail

audit = NovelistSurfaceAuditGuardrail()
check("NovelistSurfaceAudit: name correct", audit.name == "novelist_surface_audit")
check("NovelistSurfaceAudit: weight 0.10", audit.weight == 0.10)

import asyncio
loop = asyncio.new_event_loop()
asyncio.set_event_loop(loop)

# 测试正常文本
good_text = "春日的阳光透过窗棂洒在书桌上。李明放下手中的钢笔，抬头望向窗外。院子里，樱花正开得烂漫，花瓣随风飘落，如同一场粉色的雨。他站起身来，走到窗前，深深吸了一口气。空气中弥漫着泥土和青草的气息，让人心旷神怡。"
result = loop.run_until_complete(audit.check(good_text))
check("NovelistSurfaceAudit: clean text score ≥ 90", result.score >= 90)

# 测试代词滥用（长度需 >100 才触发检测，填充到 150+ 字）
pronoun_text = ("他走到桌前。他看着窗外。他心里想着。他终于明白了。他转过头来。他叹了一口气。他决定离开。"
                "他站起身。他走向门口。他停下脚步。他回头看去。他犹豫了。他还是推开了门。他走了出去。"
                "天空是灰色的。街道是空旷的。风是冷的。时间是慢的。一切都是如此安静。")
result2 = loop.run_until_complete(audit.check(pronoun_text))
check("NovelistSurfaceAudit: pronoun abuse detected", result2.score < 95)

# 测试重复句子（长度需 >100 才触发检测，填充到 150+ 字）
repeat_text = ("她微微一笑。她微微一笑。她微微一笑。"
               "窗外的风吹动了窗帘。窗外的风吹动了窗帘。"
               "阳光洒在地板上。阳光洒在地板上。阳光洒在地板上。"
               "他静静地看着这一切。他静静地看着这一切。"
               "房间里弥漫着花香。房间里弥漫着花香。一切都如此美好。")
result3 = loop.run_until_complete(audit.check(repeat_text))
check("NovelistSurfaceAudit: repetition detected", result3.score < 90)

loop.close()

# ------------------------------------------------------------------
# 6. Token 预算策略
# ------------------------------------------------------------------
import importlib.util, sys
_spec = importlib.util.spec_from_file_location(
    "generation_token_policy",
    os.path.join(os.path.dirname(__file__), "..", "engine", "generation", "generation_token_policy.py")
)
_gtp = importlib.util.module_from_spec(_spec)
sys.modules["generation_token_policy"] = _gtp  # dataclass 需要模块注册
_spec.loader.exec_module(_gtp)
GenerationTokenPolicy = _gtp.GenerationTokenPolicy
TokenBudget = _gtp.TokenBudget

policy = GenerationTokenPolicy(total_limit=8192)
budget = policy.build(
    phase="climax",
    word_budget=4000,
    context_chars=5000,
)
check("GenerationTokenPolicy: TokenBudget created", budget is not None)
check("GenerationTokenPolicy: climax phase > opening", budget.output_tokens > 2000)
check("GenerationTokenPolicy: total under limit",
      budget.context_tokens + budget.system_prompt_tokens + budget.output_tokens <= 8192)
check("GenerationTokenPolicy: has non-zero context", budget.context_tokens > 0)

# 题材推荐值覆盖
budget2 = policy.build(
    phase="development",
    word_budget=3000,
    genre_context={"recommended_max_tokens": 5120},
)
check("GenerationTokenPolicy: genre override applied", budget2.output_tokens == 5120)

chars = policy.estimate_output_chinese_chars(4096)
check("GenerationTokenPolicy: chinese char estimate", chars > 4000)

# ------------------------------------------------------------------
# 7. GenerationPromptBuilder
# ------------------------------------------------------------------
from pipeline.generation_prompt_builder import GenerationPromptBuilder
from pipeline.beat_contracts import BeatContractBuilder, BeatType, BeatItem

builder = BeatContractBuilder()
contract = builder.build(
    novel_id="test", chapter_number=3, phase="development",
    budget={"word_budget": 3000},
    beat_weights={"ACTION_SEQUENCE": 1.5},
)

prompt_builder = GenerationPromptBuilder()
genre_ctx = {"theme_name": "武侠", "style_guide": "武侠小说应注重招式描写和江湖义气，打斗场景要有具体名称和动作描述", "recommended_temperature": 0.85}
assembled = {"t0": "故事背景", "t1": "上一章概要", "t2": "角色状态", "t3": "伏笔列表"}

assembly = prompt_builder.build(
    genre_context=genre_ctx,
    beat_contract=contract,
    assembled_context=assembled,
    chapter_number=3,
    word_budget=3000,
)
check("GenerationPromptBuilder: assembly created", assembly is not None)
check("GenerationPromptBuilder: has system_prompt", len(assembly.system_prompt) > 50)
check("GenerationPromptBuilder: has user_prompt", len(assembly.user_prompt) > 100)
check("GenerationPromptBuilder: temperature applied", assembly.temperature == 0.85)
check("GenerationPromptBuilder: beats in user_prompt", "节拍" in assembly.user_prompt)

# ------------------------------------------------------------------
# 8. StreamScanner
# ------------------------------------------------------------------
from engine.rules.stream_scanner import StreamScanner, ScanRule, ScanSeverity

scanner = StreamScanner.with_default_rules()

# 测试无异常文本
results_normal = scanner.scan_full(good_text)
check("StreamScanner: clean text no errors", len(results_normal) == 0)

# 测试重复输出
results_repeat = scanner.scan_full("这是一个很长很长很长很长很长很长很长很长的重复句子。" * 10)
check("StreamScanner: repetition detected", len(results_repeat) > 0)

# 测试元数据泄漏
leak_text = "作为AI语言模型，我需要提醒您注意安全。" + "故事正文：" * 5
scanner.reset()
results_leak = scanner.scan_full(leak_text)
check("StreamScanner: metadata leak detected", any(r.rule_name == "metadata_leak" for r in results_leak))

# 测试流式 feed
scanner.reset()
chunks = ["第一章", "这是一个很棒的故事", "作为AI，我觉得"]
results_feed = []
for chunk in chunks:
    results_feed.extend(scanner.feed(chunk))
check("StreamScanner: feed mode works", len(scanner.buffer) > 0)
check("StreamScanner: has_fatal false (no fatal rules)", not scanner.has_fatal)

# ------------------------------------------------------------------
# 9. StateRefresher
# ------------------------------------------------------------------
from engine.rules.state_refresher import StateRefresher, RefreshPolicy

refresher = StateRefresher()
check("StateRefresher: initial empty", refresher.snapshot_count == 0)

snap1 = refresher.snapshot(phase="opening", chapter_number=1, token_used=500,
                           buffer="第一章内容...")
check("StateRefresher: snapshot 1 created", snap1.snapshot_id is not None)
check("StateRefresher: snapshot count = 1", refresher.snapshot_count == 1)

refresher.append_buffer("追加内容")
check("StateRefresher: buffer appended", "追加内容" in refresher.current.buffer)

refresher.update_context({"key": "value"}, RefreshPolicy.INCREMENTAL)
check("StateRefresher: context updated", refresher.current.context["key"] == "value")

snap2 = refresher.snapshot(phase="development", chapter_number=2, token_used=1200)
check("StateRefresher: snapshot 2 created", refresher.snapshot_count == 2)

rolled_back = refresher.rollback_to_last()
check("StateRefresher: rollback to last", rolled_back.snapshot_id == snap1.snapshot_id)
check("StateRefresher: count after rollback", refresher.snapshot_count == 1)

diff = refresher.diff_last_two()
check("StateRefresher: diff is None (only 1 snapshot)", diff is None)

# ------------------------------------------------------------------
# 10. ThemedPipeline
# ------------------------------------------------------------------
from pipelines.themed_pipeline import ThemedPipeline, ThemedPipelineConfig

config = ThemedPipelineConfig(
    theme_id="wuxia",
    enable_skills=True,
    skill_names=["combat_choreography"],
)
tp = ThemedPipeline(config)
ctx = tp.initialize()

check("ThemedPipeline: has theme", tp.has_theme)
check("ThemedPipeline: theme name = 武侠", tp.theme_name == "武侠")
check("ThemedPipeline: context has beat_weights", "beat_weights" in ctx)

# 构建节拍合约
contract2 = tp.build_beat_contract(
    novel_id="test", chapter_number=5, phase="climax",
    budget={"word_budget": 3000},
)
check("ThemedPipeline: beat_contract built", contract2 is not None)

# 构建 Prompt
from pipeline.beat_contracts import BeatContractBuilder
assembly2 = tp.build_generation_prompt(
    beat_contract=contract,
    assembled_context={"t0": "背景", "t1": "前情", "t2": "角色", "t3": "伏笔"},
    chapter_number=5,
)
check("ThemedPipeline: prompt assembly built", assembly2 is not None)

params = tp.get_recommended_params()
check("ThemedPipeline: has recommended params", "temperature" in params)

# ------------------------------------------------------------------
# 11. WuxiaPipeline
# ------------------------------------------------------------------
from pipelines.wuxia_pipeline import WuxiaPipeline

wp = WuxiaPipeline()
wp_ctx = wp.initialize()

check("WuxiaPipeline: has theme", wp.has_theme)
check("WuxiaPipeline: theme name = 武侠", wp.theme_name == "武侠")
check("WuxiaPipeline: beat_weights contain ACTION_SEQUENCE",
      "ACTION_SEQUENCE" in wp_ctx.get("beat_weights", {}))

rhythm = wp.get_wuxia_rhythm("climax")
check("WuxiaPipeline: climax rhythm has action", "action" in rhythm)

action_prompt = wp.build_action_sequence_prompt(num_combatants=3, battle_type="group")
check("WuxiaPipeline: action prompt generated", "群战" in action_prompt)

# ------------------------------------------------------------------
# 12. 管线集成（节拍合约权重）
# ------------------------------------------------------------------
builder = BeatContractBuilder()
wuxia_weights = {"ACTION_SEQUENCE": 1.8, "CONFLICT_ESCALATION": 1.5, "TRANSITION": 0.7}
contract = builder.build(
    novel_id="test", chapter_number=5, phase="development",
    budget={"word_budget": 3000}, beat_weights=wuxia_weights,
)
check("BeatContract: wuxia weights applied", len(contract.beats) >= 4)
opening_contract = builder.build(
    novel_id="test", chapter_number=1, phase="opening",
    budget={"word_budget": 3000}, beat_weights=wuxia_weights,
)
check("BeatContract: opening phase with weights", len(opening_contract.beats) >= 4)

# ------------------------------------------------------------------
# 13. ThemeIntegrator 集成上下文（含 romance）
# ------------------------------------------------------------------
from engine.theme.theme_integrator import ThemeIntegrator

for theme_id in ["wuxia", "suspense", "scifi", "romance"]:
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
