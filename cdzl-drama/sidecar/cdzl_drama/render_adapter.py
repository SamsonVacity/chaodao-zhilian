"""Server-side bridge for approved ComfyUI API templates, never a browser graph endpoint."""
import json
import re
from urllib.parse import quote
from urllib.request import Request, urlopen

from .render_manifest import record_outputs
from .render_checkpoint import checkpoint, read_checkpoint, reserve_submission
from .output_key import RenderKey
from .render_workflow import prepare_video_workflow
from .workspace_scope import current_workspace


class RenderSubmission:
    """One submission, repeatable completion checks; no polling loop or implicit retry."""

    def __init__(self, project_id: str, episode: str, template: dict, prefix: str, comfy_url: str):
        self.key, self._graph = prepare_video_workflow(template, project_id, episode, prefix)
        self._owner = current_workspace().owner
        self._base = comfy_url.rstrip('/')
        self._prefix = prefix
        self._prompt_id = None
        self._attempted = False

    def _check_owner(self):
        if current_workspace().owner != self._owner:
            raise PermissionError('Render belongs to another workspace')

    def _request(self, path, payload=None):
        data = None if payload is None else json.dumps(payload).encode('utf8')
        request = Request(self._base + path, data=data, headers={'Content-Type': 'application/json'})
        with urlopen(request, timeout=30) as response:
            result = json.load(response)
        if not isinstance(result, dict):
            raise ValueError('Invalid ComfyUI response')
        return result

    def submit(self):
        self._check_owner()
        if self._attempted:
            raise RuntimeError('Submission already attempted; reconcile before retrying')
        reserve_submission(self.key, self._prefix, self._base, self._graph)
        self._attempted = True
        result = self._request('/prompt', {'prompt': self._graph, 'client_id': self.key.task_id})
        prompt_id = result.get('prompt_id')
        if not isinstance(prompt_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', prompt_id):
            raise ValueError('Missing or invalid ComfyUI job identifier')
        self._prompt_id = prompt_id
        checkpoint(self.key, self._prefix, self._base, self._graph, prompt_id)
        return self.key

    @classmethod
    def resume(cls, key: RenderKey, prefix: str, comfy_url: str):
        """Restore only collection capability, never resubmit the workflow."""
        base = comfy_url.rstrip('/')
        prompt_id, writers = read_checkpoint(key, prefix, base)
        job = cls.__new__(cls)
        job.key = key
        job._owner = current_workspace().owner
        job._prefix = prefix
        job._base = base
        job._graph = writers
        job._prompt_id = prompt_id
        job._attempted = True
        return job

    def collect(self):
        self._check_owner()
        if not self._prompt_id:
            raise RuntimeError('Submission not acknowledged')
        history = self._request('/history/' + quote(self._prompt_id, safe=''))
        if self._prompt_id not in history:
            return {'state': 'pending', 'items': []}
        record = history[self._prompt_id]
        if not isinstance(record, dict) or not isinstance(record.get('status'), dict):
            raise ValueError('Invalid ComfyUI job history')
        status = record['status']
        if status.get('status_str') == 'error':
            from .render_checkpoint import mark_failed
            mark_failed(self.key, self._prefix, self._base, self._prompt_id)
            return {'state': 'failed', 'items': []}
        if status.get('completed') is not True:
            return {'state': 'pending', 'items': []}
        if status.get('status_str') != 'success':
            raise ValueError('Unknown terminal job status')
        items = record_outputs(self.key, self._prefix, self._graph, record.get('outputs'))
        if not items:
            raise ValueError('Completed job produced no registered video')
        return {'state': 'registered', 'items': items}
