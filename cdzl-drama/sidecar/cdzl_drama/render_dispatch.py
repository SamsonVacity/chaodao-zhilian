"""Submit one explicitly approved, episode-specific server template. No graph from clients."""
import json
from pathlib import Path
from urllib.error import URLError

from .project import Project
from .render_adapter import RenderSubmission
from .workspace_scope import current_workspace


def dispatch_episode(project_id: str, episode: str, template_root: Path, prefix: str, base: str):
    """Use a dedicated operator-managed directory outside user-writable storage."""
    workspace = current_workspace()
    project = Project.load(project_id)
    if episode not in project.episodes():
        raise FileNotFoundError('Unknown project episode')
    root = template_root.resolve(strict=True)
    if not root.is_dir() or root == workspace.root.parent or workspace.root.parent in root.parents:
        raise ValueError('Expected independent template storage')
    # Use the same account and project identifiers as the output contract.
    from .output_key import RenderKey
    probe = RenderKey.allocate(project_id, episode)
    relative = Path(probe.directory(prefix)).relative_to(prefix).parent
    template = root / relative / 'workflow.json'
    if template.resolve() != template or not template.is_file():
        raise FileNotFoundError('No approved workflow for this episode')
    graph = json.loads(template.read_text(encoding='utf-8-sig'))
    job = RenderSubmission(project_id, episode, graph, prefix, base)
    try:
        job.submit()
    except (URLError, OSError, ValueError):
        # Only a durable intent permits reporting an uncertain submission.
        from .render_checkpoint import submission_state
        state = submission_state(job.key, prefix, base.rstrip('/'))
    else:
        state = 'acknowledged'
    return {'taskId': job.key.task_id, 'state': state}
