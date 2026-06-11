"""
SSH 终端模块 — 路由 + WebSocket 代理
提供主机 CRUD、密钥管理、WebSocket SSH 终端
"""
import asyncio
import json
import logging
import threading
import time
import uuid
from typing import Optional

import paramiko
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query, HTTPException
from pydantic import BaseModel

from app.ssh_db import (
    create_host, get_host, list_hosts, update_host, delete_host,
    create_key, get_key, list_keys, delete_key,
    create_session, end_session,
)

logger = logging.getLogger("ssh")

router = APIRouter()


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
):
    hosts = list_hosts(group=group, search=search)
    return {"data": hosts, "total": len(hosts)}


@router.post("/api/hosts")
async def api_create_host(body: HostCreate):
    host = create_host(body.model_dump(exclude_none=True))
    return {"data": host}


@router.put("/api/hosts/{host_id}")
async def api_update_host(host_id: str, body: HostUpdate):
    host = update_host(host_id, body.model_dump(exclude_none=True))
    if not host:
        raise HTTPException(status_code=404, detail="Host not found")
    return {"data": host}


@router.delete("/api/hosts/{host_id}")
async def api_delete_host(host_id: str):
    ok = delete_host(host_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Host not found")
    return {"message": "deleted"}


@router.post("/api/hosts/{host_id}/test")
async def api_test_host(host_id: str):
    host = get_host(host_id)
    if not host:
        raise HTTPException(status_code=404, detail="Host not found")
    try:
        client = paramiko.SSHClient()
        client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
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


# ========== Key API ==========

@router.get("/api/ssh-keys")
async def api_list_keys():
    keys = list_keys()
    return {"data": keys, "total": len(keys)}


@router.post("/api/ssh-keys")
async def api_create_key(body: KeyCreate):
    key = create_key(body.model_dump(exclude_none=True))
    return {"data": key}


@router.delete("/api/ssh-keys/{key_id}")
async def api_delete_key(key_id: str):
    ok = delete_key(key_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Key not found")
    return {"message": "deleted"}


@router.post("/api/ssh-keys/generate")
async def api_generate_key(name: str = "Generated Key"):
    """Generate a new Ed25519 key pair"""
    key = paramiko.Ed25519Key.generate()
    private_str = key.export_private_key().decode("utf-8")
    public_str = key.get_base64()
    fingerprint = key.get_fingerprint().hex()
    # Store the generated key (in production, encrypt the private key)
    key_data = create_key({
        "name": name,
        "type": "ed25519",
        "public_key": f"ssh-ed25519 {public_str} {name}",
        "private_key_encrypted": private_str,
        "fingerprint": fingerprint,
    })
    return {"data": key_data}


# ========== WebSocket SSH Proxy ==========

@router.websocket("/ws/ssh")
async def ws_ssh(websocket: WebSocket, hostId: str = Query(...)):
    """
    WebSocket SSH 代理
    客户端 → WS → 服务端 → SSH → 目标服务器
    消息协议：
      客户端发送: {"type": "input", "data": "..."} 或 {"type": "resize", "cols": N, "rows": N}
      服务端发送: {"type": "output", "data": "..."} 或 {"type": "error", "message": "..."} 或 {"type": "connected"}
    """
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
        ssh_client.set_missing_host_key_policy(paramiko.AutoAddPolicy())

        # Run paramiko connect in thread to avoid blocking event loop
        loop = asyncio.get_event_loop()
        await loop.run_in_executor(None, lambda: ssh_client.connect(**connect_kwargs))

        transport = ssh_client.get_transport()
        channel = transport.open_session()
        channel.get_pty("xterm-256color", width=120, height=40)
        channel.invoke_shell()

        session_id = create_session(hostId)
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
