"""Durable, owner-scoped acknowledgement for a submitted ComfyUI job."""
import json
import os
import re
import tempfile
from hashlib import sha256

from .output_key import RenderKey
from .project import project_dir


def _path(key: RenderKey):
    project = project_dir(key.project_id)
    folder = project / '.cdzl-jobs' / key.episode
    if not project.is_dir() or folder.resolve() != folder:
        raise FileNotFoundError('Unavailable render workspace')
    return folder / (key.task_id + '.json')


def _writer_map(graph, directory):
    writers = {}
    for node_id, node in graph.items():
        kind = node.get('class_type')
        if kind not in ('SaveVideo', 'VHS_VideoCombine'):
            continue
        value = node['inputs']['filename_prefix']
        if not re.fullmatch(re.escape(directory) + r'/clip-[0-9]{2,}', value):
            raise ValueError('Output outside acknowledged job')
        writers[str(node_id)] = {'class_type': kind, 'inputs': {'filename_prefix': value}}
    if not writers:
        raise ValueError('No acknowledged writer')
    return writers


def mark_failed(key: RenderKey, prefix: str, base: str, prompt_id: str):
    """Mark only the exact acknowledged job that returned a terminal failure."""
    recorded, _ = read_checkpoint(key, prefix, base)
    if recorded != prompt_id:
        raise ValueError('Mismatched render acknowledgement')
    marker = _path(key).with_suffix('.failed')
    try:
        with marker.open('xb'):
            pass
    except FileExistsError:
        if marker.is_symlink() or not marker.is_file():
            raise ValueError('Invalid render failure marker') from None


def reserve_submission(key: RenderKey, prefix: str, base: str, graph: dict):
    """Write an exclusive intent before contacting the renderer. Never retry on uncertainty."""
    path = _path(key)
    record = {'version': 1, 'endpoint': sha256(base.encode()).hexdigest(),
              'writers': _writer_map(graph, key.directory(prefix))}
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists() or path.is_symlink():
        raise FileExistsError('Render already acknowledged')
    with path.with_suffix('.intent').open('x', encoding='utf8') as stream:
        json.dump(record, stream)
        stream.flush()
        os.fsync(stream.fileno())


def submission_state(key: RenderKey, prefix: str, base: str) -> str:
    """A checkpoint takes precedence; an intent alone is not proof of acceptance."""
    path = _path(key)
    if path.exists() or path.is_symlink():
        read_checkpoint(key, prefix, base)
        failed = path.with_suffix('.failed')
        if failed.is_symlink() or (failed.exists() and not failed.is_file()):
            raise ValueError('Invalid render failure marker')
        if failed.is_file():
            return 'failed'
        return 'acknowledged'
    intent = path.with_suffix('.intent')
    if intent.is_symlink() or not intent.is_file():
        raise FileNotFoundError('Unknown render job')
    data = json.loads(intent.read_text(encoding='utf8'))
    if (not isinstance(data, dict) or data.get('version') != 1
            or data.get('endpoint') != sha256(base.encode()).hexdigest()
            or not isinstance(data.get('writers'), dict)):
        raise ValueError('Invalid render intent')
    _writer_map(data['writers'], key.directory(prefix))
    return 'unconfirmed'


def checkpoint(key: RenderKey, prefix: str, base: str, graph: dict, prompt_id: str):
    path = _path(key)
    record = {'version': 1, 'endpoint': sha256(base.encode()).hexdigest(), 'prompt_id': prompt_id,
              'writers': _writer_map(graph, key.directory(prefix))}
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode='w', dir=path.parent, encoding='utf8', delete=False) as tmp:
        scratch = path.parent / os.path.basename(tmp.name)
        try:
            json.dump(record, tmp)
            tmp.flush()
            os.fsync(tmp.fileno())
            tmp.close()
            os.link(scratch, path)
        finally:
            tmp.close()
            scratch.unlink(missing_ok=True)


def read_checkpoint(key: RenderKey, prefix: str, base: str):
    path = _path(key)
    if path.is_symlink() or not path.is_file():
        raise FileNotFoundError('Unknown render job')
    record = json.loads(path.read_text(encoding='utf8'))
    if (not isinstance(record, dict) or record.get('version') != 1
            or record.get('endpoint') != sha256(base.encode()).hexdigest()
            or not isinstance(record.get('prompt_id'), str)
            or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', record['prompt_id'])
            or not isinstance(record.get('writers'), dict)):
        raise ValueError('Invalid render checkpoint')
    return record['prompt_id'], _writer_map(record['writers'], key.directory(prefix))
