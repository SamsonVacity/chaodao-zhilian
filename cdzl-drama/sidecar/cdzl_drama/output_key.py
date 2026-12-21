"""Pure, versioned storage contract shared by render producers and consumers."""
import hashlib
import re
from dataclasses import dataclass
from uuid import UUID, uuid4

from .workspace_scope import current_workspace


@dataclass(frozen=True)
class RenderKey:
    project_id: str
    episode: str
    task_id: str

    def __post_init__(self):
        pid = self.project_id
        if (not isinstance(pid, str) or not re.fullmatch(r'[\w.-]{1,160}', pid)
                or '..' in pid or pid.startswith('.') or pid.endswith('.')):
            raise ValueError('Invalid project identifier')
        if not isinstance(self.episode, str) or not re.fullmatch(r'EP[a-zA-Z0-9_-]{1,64}', self.episode):
            raise ValueError('Invalid episode identifier')
        if not isinstance(self.task_id, str) or not re.fullmatch(r'[0-9a-f]{32}', self.task_id):
            raise ValueError('Invalid render identifier')
        if UUID(hex=self.task_id).version != 4:
            raise ValueError('Expected a version 4 render identifier')

    @classmethod
    def allocate(cls, project_id: str, episode: str):
        return cls(project_id, episode, uuid4().hex)

    def directory(self, prefix: str) -> str:
        """Resolve against the active owner, never against a caller-supplied account path."""
        ws = current_workspace()
        if not isinstance(prefix, str) or not all(
                re.fullmatch(r'[\w-]{1,100}', part) for part in prefix.split('/')):
            raise ValueError('Invalid render root')
        # Fixed ASCII project keys keep case-sensitive IDs distinct on Windows workers.
        project = hashlib.sha256(self.project_id.encode('utf-8')).hexdigest()
        return f'{prefix}/accounts/{ws.root.name}/projects/{project}/{self.episode}/{self.task_id}'
