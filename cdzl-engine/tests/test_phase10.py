"""Phase 10 Smoke Test"""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

passed = 0
failed = 0
def check(name, cond):
    global passed, failed
    if cond:
        print(f"[PASS] {name}")
        passed += 1
    else:
        print(f"[FAIL] {name}")
        failed += 1

print("=" * 60)
print("Phase 10 Verification Tests")

# Test 1: Providers import
from infrastructure.ai.providers import OpenAIProvider, AnthropicProvider, GeminiProvider, MockProvider
from infrastructure.ai.providers.model_resolution import ModelResolver, resolve_model_for_theme
check("Providers: OpenAIProvider import", OpenAIProvider is not None)
check("Providers: AnthropicProvider import", AnthropicProvider is not None)
check("Providers: GeminiProvider import", GeminiProvider is not None)
check("Providers: MockProvider import", MockProvider is not None)
check("Providers: ModelResolver import", ModelResolver is not None)

# Model resolution
model_name = ModelResolver.resolve("wuxia").model_name
check("ModelResolver: wuxia → claude-sonnet", "claude" in model_name.lower())
model_name2 = resolve_model_for_theme("suspense")
check("ModelResolver: suspense → gpt-4o", "gpt" in model_name2.lower())
check("ModelResolver: 3 models registered", len(ModelResolver.list_models()) >= 3)

# Test 2: Export system
from infrastructure.export import DOCXExporter, EPUBExporter, PDFExporter, ExportManager, ExportFormat, ExportResult
check("Export: DOCXExporter", DOCXExporter.format == ExportFormat.DOCX)
check("Export: EPUBExporter", EPUBExporter.format == ExportFormat.EPUB)
check("Export: PDFExporter", PDFExporter.format == ExportFormat.PDF)
check("Export: ExportManager", ExportManager is not None)

mgr = ExportManager(output_dir="./test_exports")
check("Export: supported formats", len(mgr.get_supported_formats()) >= 3)

# Test 3: Domain services
from domain.services.consistency_checker import ConsistencyChecker, ConsistencyReport, Severity
cc = ConsistencyChecker()
report = cc.run_full_check(
    type('NC', (), {'novel_id': 'test', 'characters': []})(),
    [{"number": 1, "content": "第一章测试内容"}, {"number": 2, "content": "第二章测试内容"}],
)
check("ConsistencyChecker: report created", report is not None)
check("ConsistencyChecker: score 100", report.score == 100.0)
check("ConsistencyChecker: 2 chapters", len(report.chapters_checked) == 2)

from domain.services.bible import BibleSyncService, BibleExtractService, BibleValidateService
bible_svc = BibleSyncService()
bible_svc.sync_character("char_1", {"name": "张三", "role": "protagonist"})
bible_svc.add_timeline_event({"chapter_number": 1, "event": "开篇"})
check("BibleSync: character synced", len(bible_svc.get_characters()) == 1)
check("BibleSync: timeline event added", len(bible_svc.get_timeline()) == 1)

bible = bible_svc.get_bible()
check("BibleSync: full bible has 6 keys", len(bible) == 6)

extract_svc = BibleExtractService()
import asyncio
loop = asyncio.new_event_loop()
extracted = extract_svc.extract_from_chapter("张三来到了大殿之中。李四发现了一个秘密。", 1)
check("BibleExtract: new_characters found", len(extracted["new_characters"]) > 0)
check("BibleExtract: new_locations found", len(extracted["new_locations"]) > 0)

validate_svc = BibleValidateService()
v_report = validate_svc.validate(bible)
check("BibleValidate: valid bible", v_report.is_valid)
check("BibleValidate: stats computed", "character_count" in v_report.stats)

# Test 4: Pipeline middleware
from pipeline.beat_coherence import BeatCoherence
bc = BeatCoherence()
valid, msg = bc.validate_transition("opening", "development")
check("BeatCoherence: valid transition", valid)
not_valid, msg2 = bc.validate_transition("climax", "opening")
check("BeatCoherence: invalid transition", not not_valid)

from pipeline.cot_bridge import CoTBridge, CoTStep, CoTPrompt
cot = CoTBridge()
cot_prompt = cot.build_chapter_cot(None, {"theme_name": "武侠"})
rendered = cot.render(cot_prompt)
check("CoTBridge: prompt rendered", len(rendered) > 100)
check("CoTBridge: has 5 steps", len(cot_prompt.steps) == 5)
check("CoTBridge: has final instruction", len(cot_prompt.final_instruction) > 0)

from pipeline.middleware import PipelineMiddlewareManager, MiddlewareHook, TimingMiddleware
mm = PipelineMiddlewareManager()
mm.register(TimingMiddleware())
hooks = mm.get_registered(MiddlewareHook.POST_LLM)
check("Middleware: timing registered", "timing" in hooks)

# Test 5: Mock provider generates
mp = MockProvider()
result = loop.run_until_complete(mp.generate([{"role": "user", "content": "写一段武侠小说主角叫张三"}]))
loop.close()
check("MockProvider: generates", "choices" in result)
check("MockProvider: has content", len(result["choices"][0]["message"]["content"]) > 50)

print(f"\n{'=' * 60}")
total = passed + failed
print(f"Results: {passed}/{total} passed, {failed} failed")
print(f"{'=' * 60}")
if failed > 0:
    sys.exit(1)
