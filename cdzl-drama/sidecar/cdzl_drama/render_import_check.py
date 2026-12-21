"""Post-rehearsal check for an explicitly reviewed batch, without publishing receipts."""
from pathlib import Path

from .render_import_plan import ReviewedVideo, file_digest, plan_copies


def check_rehearsal(output_root: Path, prefix: str, rows: list[ReviewedVideo], scratch: Path) -> dict:
    """Recheck original and quarantined copies after a restart; never infer an owner."""
    root = output_root.resolve(strict=True)
    plans = plan_copies(root, prefix, rows)
    mirror = scratch.resolve(strict=True) / 'rolled-back'
    if not plans or not mirror.is_dir() or mirror.resolve() != mirror:
        raise ValueError('No completed rehearsal for this batch')
    expected = {mirror / plan.destination.relative_to(root): plan for plan in plans}
    actual = set()
    for path in mirror.rglob('*'):
        if path.is_symlink() or path.resolve() != path:
            raise ValueError('Linked rehearsal entry')
        if not path.is_dir():
            actual.add(path)
    if actual != set(expected):
        raise ValueError('Rehearsal inventory differs from reviewed batch')
    total = 0
    for path, plan in expected.items():
        if (not path.is_file() or path.samefile(plan.source) or path.stat().st_size != plan.size
                or file_digest(path) != plan.digest):
            raise ValueError('Rehearsal copy does not match reviewed source')
        total += plan.size
    return {'files': len(plans), 'bytes': total, 'published': False}
