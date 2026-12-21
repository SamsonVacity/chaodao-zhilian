"""Non-destructive copy rehearsal in a fresh, caller-supplied scratch directory."""
import os
import shutil
from pathlib import Path

from .render_import_plan import ReviewedVideo, file_digest, plan_copies
from .workspace_scope import current_workspace


def rehearse(output_root: Path, prefix: str, rows: list[ReviewedVideo], scratch: Path) -> list[dict]:
    """Copy into a disposable mirror only. Caller owns scratch and its cleanup.

    Rollback quarantines the staged tree without deleting any original or copy.
    A failed run leaves the mirror for inspection and cannot be retried over it.
    """
    root = output_root.resolve(strict=True)
    workspace = current_workspace()
    scratch = scratch.resolve(strict=True)
    for protected in (root, workspace.root.parent):
        if scratch == protected or protected in scratch.parents or scratch in protected.parents:
            raise ValueError('Scratch and source or account storage overlap')
    if not scratch.is_dir() or any(scratch.iterdir()):
        raise ValueError('Expected an empty rehearsal directory')
    plans = plan_copies(root, prefix, rows)
    if not plans:
        return []
    stage = scratch / 'staged'
    stage.mkdir(mode=0o700)
    results = []
    try:
        for plan in plans:
            target = stage / plan.destination.relative_to(root)
            if target.resolve() != target or not target.is_relative_to(stage):
                raise ValueError('Unexpected scratch path')
            target.parent.mkdir(parents=True, exist_ok=False)
            if plan.source.resolve(strict=True) != plan.source:
                raise ValueError('Source changed after planning')
            with plan.source.open('rb') as src, target.open('xb') as dst:
                shutil.copyfileobj(src, dst, length=1024 * 1024)
                dst.flush()
                os.fsync(dst.fileno())
            if (target.stat().st_size != plan.size or file_digest(target) != plan.digest
                    or file_digest(plan.source) != plan.digest):
                raise ValueError('Copy verification failed')
            results.append({**plan.result.public_record(), 'bytes': plan.size, 'sha256': plan.digest})
    finally:
        stage.rename(scratch / 'rolled-back')
    return results
