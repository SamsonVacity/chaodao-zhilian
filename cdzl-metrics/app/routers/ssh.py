"""
SSH 终端模块 — 路由 + WebSocket 代理
提供主机 CRUD、密钥管理、WebSocket SSH 终端、SFTP 文件管理、审计日志
"""
import asyncio
import io
import json
import logging
import stat
import uuid
from datetime import datetime
from typing import Optional

import jwt
import paramiko
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query, HTTPException, UploadFile, File, Form, Depends
from fastapi.responses import StreamingResponse, Response
from pydantic import BaseModel

from app.config import JWT_SECRET, JWT_ALGORITHM
from app.auth import require_admin
from app.ssh_db import (
    create_host, get_host, list_hosts, update_host, delete_host,
    create_key, get_key, list_keys, delete_key,
    create_session, end_session,
    log_audit, list_audit_logs,
    add_known_host, get_known_host,
)

logger = logging.getLogger("ssh")

router = APIRouter()


def _public_host(host: dict | None) -> dict | None:
    """Remove connection secrets from host API responses."""
    if not host:
        return host
    result = dict(host)
    result.pop("password", None)
    return result


def _public_key(key: dict | None) -> dict | None:
    """Remove private key material from key API responses."""
    if not key:
        return key
    result = dict(key)
    result.pop("private_key_encrypted", None)
    return result


# ========== JWT 验证 ==========

def _verify_token(token: str) -> dict | None:
    """验证 JWT token，返回 payload 或 None"""
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except (jwt.ExpiredSignatureError, jwt.InvalidTokenError):
        return None


# ========== SSH 主机密钥验证策略 ==========

class ManagedHostKeyPolicy(paramiko.MissingHostKeyPolicy):
    """
    自定义主机密钥验证策略：
    1. 已知主机：校验密钥是否匹配
    2. 未知主机：自动接受并记录到数据库
    """
    def __init__(self):
        pass

    def missing_host_key(self, client, hostname, key):
        # 从 client 连接中获取端口
        port = client._transport.sock.getpeername()[1] if client._transport else 22
        key_type = key.get_name()
        key_data = key.get_base64()
        fingerprint = key.get_fingerprint().hex()

        known_hosts = get_known_host(hostname, port)

        if not known_hosts:
            # 未知主机，自动接受并记录
            add_known_host(hostname, port, key_type, key_data, fingerprint)
            logger.info(f"New host accepted: {hostname}:{port} ({key_type} {fingerprint})")
            return

        # 已知主机，验证密钥是否匹配
        known_fingerprints = {h["fingerprint"] for h in known_hosts}
        if fingerprint in known_fingerprints:
            # 密钥匹配，更新最后见时间
            add_known_host(hostname, port, key_type, key_data, fingerprint)
            return

        # 密钥不匹配，可能被篡改
        raise paramiko.SSHException(
            f"Host key verification failed for {hostname}:{port}. "
            f"Expected one of: {known_fingerprints}, got: {fingerprint}"
        )


# ========== Pydantic Models ==========

class HostCreate(BaseModel):
    name: str
    hostname: str
    port: int = 22
    username: str
    group_name: str = "default"
    tags: list[str] = []
    is_favorite: bool = False
    key_id: Optional[str] = None
    auth_type: str = "password"
    password: Optional[str] = None


class HostUpdate(BaseModel):
    name: Optional[str] = None
    hostname: Optional[str] = None
    port: Optional[int] = None
    username: Optional[str] = None
    group_name: Optional[str] = None
    tags: Optional[list[str]] = None
    is_favorite: Optional[bool] = None
    key_id: Optional[str] = None
    auth_type: Optional[str] = None
    password: Optional[str] = None


class KeyCreate(BaseModel):
    name: str
    type: str
    public_key: str
    private_key_encrypted: Optional[str] = None
    fingerprint: Optional[str] = None


# ========== Host API ==========

@router.get("/api/hosts")
async def api_list_hosts(
    group: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    user: dict = Depends(require_admin),
):
    hosts = list_hosts(group=group, search=search)
    return {"data": [_public_host(host) for host in hosts], "total": len(hosts)}


