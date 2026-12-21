"""Read-only planner for explicitly reviewed legacy videos. No directory discovery."""
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

from .output_key import RenderKey
from .project import project_dir
from .render_result import RenderResult
from .workspace_scope import current_workspace


@dataclass(frozen=True)
class ReviewedVideo:
    owner: str
    key: RenderKey
    source_name: str
    expected_sha256: str


@dataclass(frozen=True)
class CopyPlan:
    source: Path
    destination: Path
    digest: str
    size: int
    result: RenderResult


def file_digest(path: Path) -> str:
    digest = sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def plan_copies(output_root: Path, prefix: str, rows: list[ReviewedVideo]) -> list[CopyPlan]:
    """Check a whole single-owner batch without creating or modifying any files."""
    workspace = current_workspace()
    root = output_root.resolve(strict=True)
    if not root.is_dir():
        raise ValueError('Expected an output directory')
    plans = []
    sources = set()
    tasks = set()
    for row in rows:
        if row.owner != workspace.owner:
            raise ValueError('Explicit owner does not match current workspace')
        key = row.key
        target = key.directory(prefix)
        if not project_dir(key.project_id).is_dir():
            raise FileNotFoundError('Unknown target project')
        name = row.source_name
        if not name or any(c in name for c in '/\\:\x00') or name != name.strip():
            raise ValueError('Expected one reviewed filename')
        suffix = Path(name).suffix.lower()
        if suffix not in ('.mp4', '.webm', '.mov'):
            raise ValueError('Unsupported video type')
        src = root / prefix / key.episode / name
        dst = root / target / ('clip-01_00001_' + suffix)
        if src.resolve(strict=True) != src or not src.is_file() or not src.stat().st_size:
            raise ValueError('Source must be a nonempty regular file')
        if dst.resolve() != dst or dst.parent.exists() or dst.is_symlink():
            raise ValueError('Target directory not fresh')
        if src in sources or dst.parent in tasks:
            raise ValueError('Duplicate source or target task')
        sources.add(src)
        tasks.add(dst.parent)
        if file_digest(src) != row.expected_sha256:
            raise ValueError('Source differs from reviewed digest')
        plans.append(CopyPlan(src, dst, row.expected_sha256, src.stat().st_size, RenderResult(key, dst.name)))
    return plans
