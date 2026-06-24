"""Phase 12.1e — Infrastructure 集成测试（~30 tests）"""
import sys, os, pytest, tempfile, time, asyncio
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))


# ─── JSON Stream ───

class TestJSONStream:
    def test_token_buffer_basic(self):
        from infrastructure.json_stream import TokenBuffer, TokenType
        buf = TokenBuffer()
        assert buf.is_empty
        buf.feed('{"x": 1}')
        assert not buf.is_empty
        result = buf.try_extract_complete()
        assert result is not None

    def test_token_buffer_incomplete(self):
        from infrastructure.json_stream import TokenBuffer
        buf = TokenBuffer()
        buf.feed('{"x": ')
        assert buf.try_extract_complete() is None
        buf.feed('1}')
        assert buf.try_extract_complete() is not None

    def test_token_buffer_nested(self):
        from infrastructure.json_stream import TokenBuffer
        buf = TokenBuffer()
        buf.feed('{"outer": {"inner": {"k": "v"}}}')
        result = buf.try_extract_complete()
        assert result is not None
        assert "inner" in result

    def test_stream_parser_sse(self):
        from infrastructure.json_stream import JSONStreamParser
        parser = JSONStreamParser()
        events = parser.feed('data: {"hello": "world"}\n\n')
        assert len(events) > 0
        assert events[0].type == "object_complete"
        assert events[0].data == {"hello": "world"}

    def test_stream_parser_done(self):
        from infrastructure.json_stream import JSONStreamParser
        parser = JSONStreamParser()
        parser.feed('data: {"x": 1}\n')
        events = parser.feed("data: [DONE]")
        assert len(events) > 0

    def test_stream_parser_multiple(self):
        from infrastructure.json_stream import JSONStreamParser
        parser = JSONStreamParser()
        events = parser.feed('data: {"a": 1}\n\ndata: {"b": 2}\n\n')
        assert len(events) >= 2


# ─── File Storage ───

class TestFileStorage:
    @pytest.mark.asyncio
    async def test_write_and_read(self):
        from infrastructure.storage import FileStorage
        tmp = tempfile.mkdtemp()
        fs = FileStorage(base_dir=tmp)
        await fs.write("test/file.txt", b"Hello World")
        content = await fs.read("test/file.txt")
        assert content == b"Hello World"

    @pytest.mark.asyncio
    async def test_exists(self):
        from infrastructure.storage import FileStorage
        tmp = tempfile.mkdtemp()
        fs = FileStorage(base_dir=tmp)
        await fs.write("x.txt", b"data")
        assert await fs.exists("x.txt")
        assert not await fs.exists("y.txt")

    @pytest.mark.asyncio
    async def test_list_dir(self):
        from infrastructure.storage import FileStorage
        tmp = tempfile.mkdtemp()
        fs = FileStorage(base_dir=tmp)
        await fs.write("a.txt", b"a")
        await fs.write("b.txt", b"b")
        files = await fs.list_dir()
        assert len(files) >= 2

    @pytest.mark.asyncio
    async def test_delete(self):
        from infrastructure.storage import FileStorage
        tmp = tempfile.mkdtemp()
        fs = FileStorage(base_dir=tmp)
        await fs.write("del.txt", b"x")
        await fs.delete("del.txt")
        assert not await fs.exists("del.txt")


# ─── Cache Storage ───

class TestCacheStorage:
    def test_set_get(self):
        from infrastructure.storage import CacheStorage
        cache = CacheStorage()
        cache.set("k", "v")
        assert cache.get("k") == "v"

    def test_has(self):
        from infrastructure.storage import CacheStorage
        cache = CacheStorage()
        cache.set("k", 1)
        assert cache.has("k")
        assert "k" in cache

    def test_ttl_expire(self):
        from infrastructure.storage import CacheStorage
        cache = CacheStorage(default_ttl=60)
        cache.set("k", "v", ttl=0.01)
        time.sleep(0.02)
        assert cache.get("k") is None

    def test_delete(self):
        from infrastructure.storage import CacheStorage
        cache = CacheStorage()
        cache.set("k", "v")
        assert cache.delete("k")
        assert cache.get("k") is None
        assert not cache.delete("k")  # Already deleted

    def test_clear(self):
        from infrastructure.storage import CacheStorage
        cache = CacheStorage()
        cache.set("a", 1)
        cache.set("b", 2)
        cache.clear()
        assert len(cache) == 0

    def test_max_size_eviction(self):
        from infrastructure.storage import CacheStorage, CachePolicy
        cache = CacheStorage(max_size=3, policy=CachePolicy.LRU)
        for i in range(5):
            cache.set(f"k{i}", i)
        valid = len(cache)
        assert valid <= 3  # Should have evicted oldest

    def test_get_or_set(self):
        from infrastructure.storage import CacheStorage
        cache = CacheStorage()
        val = cache.get_or_set("k", lambda: "computed")
        assert val == "computed"
        assert cache.get("k") == "computed"


# ─── Resource Monitor ───

class TestResourceMonitor:
    def test_snapshot(self):
        from infrastructure.runtime import ResourceMonitor, ResourceSnapshot
        monitor = ResourceMonitor()
        snap = monitor.snapshot()
        assert snap is not None
        assert snap.timestamp > 0

    def test_history(self):
        from infrastructure.runtime import ResourceMonitor
        monitor = ResourceMonitor()
        monitor.snapshot()
        monitor.snapshot()
        history = monitor.get_history()
        assert len(history) == 2


# ─── Health Checker ───

class TestHealthChecker:
    @pytest.mark.asyncio
    async def test_basic_checks(self):
        from infrastructure.runtime import HealthChecker
        hc = HealthChecker()
        hc.basic_checks()
        assert len(hc._checks) >= 2

    @pytest.mark.asyncio
    async def test_run_all(self):
        from infrastructure.runtime import HealthChecker
        hc = HealthChecker()
        hc.basic_checks()
        report = await hc.run_all()
        assert report is not None
        assert len(report.checks) >= 2


# ─── Write Dispatch ───

class TestWriteDispatch:
    @pytest.mark.asyncio
    async def test_debounce(self):
        from infrastructure.write_dispatch import WriteDispatch
        results = {}

        async def writer(key, data):
            results[key] = data

        dispatch = WriteDispatch(write_fn=writer, debounce_ms=50)
        await dispatch.start()
        await dispatch.submit("n1", {"ch": 1})
        await dispatch.submit("n1", {"ch": 2})  # Should overwrite
        await dispatch.flush()
        await dispatch.stop()
        assert results.get("n1") == {"ch": 2}  # Last wins

    @pytest.mark.asyncio
    async def test_stats(self):
        from infrastructure.write_dispatch import WriteDispatch
        results = {}
        async def w(k, d): results[k] = d
        dispatch = WriteDispatch(write_fn=w, debounce_ms=10)
        await dispatch.start()
        await dispatch.submit("a", 1)
        await dispatch.submit("b", 2)
        await dispatch.flush()
        snap = dispatch.stat_snapshot()
        assert snap["submitted"] >= 2
        await dispatch.stop()
