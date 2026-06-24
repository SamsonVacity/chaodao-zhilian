"""Phase 11 Smoke Test — 基础设施补齐 + 流式解析 + Prop 系统 + SQLite"""
import sys, os, json, tempfile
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
print("Phase 11 Verification Tests")

# ──── 11.1 JSON Stream Parser ────
from infrastructure.json_stream import JSONStreamParser, TokenBuffer, TokenType

buf = TokenBuffer()
buf.feed('{"name": "test", "value":')
check("TokenBuffer: feed", not buf.is_empty)
check("TokenBuffer: incomplete JSON returns None", buf.try_extract_complete() is None)
buf.feed(' 42}')
result = buf.try_extract_complete()
check("TokenBuffer: complete JSON extracted", result is not None)
check("TokenBuffer: valid JSON", '"name": "test"' in result)

parser = JSONStreamParser()
events = parser.feed('data: {"hello": "world"}\n\n')
check("StreamParser: SSE prefix stripped", len(events) > 0)
check("StreamParser: object_complete", events[0].type == "object_complete")
check("StreamParser: data parsed", events[0].data == {"hello": "world"})

# SSE [DONE] handling
parser2 = JSONStreamParser()
parser2.feed('data: {"x": 1}\n')
done_events = parser2.feed("data: [DONE]")
check("StreamParser: [DONE] flushes remaining", len(done_events) > 0)

# ──── 11.2 Runtime ────
from infrastructure.runtime import ResourceMonitor, ResourceSnapshot, HealthChecker, HealthStatus

monitor = ResourceMonitor()
snap = monitor.snapshot()
check("ResourceMonitor: snapshot created", snap is not None)
check("ResourceMonitor: timestamp set", snap.timestamp > 0)
check("ResourceMonitor: history tracked", len(monitor.get_history()) >= 1)

hc = HealthChecker()
hc.basic_checks()
check("HealthChecker: basic checks registered", len(hc._checks) >= 2)

import asyncio
loop = asyncio.new_event_loop()

async def run_health():
    report = await hc.run_all()
    return report
report = loop.run_until_complete(run_health())
check("HealthChecker: report generated", report is not None)
check("HealthChecker: has checks", len(report.checks) >= 2)

# ──── 11.3 Storage ────
from infrastructure.storage import FileStorage, CacheStorage, CachePolicy

fs = FileStorage(base_dir=tempfile.mkdtemp())
loop.run_until_complete(fs.write("test/hello.txt", b"Hello World"))
content = loop.run_until_complete(fs.read("test/hello.txt"))
check("FileStorage: write+read", content == b"Hello World")
check("FileStorage: exists", loop.run_until_complete(fs.exists("test/hello.txt")))
files = loop.run_until_complete(fs.list_dir())
check("FileStorage: list_dir", len(files) >= 1)
loop.run_until_complete(fs.delete("test/hello.txt"))
check("FileStorage: delete", not loop.run_until_complete(fs.exists("test/hello.txt")))

cache = CacheStorage(max_size=100, default_ttl=60.0)
cache.set("key1", "value1")
check("CacheStorage: get", cache.get("key1") == "value1")
check("CacheStorage: has", "key1" in cache)
cache.set("key2", "value2", ttl=0.01)
import time; time.sleep(0.02)
check("CacheStorage: TTL expired", cache.get("key2") is None)
cache.set("a", 1); cache.set("b", 2)
check("CacheStorage: len", len(cache) == 3)  # key1 + a + b (only key2 expired)
check("CacheStorage: stats", cache.stats()["size"] == 3)

# ──── 11.4 Write Dispatch ────
from infrastructure.write_dispatch import WriteDispatch
written = {}

async def mock_write(key, data):
    written[key] = data

dispatch = WriteDispatch(write_fn=mock_write, debounce_ms=50, flush_interval_ms=200)
loop.run_until_complete(dispatch.start())
loop.run_until_complete(dispatch.submit("novel_1", {"ch": 1}))
loop.run_until_complete(dispatch.submit("novel_1", {"ch": 2}))
loop.run_until_complete(dispatch.flush())
check("WriteDispatch: debounced (last wins)", written.get("novel_1") == {"ch": 2})
loop.run_until_complete(dispatch.stop())
check("WriteDispatch: stats recorded", dispatch.stat_snapshot()["submitted"] >= 2)

# ──── 11.5 Prop System ────
from services.prop_event_service import PropEventService, PropEvent
from services.prop_port_service import PropPortService, PropImportResult

pes = PropEventService()
evt = loop.run_until_complete(pes.record_event({
    "prop_id": "p1", "novel_id": "n1", "chapter_number": 1,
    "event_type": "acquired", "description": "主角获得神剑",
}))
check("PropEventService: record", evt is not None)
check("PropEventService: type is acquired", evt.event_type == "acquired")
timeline = loop.run_until_complete(pes.get_timeline("n1"))
check("PropEventService: timeline", len(timeline) == 1)
events_by_type = loop.run_until_complete(pes.get_events_by_type("n1", "acquired"))
check("PropEventService: filter by type", len(events_by_type) == 1)

