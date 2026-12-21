"""Local template checks shared by the episode submission and availability views."""
import json
from pathlib import Path

from .output_key import RenderKey
from .project import Project
from .render_workflow import prepare_video_workflow
from .workspace_scope import current_workspace


def approved_graph(project_id: str, episode: str, template_root: Path, prefix: str) -> dict:
    workspace = current_workspace()
    project = Project.load(project_id)
    if episode not in project.episodes():
        raise FileNotFoundError('Unknown project episode')
    root = template_root.resolve(strict=True)
    accounts = workspace.root.parent
    if not root.is_dir() or root == accounts or root in accounts.parents or accounts in root.parents:
        raise ValueError('Expected independent template storage')
    probe = RenderKey.allocate(project_id, episode)
    relative = Path(probe.directory(prefix)).relative_to(prefix).parent
    template = root / relative / 'workflow.json'
    if template.resolve() != template or not template.is_file():
        raise FileNotFoundError('No approved workflow for this episode')
    graph = json.loads(template.read_text(encoding='utf-8-sig'))
    if not isinstance(graph, dict) or any(not isinstance(node, dict) or
            not isinstance(node.get('class_type'), str) or not node['class_type'].strip()
            for node in graph.values()):
        raise ValueError('Expected ComfyUI API nodes')
    return graph


def template_status(project_id: str, episode: str, template_root: str, prefix: str, base: str) -> str:
    """Report local compatibility only. Never query the renderer or reserve a job."""
    if not template_root or not Path(template_root).is_absolute() or not base:
        return 'disabled'
    try:
        graph = approved_graph(project_id, episode, Path(template_root), prefix)
        prepare_video_workflow(graph, project_id, episode, prefix)
    except FileNotFoundError:
        return 'missing'
    except ValueError:
        return 'incompatible'
    except OSError:
        return 'unavailable'
    return 'compatible'
