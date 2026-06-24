"""Phase 12 Smoke Test — 测试套件 + 运维脚本 + 文档验证"""
import sys, os, subprocess, pytest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


# ─── 12.1 测试文件存在性验证 ───

def test_test_files_exist():
    """验证所有测试文件已创建"""
    test_dir = os.path.join(PROJECT_ROOT, "tests")
    expected = [
        "test_domain.py",
        "test_guardrails.py",
        "test_services_core.py",
        "test_infrastructure_extended.py",
        "test_api_smoke.py",
        "test_phase9.py",
        "test_phase10.py",
        "test_phase11.py",
    ]
    for f in expected:
        path = os.path.join(test_dir, f)
        assert os.path.exists(path), f"Missing: {f}"


def test_domain_tests_run():
    """运行 Domain 测试"""
    result = subprocess.run(
        ["python3", "-m", "pytest", "tests/test_domain.py", "-v", "--tb=short"],
        cwd=PROJECT_ROOT, capture_output=True, text=True, timeout=120,
    )
    assert result.returncode == 0, f"Domain tests failed:\n{result.stderr[:500]}"


def test_guardrails_tests_run():
    """运行 Guardrails 测试"""
    result = subprocess.run(
        ["python3", "-m", "pytest", "tests/test_guardrails.py", "-v", "--tb=short"],
        cwd=PROJECT_ROOT, capture_output=True, text=True, timeout=120,
    )
    assert result.returncode == 0, f"Guardrail tests failed:\n{result.stderr[:500]}"


def test_services_tests_run():
    """运行 Services 测试"""
    result = subprocess.run(
        ["python3", "-m", "pytest", "tests/test_services_core.py", "-v", "--tb=short"],
        cwd=PROJECT_ROOT, capture_output=True, text=True, timeout=120,
    )
    assert result.returncode == 0, f"Service tests failed:\n{result.stderr[:500]}"


def test_infrastructure_tests_run():
    """运行 Infrastructure 测试"""
    result = subprocess.run(
        ["python3", "-m", "pytest", "tests/test_infrastructure_extended.py", "-v", "--tb=short"],
        cwd=PROJECT_ROOT, capture_output=True, text=True, timeout=120,
    )
    assert result.returncode == 0, f"Infra tests failed:\n{result.stderr[:500]}"


# ─── 12.2 运维脚本存在性验证 ───

def test_scripts_exist():
    """验证所有运维脚本已创建"""
    scripts_dir = os.path.join(PROJECT_ROOT, "scripts")
    expected = [
        "setup.sh",
        "migrate_db.sh",
        "seed_data.sh",
        "backup.sh",
        "health_check.sh",
        "benchmark.sh",
    ]
    for f in expected:
        path = os.path.join(scripts_dir, f)
        assert os.path.exists(path), f"Missing script: {f}"


def test_scripts_executable():
    """验证脚本有执行权限（Linux）"""
    import stat
    scripts_dir = os.path.join(PROJECT_ROOT, "scripts")
    for f in os.listdir(scripts_dir):
        if f.endswith(".sh"):
            path = os.path.join(scripts_dir, f)
            st = os.stat(path)
            assert st.st_mode & stat.S_IXUSR, f"Script not executable: {f}"


# ─── 12.3 文档存在性验证 ───

def test_docs_exist():
    """验证所有文档已创建"""
    docs_dir = os.path.join(PROJECT_ROOT, "docs")
    expected = ["API.md", "ARCHITECTURE.md", "DEPLOYMENT.md"]
    for f in expected:
        path = os.path.join(docs_dir, f)
        assert os.path.exists(path), f"Missing doc: {f}"


def test_docs_have_content():
    """验证文档不为空"""
    docs_dir = os.path.join(PROJECT_ROOT, "docs")
    for f in os.listdir(docs_dir):
        if f.endswith(".md"):
            path = os.path.join(docs_dir, f)
            with open(path, "r", encoding="utf-8") as fp:
                content = fp.read()
            assert len(content) > 100, f"Doc too short: {f} ({len(content)} chars)"

    # Check scripts have content
    scripts_dir = os.path.join(PROJECT_ROOT, "scripts")
    for f in os.listdir(scripts_dir):
        if f.endswith(".sh"):
            path = os.path.join(scripts_dir, f)
            with open(path, "r", encoding="utf-8") as fp:
                content = fp.read()
            assert "#!/bin/bash" in content, f"Missing shebang: {f}"
            assert len(content) > 50, f"Script too short: {f}"


# ─── 12.4 综合测试计数 ───

def test_test_count():
    """验证测试数量充足"""
    test_dir = os.path.join(PROJECT_ROOT, "tests")
    total_tests = 0
    for f in os.listdir(test_dir):
        if f.startswith("test_") and f.endswith(".py"):
            path = os.path.join(test_dir, f)
            with open(path, "r", encoding="utf-8") as fp:
                content = fp.read()
            # Count test functions
            test_count = content.count("    def test_") + content.count("    async def test_")
            total_tests += test_count
    print(f"\n  Total test functions found: {total_tests}")
    assert total_tests >= 80, f"Only {total_tests} test functions, expected ≥ 80"


if __name__ == "__main__":
    # Direct run mode
    print("=" * 60)
    print("Phase 12 Verification")
    print("=" * 60)

    passed = 0
    failed = 0

    checks = [
        test_test_files_exist,
        test_scripts_exist,
        test_scripts_executable,
        test_docs_exist,
        test_docs_have_content,
        test_test_count,
    ]

    for check_fn in checks:
        try:
            check_fn()
            print(f"[PASS] {check_fn.__name__}")
            passed += 1
        except Exception as e:
            print(f"[FAIL] {check_fn.__name__}: {e}")
            failed += 1

    print(f"\nResults: {passed}/{passed+failed} passed, {failed} failed")
    if failed > 0:
        sys.exit(1)