pps = PropPortService()
templates = pps.list_templates()
check("PropPortService: default templates", len(templates) >= 5)
tpl = pps.get_template("magic_weapon")
check("PropPortService: get template", tpl is not None)
check("PropPortService: template category", tpl.category == "weapon")

result = loop.run_until_complete(pps.import_from_template("n1", "magic_weapon"))
check("PropPortService: import from template", result.success)

loop.close()

# ──── 11.6 SQLite Persistence ────
from infrastructure.persistence.sqlite import (
    SQLiteConnection, SQLiteConfig, SQLiteMigration,
    SQLiteNovelRepo, SQLiteChapterRepo, SQLiteBibleRepo,
    SQLitePlanningRepo, SQLiteMetadataRepo,
)

db_path = tempfile.mktemp(suffix=".db")
config = SQLiteConfig(db_path=db_path)
conn = SQLiteConnection(config)

# Migration
migration = SQLiteMigration.create_default(conn)
ver = migration.migrate()
check("SQLiteMigration: migrate to v4", ver >= 4)
check("SQLiteMigration: version table exists", migration.current_version() >= 4)

# Novel
novel_repo = SQLiteNovelRepo(conn)
novel = novel_repo.create({"title": "测试小说", "genre": "武侠"})
check("SQLiteNovelRepo: create", novel is not None)
check("SQLiteNovelRepo: has id", "id" in novel)
novel2 = novel_repo.get_by_id(novel["id"])
check("SQLiteNovelRepo: get_by_id", novel2["title"] == "测试小说")
updated = novel_repo.update(novel["id"], {"stage": "planning"})
check("SQLiteNovelRepo: update", updated["stage"] == "planning")
check("SQLiteNovelRepo: count", novel_repo.count() == 1)

# Chapter
ch_repo = SQLiteChapterRepo(conn)
ch = ch_repo.create({"novel_id": novel["id"], "number": 1, "content": "第一章内容"})
check("SQLiteChapterRepo: create", ch is not None)
ch2 = ch_repo.get_by_number(novel["id"], 1)
check("SQLiteChapterRepo: get_by_number", ch2 is not None)
ch_list = ch_repo.list_by_novel(novel["id"])
check("SQLiteChapterRepo: list_by_novel", len(ch_list) == 1)

# Bible
bible_repo = SQLiteBibleRepo(conn)
char = bible_repo.create_character({
    "novel_id": novel["id"], "name": "张三", "role": "protagonist",
})
check("SQLiteBibleRepo: create_character", char is not None)
chars = bible_repo.list_characters(novel["id"])
check("SQLiteBibleRepo: list_characters", len(chars) == 1)

loc = bible_repo.create_location({"novel_id": novel["id"], "name": "大殿"})
check("SQLiteBibleRepo: create_location", loc is not None)

ws = bible_repo.set_world_setting(novel["id"], "magic", "power_level", "high")
check("SQLiteBibleRepo: set_world_setting", ws is not None)

summary = bible_repo.get_bible_summary(novel["id"])
check("SQLiteBibleRepo: summary", summary["characters"] == 1)

# Planning
plan_repo = SQLitePlanningRepo(conn)
node = plan_repo.create_node({
    "novel_id": novel["id"], "title": "开篇", "type": "scene",
})
check("SQLitePlanningRepo: create_node", node is not None)

sl = plan_repo.create_storyline({"novel_id": novel["id"], "name": "主线"})
check("SQLitePlanningRepo: create_storyline", sl is not None)

fs = plan_repo.create_foreshadow({
    "novel_id": novel["id"], "description": "伏笔测试",
})
check("SQLitePlanningRepo: create_foreshadow", fs is not None)
unresolved = plan_repo.get_unresolved_foreshadows(novel["id"])
check("SQLitePlanningRepo: unresolved foreshadows", len(unresolved) == 1)

# Metadata
meta_repo = SQLiteMetadataRepo(conn)
meta_repo.set_state("test_key", "test_value")
check("SQLiteMetadataRepo: set/get state", meta_repo.get_state("test_key") == "test_value")

meta_repo.log_generation({
    "novel_id": novel["id"], "chapter_number": 1, "provider": "openai",
    "model": "gpt-4", "prompt_tokens": 100, "completion_tokens": 500,
    "duration_ms": 2000,
})
logs = meta_repo.list_generation_logs(novel["id"])
check("SQLiteMetadataRepo: log_generation", len(logs) >= 1)
stats = meta_repo.get_generation_stats(novel["id"])
check("SQLiteMetadataRepo: stats", stats["total_calls"] >= 1)

# Cleanup
conn.close_all()
os.unlink(db_path)

print(f"\n{'=' * 60}")
total = passed + failed
print(f"Results: {passed}/{total} passed, {failed} failed")
print(f"{'=' * 60}")
if failed > 0:
    sys.exit(1)