@router.post("/api/hosts")
async def api_create_host(body: HostCreate, user: dict = Depends(require_admin)):
    host = create_host(body.model_dump(exclude_none=True))
    return {"data": _public_host(host)}


@router.put("/api/hosts/{host_id}")
async def api_update_host(host_id: str, body: HostUpdate, user: dict = Depends(require_admin)):
    host = update_host(host_id, body.model_dump(exclude_none=True))
    if not host:
        raise HTTPException(status_code=404, detail="Host not found")
    return {"data": _public_host(host)}


@router.delete("/api/hosts/{host_id}")
async def api_delete_host(host_id: str, user: dict = Depends(require_admin)):
    ok = delete_host(host_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Host not found")
    return {"message": "deleted"}


@router.post("/api/hosts/{host_id}/test")
async def api_test_host(host_id: str, user: dict = Depends(require_admin)):
    host = get_host(host_id)
    if not host:
        raise HTTPException(status_code=404, detail="Host not found")
    try:
        client = paramiko.SSHClient()
        client.set_missing_host_key_policy(ManagedHostKeyPolicy())
        kwargs = {
            "hostname": host["hostname"],
            "port": host["port"],
            "username": host["username"],
            "timeout": 5,
        }
        if host.get("auth_type") == "key" and host.get("key_id"):
            key = get_key(host["key_id"])
            if key and key.get("private_key_encrypted"):
                kwargs["pkey"] = paramiko.RSAKey.from_private_key_file(
                    key["private_key_encrypted"]
                )
        elif host.get("password"):
            kwargs["password"] = host["password"]

        client.connect(**kwargs)
        client.close()
        return {"status": "ok", "message": "Connection successful"}
    except Exception as e:
        return {"status": "error", "message": str(e)}


@router.get("/api/hosts/status")
async def api_hosts_status(user: dict = Depends(require_admin)):
    """批量检查所有主机的在线状态"""
    hosts = list_hosts()
    results = {}

    async def check_host(host: dict) -> tuple[str, dict]:
        host_id = host["id"]
        hostname = host["hostname"]
        try:
            client = paramiko.SSHClient()
            client.set_missing_host_key_policy(ManagedHostKeyPolicy())
            kwargs = {
                "hostname": hostname,
                "port": host["port"],
                "username": host["username"],
                "timeout": 3,
            }
            if host.get("auth_type") == "key" and host.get("key_id"):
                key = get_key(host["key_id"])
                if key and key.get("private_key_encrypted"):
                    kwargs["pkey"] = paramiko.RSAKey.from_private_key_file(
                        key["private_key_encrypted"]
                    )
            elif host.get("password"):
                kwargs["password"] = host["password"]

            client.connect(**kwargs)
            client.close()
            return host_id, {"online": True, "hostname": hostname}
        except Exception:
            return host_id, {"online": False, "hostname": hostname}

    loop = asyncio.get_running_loop()
    tasks = [check_host(host) for host in hosts]
    completed = await asyncio.gather(*tasks, return_exceptions=True)

    for result in completed:
        if isinstance(result, tuple):
            host_id, status = result
            results[host_id] = status

    return {"data": results}


# ========== Key API ==========

@router.get("/api/ssh-keys")
async def api_list_keys(user: dict = Depends(require_admin)):
    keys = list_keys()
    return {"data": [_public_key(key) for key in keys], "total": len(keys)}


@router.post("/api/ssh-keys")
async def api_create_key(body: KeyCreate, user: dict = Depends(require_admin)):
    key = create_key(body.model_dump(exclude_none=True))
    return {"data": _public_key(key)}


@router.delete("/api/ssh-keys/{key_id}")
async def api_delete_key(key_id: str, user: dict = Depends(require_admin)):
    ok = delete_key(key_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Key not found")
    return {"message": "deleted"}


@router.post("/api/ssh-keys/generate")
async def api_generate_key(name: str = "Generated Key", key_type: str = "ed25519", user: dict = Depends(require_admin)):
    """Generate a new key pair"""
    if key_type == "rsa":
        key = paramiko.RSAKey.generate(2048)
        pub_line = f"ssh-rsa {key.get_base64()} {name}"
    else:
        key = paramiko.Ed25519Key.generate()
        pub_line = f"ssh-ed25519 {key.get_base64()} {name}"
    private_str = key.export_private_key().decode("utf-8")
    fingerprint = key.get_fingerprint().hex()
    key_data = create_key({
        "name": name,
        "type": key_type,
        "public_key": pub_line,
        "private_key_encrypted": private_str,
        "fingerprint": fingerprint,
    })
    return {"data": key_data}


# ========== Known Hosts API ==========

@router.get("/api/known-hosts")
async def api_list_known_hosts(hostname: Optional[str] = Query(None), user: dict = Depends(require_admin)):
    """获取已知主机列表"""
    from app.ssh_db import list_known_hosts
    hosts = list_known_hosts(hostname=hostname)
    return {"data": [_public_host(host) for host in hosts], "total": len(hosts)}


@router.delete("/api/known-hosts/{hostname}")
async def api_delete_known_host(hostname: str, port: int = Query(22), user: dict = Depends(require_admin)):
    """删除已知主机"""
    from app.ssh_db import remove_known_host
    ok = remove_known_host(hostname, port)
    if not ok:
        raise HTTPException(status_code=404, detail="Known host not found")
    return {"message": "deleted"}


# ========== SFTP Helper ==========

@router.get("/api/audit-logs")
async def api_list_audit_logs(host_id: Optional[str] = Query(None), limit: int = Query(100), user: dict = Depends(require_admin)):
    """获取审计日志"""
    logs = list_audit_logs(host_id=host_id, limit=limit)
    return {"data": logs, "total": len(logs)}


def _get_sftp_client(host_id: str):
    """创建 paramiko SFTP 客户端"""
    host = get_host(host_id)
    if not host:
        raise HTTPException(status_code=404, detail="Host not found")

    connect_kwargs = {
        "hostname": host["hostname"],
        "port": host["port"],
        "username": host["username"],
        "timeout": 10,
    }
    if host.get("auth_type") == "key" and host.get("key_id"):
        key = get_key(host["key_id"])
        if key and key.get("private_key_encrypted"):
            pkey = paramiko.Ed25519Key.from_private_key_file(
                key["private_key_encrypted"]
            ) if key["type"] == "ed25519" else paramiko.RSAKey.from_private_key_file(
                key["private_key_encrypted"]
            )
            connect_kwargs["pkey"] = pkey
        else:
            raise HTTPException(status_code=400, detail="Key not found")
    elif host.get("password"):
        connect_kwargs["password"] = host["password"]
    else:
        raise HTTPException(status_code=400, detail="No authentication method configured")

    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(ManagedHostKeyPolicy())
    client.connect(**connect_kwargs)
    sftp = client.open_sftp()
    return client, sftp


def _format_mode(mode: int) -> str:
    """将 stat mode 转为 rwxrwxrwx 字符串"""
    return stat.filemode(mode)


def _format_size(size: int) -> str:
    """格式化文件大小"""
    for unit in ['B', 'KB', 'MB', 'GB', 'TB']:
        if size < 1024:
            return f"{size:.1f} {unit}" if unit != 'B' else f"{size} B"
        size /= 1024
    return f"{size:.1f} PB"


def _sanitize_path(file_path: str) -> str:
    """
    清理 SFTP 路径，防止目录遍历攻击
    - 移除 .. 遍历
    - 规范化路径
    - 确保是绝对路径
    """
    import posixpath
    # 移除任何 .. 遍历
    parts = [p for p in file_path.split('/') if p and p != '..']
    # 规范化路径
    normalized = posixpath.normpath('/' + '/'.join(parts))
    return normalized


# ========== SFTP API ==========

@router.get("/api/sftp/{host_id}/list")
async def sftp_list(host_id: str, path: str = "/", user: dict = Depends(require_admin)):
    """列目录"""
    path = _sanitize_path(path)
    loop = asyncio.get_running_loop()
    try:
        def _list():
            ssh_client, sftp = _get_sftp_client(host_id)
            try:
                entries = sftp.listdir_attr(path)
                items = []
                for entry in entries:
                    items.append({
                        "name": entry.filename,
                        "size": entry.st_size,
                        "mode": entry.st_mode,
                        "mode_str": _format_mode(entry.st_mode) if entry.st_mode else "",
                        "size_str": _format_size(entry.st_size),
                        "mtime": datetime.fromtimestamp(entry.st_mtime).isoformat() if entry.st_mtime else None,
                        "is_dir": stat.S_ISDIR(entry.st_mode) if entry.st_mode else False,
                        "is_link": stat.S_ISLNK(entry.st_mode) if entry.st_mode else False,
                    })
                # Sort: directories first, then by name
                items.sort(key=lambda x: (not x["is_dir"], x["name"].lower()))
                return items
            finally:
                sftp.close()
                ssh_client.close()

        items = await loop.run_in_executor(None, _list)
        log_audit(host_id, "sftp_list", path)
        return {"data": items, "path": path}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"SFTP list error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/sftp/{host_id}/upload")
async def sftp_upload(host_id: str, path: str = Form(...), file: UploadFile = File(...), user: dict = Depends(require_admin)):
    """上传文件"""
    path = _sanitize_path(path)
    loop = asyncio.get_running_loop()
    try:
        content = await file.read()

        def _upload():
            ssh_client, sftp = _get_sftp_client(host_id)
            try:
                full_path = path.rstrip('/') + '/' + file.filename
                sftp.putfo(io.BytesIO(content), full_path)
                return full_path
            finally:
                sftp.close()
                ssh_client.close()

        result = await loop.run_in_executor(None, _upload)
        log_audit(host_id, "sftp_upload", result, detail=f"{len(content)} bytes")
        return {"message": "uploaded", "path": result}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"SFTP upload error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/api/sftp/{host_id}/download")
