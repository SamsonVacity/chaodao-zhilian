"""Map ComfyUI history output to project-bound playable results, without fetching files."""
import re
from dataclasses import dataclass
from pathlib import PurePosixPath

from .output_key import RenderKey
from .project import project_dir


@dataclass(frozen=True)
class RenderResult:
    key: RenderKey
    filename: str

    def location(self, prefix: str) -> dict:
        directory = self.key.directory(prefix)
        if not project_dir(self.key.project_id).is_dir():
            raise FileNotFoundError('Project unavailable')
        if not isinstance(self.filename, str) or not re.fullmatch(
                r'clip-[0-9]{2,}[-_a-zA-Z0-9]*\.(?:mp4|webm|mov)', self.filename, re.I):
            raise ValueError('Invalid render filename')
        return {'filename': self.filename, 'subfolder': directory, 'type': 'output'}

    def public_record(self) -> dict:
        # The internal account directory and upstream response stay server-side.
        return {'projectId': self.key.project_id, 'episode': self.key.episode,
                'taskId': self.key.task_id, 'name': self.filename}


def collect_results(key: RenderKey, prefix: str, graph: dict, outputs: dict) -> list:
    """Only accept the prepared graph's writers and their exact output directories."""
    directory = key.directory(prefix)
    if not isinstance(outputs, dict):
        raise ValueError('Invalid render outputs')
    results = {}
    for node_id, node in graph.items():
        if node.get('class_type') not in ('SaveVideo', 'VHS_VideoCombine'):
            continue
        path = PurePosixPath(node['inputs']['filename_prefix'])
        if str(path.parent) != directory or not re.fullmatch(r'clip-[0-9]{2,}', path.name):
            raise ValueError('Writer does not match render task')
        output = outputs.get(node_id, {})
        if not isinstance(output, dict):
            raise ValueError('Invalid writer output')
        for field in ('videos', 'gifs', 'images'):
            entries = output.get(field, [])
            if not isinstance(entries, list):
                raise ValueError('Invalid output list')
            for entry in entries:
                if not isinstance(entry, dict):
                    raise ValueError('Invalid output entry')
                name = entry.get('filename')
                if not isinstance(name, str) or not name.lower().endswith(('.mp4', '.webm', '.mov')):
                    continue
                result = RenderResult(key, name)
                expected = result.location(prefix)
                if (not re.match(re.escape(path.name) + r'(?=[_.-])', name)
                        or any(entry.get(k) != v for k, v in expected.items())):
                    raise ValueError('Video does not match render task')
                results[name] = result
    return list(results.values())
