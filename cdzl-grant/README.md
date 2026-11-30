# cdzl-grant — 授权下发代理

让**超导智联**（`cdzl-models`）里创建的模型令牌，能一键授权给某个应用服务，
**不需要跑到每个服务里去手动改配置文件**。

```
用户 ──在超导智联里点「授权应用」──▶ cdzl-models (18003)
                                        │  HTTP
                                        ▼
                              cdzl-grant (127.0.0.1:8791)   ← systemd 在 .88 上
                                        │  按目标类型下发
              ┌─────────────────────────┴─────────────────────────┐
              ▼ api 模式（热更新，不重启）                          ▼ env 模式（写配置 + 重建容器）
        短剧工坊 sidecar                                    墨枢 PlotPilot
        PUT /api/llm/config                                写 /opt/plotpilot/.env
        → 立刻生效                                          → docker compose --force-recreate
```

## 为什么要有这个代理

`cdzl-models` 跑在容器里（host 网络），它：

- 看不到宿主机的 `/home/samson`、`/opt` 下的文件
- 无权重启宿主机的 systemd 服务、也动不了别的 docker 容器

所以「把配置写进目标应用」这件事，必须由**宿主机侧的执行者**来做 ——
这就是 cdzl-grant 存在的唯一理由。

## 两种下发模式

| 模式 | 目标 | 动作 | 生效 |
|---|---|---|---|
| `api` | 短剧工坊 | 调目标自己的运行时配置接口（`PUT /api/llm/config`） | 秒级，无需重启 |
| `env` | 墨枢 PlotPilot | 写 `.env` 文件 → 重建容器 | 需要容器重建（几秒） |

## 安全约束

- **只认登记册里的目标**（`granter.py` 的 `TARGETS`）。
  绝不接受调用方传入任意文件路径 —— 否则就是个任意文件写漏洞。
- 写文件前**强制备份**，撤销时**恢复备份**而不是删文件。
- 备份目录只保留最近 20 份。
- 只监听 `127.0.0.1`，且要带 `Authorization: Bearer <GRANT_AUTH_TOKEN>`。

## 接口

| 方法 | 路径 | 作用 |
|---|---|---|
| GET | `/api/health` | 健康检查（免鉴权） |
| GET | `/api/targets` | 目标清单 + 各自的授权状态 |
| GET | `/api/status` | 全部目标的授权状态 |
| GET | `/api/status/{target}` | 单个目标状态 |
| POST | `/api/apply` | 下发授权，body `{target, values:{base_url,api_key,model,provider}}` |
| POST | `/api/revoke` | 撤销授权，body `{target}` |

> 撤销走 `POST /api/revoke`（带 body），**不是** `DELETE`。

## 部署

```bash
# 1. 落位
sudo mkdir -p /home/samson/cdzl-grant
sudo tar -xzf cdzl-grant.tgz -C /home/samson/cdzl-grant --overwrite

# 2. 环境变量
sudo cp /home/samson/cdzl-grant/grant-service.env.example \
        /home/samson/cdzl-grant/grant-service.env
sudo chmod 600 /home/samson/cdzl-grant/grant-service.env
sudo sed -i "s|^GRANT_AUTH_TOKEN=.*|GRANT_AUTH_TOKEN=$(openssl rand -hex 24)|" \
        /home/samson/cdzl-grant/grant-service.env

# 3. systemd
sudo cp /home/samson/cdzl-grant/cdzl-grant.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now cdzl-grant
curl -s http://127.0.0.1:8791/api/health
```

**服务以 root 运行**：env 模式要写 `/opt/plotpilot/.env`（root 属主、0600）
并执行 `docker compose`，普通用户做不到。
这是有意的 —— 换普通用户就等于给代理开一个提权后门。

## cdzl-models 侧接线

`docker-compose.deploy.yml` 的 `cdzl-models` 服务加了：

```yaml
env_file:
  - /home/samson/cdzl-grant/grant-service.env
```

**★ 不要在 `environment:` 里重复声明 `GRANT_*`** ——
compose 的 `environment` 优先级高于 `env_file`，
写成 `GRANT_AUTH_TOKEN=${GRANT_AUTH_TOKEN:-}` 会在主 `.env` 没这个变量时
展开成空字符串，**把 env_file 里的真值覆盖掉**，结果是所有授权都 401。

## ★ env 模式的两个坑

1. **不能用 `docker restart`**。
   `docker restart` 只重启容器进程，**不重新读取 `env_file`** ——
   新写的 `OPENAI_*` 根本没进容器，看起来授权成功了其实没生效。
   必须 `docker compose -f <compose.yml> up -d --force-recreate <service>`。

2. **覆盖式授权后，撤销必须回到「首次授权前」的原始态**。
   第二次授权时的备份已经是「上一次授权后」的状态了，拿它恢复只能回到上一个授权态。
   所以 `state` 里单独记了 `origin_backup`（第一份备份），撤销时优先用它。

## 令牌失效联动

令牌被删除或禁用时，`cdzl-models` 的 `TokenEventBus` 会发事件，
`GrantsService` 收到后自动撤销该令牌的所有授权记录，
并把目标侧配置复位（api 模式调 `DELETE /api/llm/config`，env 模式恢复备份）。