async def sftp_download(host_id: str, path: str = Query(...), user: dict = Depends(require_admin)):
    """下载文件"""
    path = _sanitize_path(path)
    loop = asyncio.get_running_loop()
    try:
        def _download():
            ssh_client, sftp = _get_sftp_client(host_id)
            try:
                f = sftp.open(path, "rb")
                data = f.read()
                f.close()
                return data
            finally:
                sftp.close()
                ssh_client.close()

        data = await loop.run_in_executor(None, _download)
        filename = path.split("/")[-1] or "download"
        log_audit(host_id, "sftp_download", path)
        return StreamingResponse(
            io.BytesIO(data),
            media_type="application/octet-stream",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"SFTP download error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/api/sftp/{host_id}/delete")
async def sftp_delete(host_id: str, path: str = Query(...), user: dict = Depends(require_admin)):
    """删除文件或目录"""
    path = _sanitize_path(path)
    loop = asyncio.get_running_loop()
    try:
        def _delete():
            ssh_client, sftp = _get_sftp_client(host_id)
            try:
                try:
                    sftp.unlink(path)
                except IOError:
                    sftp.rmdir(path)
            finally:
                sftp.close()
                ssh_client.close()

        await loop.run_in_executor(None, _delete)
        log_audit(host_id, "sftp_delete", path)
        return {"message": "deleted", "path": path}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"SFTP delete error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


