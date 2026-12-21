"""Project-local, immutable render receipts. No credentials or remote paths on disk."""
import json
import os
import tempfile
from pathlib import Path

from .output_key import RenderKey
from .project import project_dir
from .render_result import RenderResult, collect_results


def _receipt(key: RenderKey) -> Path:
    project = project_dir(key.project_id)
    if not project.is_dir():
        raise FileNotFoundError('Unknown project')
    folder = project / '.cdzl-renders' / key.episode
    if folder.resolve() != folder:
        raise FileNotFoundError('Invalid receipt folder')
    return folder / (key.task_id + '.json')


def record_outputs(key: RenderKey, prefix: str, graph: dict, outputs: dict) -> list:
    """Publish only complete, validated results; retries may not replace a previous task."""
    results = collect_results(key, prefix, graph, outputs)
    if not results:
        return []
    path = _receipt(key)
    path.parent.mkdir(parents=True, exist_ok=True)
    names = sorted(result.filename for result in results)
    receipt = {'version': 1, 'directory': key.directory(prefix), 'names': names}
    with tempfile.NamedTemporaryFile(mode='w', dir=path.parent, encoding='utf8', delete=False) as tmp:
        scratch = Path(tmp.name)
        try:
            json.dump(receipt, tmp, ensure_ascii=False)
            tmp.flush()
            os.fsync(tmp.fileno())
            tmp.close()
            try:
                os.link(scratch, path)
            except FileExistsError:
                if path.is_symlink() or json.loads(path.read_text(encoding='utf8')) != receipt:
                    raise ValueError('Conflicting render receipt') from None
        finally:
            tmp.close()
            scratch.unlink(missing_ok=True)
    return [RenderResult(key, name).public_record() for name in names]


def resolve_video(key: RenderKey, prefix: str, name: str) -> dict:
    """Resolve a recorded file within the current account; no legacy lookup."""
    path = _receipt(key)
    if path.is_symlink() or not path.is_file():
        raise FileNotFoundError('Unknown render')
    try:
        receipt = json.loads(path.read_text(encoding='utf8'))
        if (isinstance(receipt, dict) and receipt.get('version') == 1
                and receipt.get('directory') == key.directory(prefix)
                and isinstance(receipt.get('names'), list) and name in receipt['names']):
            return RenderResult(key, name).location(prefix)
    except ValueError:
        pass
    raise FileNotFoundError('Unknown render')
