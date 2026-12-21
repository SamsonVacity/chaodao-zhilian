"""Request-local storage boundaries. Call only after authenticating the upstream."""
import base64
import binascii
import hashlib
import re
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Workspace:
    owner: str
    root: Path

    @property
    def projects(self) -> Path:
        return self.root / 'projects'

    @property
    def trash(self) -> Path:
        return self.root / 'trash'

    def video_directory(self, prefix: str, episode: str) -> str:
        """POSIX storage key shared by render jobs and the video reader."""
        if not re.fullmatch(r'EP[0-9A-Za-z_-]+', episode or ''):
            raise ValueError('Invalid episode')
        if not prefix or any(s in ('', '.', '..') or '\\' in s for s in prefix.split('/')):
            raise ValueError('Invalid video output prefix')
        return f'{prefix}/accounts/{self.root.name}/{episode}'


_current = ContextVar('drama_workspace', default=None)


def current_workspace() -> Workspace:
    workspace = _current.get()
    if workspace is None:
        raise PermissionError('Missing authenticated workspace')
    return workspace


def decode_owner(header: str) -> str:
    # Match Node Buffer.toString('base64url') exactly. Encoding is not authentication.
    if not isinstance(header, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,512}', header):
        raise PermissionError('Invalid workspace identity')
    try:
        raw = base64.urlsafe_b64decode(header + '=' * (-len(header) % 4))
        owner = raw.decode('utf-8')
    except (UnicodeError, binascii.Error) as exc:
        raise PermissionError('Invalid workspace identity') from exc
    if (not owner or not owner.isprintable() or owner.strip() != owner or
            base64.urlsafe_b64encode(raw).rstrip(b'=') != header.encode('ascii')):
        raise PermissionError('Invalid workspace identity')
    return owner


@contextmanager
def bind_workspace(base: Path, verified_header: str):
    """Base is a dedicated account store, never the legacy project directory."""
    owner = decode_owner(verified_header)
    key = hashlib.sha256(owner.encode('utf-8')).hexdigest()
    root = base.resolve() / key
    workspace = Workspace(owner, root)
    for directory in (root, workspace.projects, workspace.trash):
        if directory.resolve() != directory or directory.is_symlink():
            raise PermissionError('Invalid workspace directory')
    token = _current.set(workspace)
    try:
        yield workspace
    finally:
        _current.reset(token)


def authenticated_workspace(base: Path, headers, service_key: str):
    """Require a dedicated upstream credential before accepting the owner header.

    Caller must supply server-side configuration, never a key from the request.
    Use only over a private authenticated transport or TLS.
    """
    from hmac import compare_digest

    keys = headers.get_all('X-CDZL-Service-Key', [])
    owners = headers.get_all('X-CDZL-Owner', [])
    if (not isinstance(service_key, str) or not re.fullmatch(r'[!-~]{32,256}', service_key)
            or len(keys) != 1 or len(owners) != 1 or not keys[0].isascii()
            or not compare_digest(keys[0], service_key)):
        raise PermissionError('Workspace authentication required')
    return bind_workspace(base, owners[0])


def bind_job(callback):
    """Capture only the authenticated workspace, not unrelated request context.

    Wrap before submitting a job. Each invocation installs its own token, so a
    reused pool thread cannot keep the previous job's workspace after an error.
    """
    from functools import wraps

    workspace = current_workspace()

    @wraps(callback)
    def scoped(*args, **kwargs):
        token = _current.set(workspace)
        try:
            return callback(*args, **kwargs)
        finally:
            _current.reset(token)

    return scoped
