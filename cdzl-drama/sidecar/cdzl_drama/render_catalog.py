"""List recorded videos in a single owned project episode, without contacting ComfyUI."""
import json


from .output_key import RenderKey
from .render_manifest import _receipt, resolve_video
from .render_result import RenderResult


def list_videos(project_id: str, episode: str, prefix: str) -> dict:
    # Reuse the receipt path and validation rules; this probe creates no files.
    probe = RenderKey.allocate(project_id, episode)
    probe.directory(prefix)
    folder = _receipt(probe).parent
    if not folder.is_dir():
        return {'items': [], 'unavailable': 0}
    items = []
    unavailable = 0
    for path in sorted(folder.glob('*.json')):
        try:
            key = RenderKey(project_id, episode, path.stem)
            if path.is_symlink() or path != _receipt(key) or not path.is_file():
                raise ValueError('Invalid receipt')
            data = json.loads(path.read_text(encoding='utf8'))
            names = data.get('names') if isinstance(data, dict) else None
            if not isinstance(names, list) or not names or not all(isinstance(n, str) for n in names):
                raise ValueError('Invalid receipt names')
            batch = []
            for name in sorted(set(names)):
                resolve_video(key, prefix, name)
                batch.append(RenderResult(key, name).public_record())
            items.extend(batch)
        except (ValueError, OSError):
            # Never present a partial receipt as a completed job or expose internal paths.
            unavailable += 1
    return {'items': items, 'unavailable': unavailable}
