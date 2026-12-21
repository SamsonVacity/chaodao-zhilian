"""Local-only pending render discovery; never submit or query the remote renderer."""
from .output_key import RenderKey
from .render_checkpoint import _path, submission_state


def pending_jobs(project_id: str, episode: str, prefix: str, base: str, published: set) -> dict:
    probe = RenderKey.allocate(project_id, episode)
    probe.directory(prefix)
    folder = _path(probe).parent
    if not folder.is_dir():
        return {'jobs': [], 'unreadableJobs': 0}
    ids = {item.stem for item in folder.iterdir() if item.suffix in ('.intent', '.json')}
    jobs = []
    unreadable = 0
    for task_id in sorted(ids - published):
        try:
            key = RenderKey(project_id, episode, task_id)
            state = submission_state(key, prefix, base.rstrip('/'))
            if state == 'failed':
                continue
        except (OSError, ValueError, TypeError, AttributeError, KeyError):
            unreadable += 1
            continue
        jobs.append({'taskId': task_id, 'state': state})
    return {'jobs': jobs, 'unreadableJobs': unreadable}
