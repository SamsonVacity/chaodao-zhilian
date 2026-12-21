"""Prepare a private copy of a ComfyUI API graph before render submission."""
from copy import deepcopy

from .output_key import RenderKey
from .project import project_dir


def prepare_video_workflow(graph: dict, project_id: str, episode: str, prefix: str):
    """Allocate one server-side task and bind standard video writers to its output.

    The graph must be a server-approved API template. This function scopes paths;
    it is not a validator for arbitrary client-supplied workflows.
    """
    key = RenderKey.allocate(project_id, episode)
    if not project_dir(project_id).is_dir():
        raise FileNotFoundError('Project unavailable')
    directory = key.directory(prefix)
    if not isinstance(graph, dict):
        raise ValueError('Expected a ComfyUI API graph')
    prepared = deepcopy(graph)
    writers = 0
    for node in prepared.values():
        if not isinstance(node, dict) or not isinstance(node.get('inputs'), dict):
            raise ValueError('Expected API-format nodes')
        inputs = node['inputs']
        kind = node.get('class_type')
        if kind not in ('SaveVideo', 'VHS_VideoCombine'):
            if 'filename_prefix' in inputs:
                raise ValueError('Unsupported output node')
            continue
        if kind == 'VHS_VideoCombine' and inputs.get('save_output') is not True:
            raise ValueError('Video writer must persist its output')
        writers += 1
        inputs['filename_prefix'] = f'{directory}/clip-{writers:02d}'
    if not writers:
        raise ValueError('No supported video writer')
    return key, prepared