class SftpRename(BaseModel):
    old_path: str
    new_path: str

@router.put("/api/sftp/{host_id}/rename")
async def sftp_rename(host_id: str, body: SftpRename, user: dict = Depends(require_admin)):
    """重命名"""
    body.old_path = _sanitize_path(body.old_path)
    body.new_path = _sanitize_path(body.new_path)
    loop = asyncio.get_running_loop()
    try:
        def _rename():
            ssh_client, sftp = _get_sftp_client(host_id)
            try:
                sftp.rename(body.old_path, body.new_path)
            finally:
                sftp.close()
                ssh_client.close()

        await loop.run_in_executor(None, _rename)
        log_audit(host_id, "sftp_rename", f"{body.old_path} -> {body.new_path}")
        return {"message": "renamed"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"SFTP rename error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


class SftpChmod(BaseModel):
    path: str
    mode: int  # 八进制，如 0o755

@router.put("/api/sftp/{host_id}/chmod")
async def sftp_chmod(host_id: str, body: SftpChmod, user: dict = Depends(require_admin)):
    """修改权限"""
    body.path = _sanitize_path(body.path)
    loop = asyncio.get_running_loop()
    try:
        def _chmod():
            ssh_client, sftp = _get_sftp_client(host_id)
            try:
                sftp.chmod(body.path, body.mode)
            finally:
                sftp.close()
                ssh_client.close()

        await loop.run_in_executor(None, _chmod)
        log_audit(host_id, "sftp_chmod", body.path, detail=f"mode={oct(body.mode)}")
        return {"message": "chmod done"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"SFTP chmod error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


class SftpMkdir(BaseModel):
    path: str
    mode: int = 0o755

@router.post("/api/sftp/{host_id}/mkdir")
async def sftp_mkdir(host_id: str, body: SftpMkdir, user: dict = Depends(require_admin)):
    """创建目录"""
    body.path = _sanitize_path(body.path)
    loop = asyncio.get_running_loop()
    try:
        def _mkdir():
            ssh_client, sftp = _get_sftp_client(host_id)
            try:
                sftp.mkdir(body.path, body.mode)
            finally:
                sftp.close()
                ssh_client.close()

        await loop.run_in_executor(None, _mkdir)
        log_audit(host_id, "sftp_mkdir", body.path)
        return {"message": "mkdir done", "path": body.path}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"SFTP mkdir error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# 最大可预览文件大小 (10MB，支持图片/视频/音频预览)
MAX_PREVIEW_SIZE = 10 * 1024 * 1024

# 文本文件扩展名
TEXT_EXTENSIONS = {
    '.txt', '.log', '.md', '.json', '.yaml', '.yml', '.xml', '.csv', '.ini', '.conf',
    '.cfg', '.sh', '.bash', '.zsh', '.fish', '.py', '.js', '.ts', '.jsx', '.tsx',
    '.vue', '.html', '.htm', '.css', '.scss', '.less', '.sql', '.go', '.rs', '.java',
    '.c', '.cpp', '.h', '.hpp', '.rb', '.php', '.pl', '.lua', '.r', '.m', '.swift',
    '.kt', '.scala', '.hs', '.ex', '.exs', '.erl', '.clj', '.lisp', '.el', '.vim',
    '.toml', '.ini', '.cfg', '.env', '.gitignore', '.dockerignore', '.editorconfig',
    '.prettierrc', '.eslintrc', '.babelrc', 'Makefile', 'Dockerfile', 'Vagrantfile',
    'Gemfile', 'Rakefile', 'CMakeLists.txt', 'LICENSE', 'README', 'CHANGELOG',
}

# 图片文件扩展名
IMAGE_EXTENSIONS = {
    '.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp', '.ico', '.tiff', '.tif', '.svg',
}

# PDF 文件扩展名
PDF_EXTENSIONS = {'.pdf'}

# 视频文件扩展名
VIDEO_EXTENSIONS = {
    '.mp4', '.webm', '.ogg', '.mov', '.avi', '.mkv', '.flv', '.wmv', '.m4v',
}

# 音频文件扩展名
AUDIO_EXTENSIONS = {
    '.mp3', '.wav', '.ogg', '.flac', '.aac', '.wma', '.m4a', '.opus',
}

# MIME 类型映射
MIME_TYPES = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.bmp': 'image/bmp',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
    '.tiff': 'image/tiff',
    '.tif': 'image/tiff',
    '.svg': 'image/svg+xml',
    '.pdf': 'application/pdf',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.ogg': 'video/ogg',
    '.mov': 'video/quicktime',
    '.avi': 'video/x-msvideo',
    '.mkv': 'video/x-matroska',
    '.flv': 'video/x-flv',
    '.wmv': 'video/x-ms-wmv',
    '.m4v': 'video/x-m4v',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.flac': 'audio/flac',
    '.aac': 'audio/aac',
    '.wma': 'audio/x-ms-wma',
    '.m4a': 'audio/mp4',
    '.opus': 'audio/opus',
}

def _get_file_category(filename: str) -> str:
    """获取文件类别: text, image, pdf, video, audio, binary"""
    import os
    _, ext = os.path.splitext(filename.lower())
    if ext in IMAGE_EXTENSIONS:
        return 'image'
    if ext in PDF_EXTENSIONS:
        return 'pdf'
    if ext in VIDEO_EXTENSIONS:
        return 'video'
    if ext in AUDIO_EXTENSIONS:
        return 'audio'
    if _is_text_file(filename):
        return 'text'
    return 'binary'

def _get_mime_type(filename: str) -> str:
    """获取文件 MIME 类型"""
    import os
    _, ext = os.path.splitext(filename.lower())
    return MIME_TYPES.get(ext, 'application/octet-stream')

def _is_text_file(filename: str) -> bool:
    """判断是否为文本文件"""
    import os
    _, ext = os.path.splitext(filename.lower())
    basename = os.path.basename(filename)
    # 无扩展名的常见文本文件
    if basename in {'Makefile', 'Dockerfile', 'Vagrantfile', 'Gemfile', 'Rakefile',
                    'LICENSE', 'README', 'CHANGELOG', '.gitignore', '.dockerignore',
                    '.editorconfig', '.env', 'Procfile', 'Jenkinsfile'}:
        return True
    return ext in TEXT_EXTENSIONS

@router.get("/api/sftp/{host_id}/read")
async def sftp_read(host_id: str, path: str = Query(...), user: dict = Depends(require_admin)):
    """读取文件内容（文本文件返回内容，二进制文件返回元数据供前端预览）"""
    path = _sanitize_path(path)
    loop = asyncio.get_running_loop()
    try:
        def _read():
            ssh_client, sftp = _get_sftp_client(host_id)
            try:
                # 检查文件大小
                stat = sftp.stat(path)
                if stat.st_size > MAX_PREVIEW_SIZE:
                    return {"error": "file_too_large", "size": stat.st_size, "max_size": MAX_PREVIEW_SIZE}

                category = _get_file_category(path)
                mime_type = _get_mime_type(path)

                # 文本文件：返回内容
                if category == 'text':
                    f = sftp.open(path, "rb")
                    data = f.read()
                    f.close()
                    try:
                        content = data.decode("utf-8")
                    except UnicodeDecodeError:
                        try:
                            content = data.decode("latin-1")
                        except:
                            return {"error": "decode_error", "size": stat.st_size}
                    return {
                        "content": content,
                        "size": stat.st_size,
                        "encoding": "utf-8" if "utf-8" in content.__class__.__name__ else "latin-1",
                        "category": "text",
                    }

                # 二进制文件（图片/PDF/视频/音频）：返回 base64 数据供前端预览
                if category in ('image', 'pdf', 'video', 'audio'):
                    f = sftp.open(path, "rb")
                    data = f.read()
                    f.close()
                    import base64
                    b64_data = base64.b64encode(data).decode("ascii")
                    return {
                        "content": b64_data,
                        "size": stat.st_size,
                        "category": category,
                        "mime_type": mime_type,
                        "encoding": "base64",
                    }

                # 其他二进制文件
                return {"error": "binary_file", "size": stat.st_size, "category": "binary"}
            finally:
                sftp.close()
                ssh_client.close()

        result = await loop.run_in_executor(None, _read)
        log_audit(host_id, "sftp_read", path)
        return result
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"SFTP read error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


class SftpWrite(BaseModel):
    path: str
    content: str

@router.put("/api/sftp/{host_id}/write")
async def sftp_write(host_id: str, body: SftpWrite, user: dict = Depends(require_admin)):
    """写入文件内容（覆盖写入）"""
    body.path = _sanitize_path(body.path)
    loop = asyncio.get_running_loop()
    try:
        def _write():
            ssh_client, sftp = _get_sftp_client(host_id)
            try:
                # 将内容编码为 bytes 并写入
                data = body.content.encode("utf-8")
                f = sftp.open(body.path, "wb")
                f.write(data)
                f.close()
                return {"size": len(data)}
            finally:
                sftp.close()
                ssh_client.close()

        result = await loop.run_in_executor(None, _write)
        log_audit(host_id, "sftp_write", body.path, detail=f"{result['size']} bytes")
        return {"message": "saved", "path": body.path, "size": result["size"]}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"SFTP write error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ========== WebSocket SSH Proxy ==========

@router.websocket("/ws/ssh")
async def ws_ssh(websocket: WebSocket, hostId: str = Query(...), token: str | None = Query(None)):
    """
    WebSocket SSH 代理
    客户端 → WS → 服务端 → SSH → 目标服务器
    消息协议：
      客户端发送: {"type": "input", "data": "..."} 或 {"type": "resize", "cols": N, "rows": N}
      服务端发送: {"type": "output", "data": "..."} 或 {"type": "error", "message": "..."} 或 {"type": "connected"}
    """
    # JWT 验证
    cookie_token = websocket.cookies.get("auth_token")
    payload = _verify_token(cookie_token or token or "")
    if not payload or payload.get("role") != "admin":
        await websocket.accept()
        await websocket.send_json({"type": "error", "message": "Invalid or expired token"})
        await websocket.close()
        return

    await websocket.accept()

    host = get_host(hostId)
    if not host:
        await websocket.send_json({"type": "error", "message": "Host not found"})
        await websocket.close()
        return

    ssh_client = None
    transport = None
    channel = None
    session_id = None
    command_count = 0
    input_buffer = []

    try:
        # Build SSH connection params
        connect_kwargs = {
            "hostname": host["hostname"],
            "port": host["port"],
            "username": host["username"],
            "timeout": 10,
            "banner_timeout": 30,
            "auth_timeout": 30,
        }

        if host.get("auth_type") == "key" and host.get("key_id"):
            key = get_key(host["key_id"])
            if key and key.get("private_key_encrypted"):
                pkey = paramiko.Ed25519Key.from_private_key_file(
                    key["private_key_encrypted"]
                ) if key["type"] == "ed25519" else paramiko.RSAKey.from_private_key_file(
                    key["private_key_encrypted"]
                )
                connect_kwargs["pkey"] = pkey
            else:
                await websocket.send_json({"type": "error", "message": "Key not found or no private key"})
                await websocket.close()
                return
        elif host.get("password"):
            connect_kwargs["password"] = host["password"]

        ssh_client = paramiko.SSHClient()
        ssh_client.set_missing_host_key_policy(ManagedHostKeyPolicy())

        # Run paramiko connect in thread to avoid blocking event loop
        loop = asyncio.get_running_loop()
        await loop.run_in_executor(None, lambda: ssh_client.connect(**connect_kwargs))

        transport = ssh_client.get_transport()
        transport.set_keepalive(30)
        channel = transport.open_session()
        channel.get_pty("xterm-256color", width=120, height=40)
        channel.invoke_shell()

        session_id = create_session(hostId)
        log_audit(hostId, "ssh_connect", detail=f"{host['username']}@{host['hostname']}:{host['port']}")
        await websocket.send_json({"type": "connected", "sessionId": session_id})

        # Start reading from SSH channel in background
        async def read_ssh_output():
            nonlocal command_count
            while not channel.closed:
                try:
                    # Run recv in executor to avoid blocking
                    data = await loop.run_in_executor(None, lambda: channel.recv(4096))
                    if not data:
                        break
                    await websocket.send_json({"type": "output", "data": data.decode("utf-8", errors="replace")})
                except Exception:
                    break
            # Channel closed
            try:
                await websocket.send_json({"type": "disconnected"})
            except Exception:
                pass

        read_task = asyncio.create_task(read_ssh_output())

        # Read from WebSocket and send to SSH
        try:
            while True:
                raw = await websocket.receive_text()
                msg = json.loads(raw)
                if msg["type"] == "input":
                    data = msg["data"]
                    channel.send(data)
                    command_count += 1
                elif msg["type"] == "resize":
                    channel.resize_pty(width=msg.get("cols", 120), height=msg.get("rows", 40))
                elif msg["type"] == "ping":
                    await websocket.send_json({"type": "pong"})
        except WebSocketDisconnect:
            pass
        finally:
            read_task.cancel()

    except Exception as e:
        logger.error(f"SSH connection error: {e}")
        try:
            await websocket.send_json({"type": "error", "message": str(e)})
        except Exception:
            pass
    finally:
        if session_id:
            end_session(session_id, command_count)
            log_audit(hostId, "ssh_disconnect", detail=f"commands={command_count}, duration={session_id}")
        if channel:
            try:
                channel.close()
            except Exception:
                pass
        if ssh_client:
            try:
                ssh_client.close()
            except Exception:
                pass
        try:
            await websocket.close()
        except Exception:
            pass
