# cdzl-drama sidecar

短剧工坊的**创作后端**。跑在 `.88` 上，监听 `127.0.0.1:8790`，
由 `cdzl-backend`（NestJS，18002）反向代理给前端。

## 它是什么

零依赖的 Python 标准库 HTTP 服务（`http.server`），认识 drama-skills 官方
的项目目录结构与门禁规则：

```
/home/samson/drama-workspace/projects/<项目ID>/
├── .cdzl-drama.json          ← sidecar 自己的元信息（剧名、简报、阶段状态）
├── short-drama.json          ← 官方五件套的元信息
├── 剧集/EP001/
│   ├── 分集大纲.md   原著分析.md   对标拆解.md
│   ├── 剧本.md       视觉设定.md
│   ├── 图片提示词.md 分镜.md       视频提示词.md
│   └── ...
├── 素材库/ 导出/ 交付/ 设定集/ 输入/ 审查/ 创作者决策/
└── .short-drama/              ← 官方门禁状态
```

## 关键设计原则

**状态判定只在这里做，后端不参与。**
NestJS 那边只有一个"字节搬运"层，不缓存、不加工、不算状态。
一旦两边都判状态，「看板说的」和「门禁认的」就会慢慢分叉。

**写操作也走这里，不另立数据库。**
数据真相就是上面这些中文文件。后端如果自己存一份项目表，就等于出现了第二套状态机。

**删除一律软删除。**
项目 / 分集 / 文档删掉后移到 `../trash/<项目ID>__<对象>__<时间戳>/`，
回收站接口 `/api/trash` 能看到，人工 `mv` 回去即可恢复。
（短剧项目里有手稿、分镜、素材，误删一次就没了。）

## 接口

| 方法 | 路径 | 作用 |
|---|---|---|
| GET | `/api/health` | 健康状态（含模型接入情况） |
| GET | `/api/skills` | 可用技能清单 |
| GET | `/api/stages`（经 `/api/scan`） | 8 个创作阶段与依赖关系 |
| GET | `/api/trash` | 回收站清单 |
| GET | `/api/projects` | 项目列表 |
| POST | `/api/projects` | 新建项目（自动建 EP001） |
| GET | `/api/projects/{id}` | 项目详情（分集 + 各阶段状态） |
| PUT | `/api/projects/{id}` | 改剧名 / 简报 |
| DELETE | `/api/projects/{id}` | 删项目（需 `confirm=true`） |
| POST | `/api/projects/{id}/episodes` | 新建分集 |
| DELETE | `/api/projects/{id}/episodes/{ep}` | 删分集 |
| GET | `/api/projects/{id}/doc/{stage}` | 读文档 |
| PUT | `/api/projects/{id}/doc/{stage}` | 写文档 |
| DELETE | `/api/projects/{id}/doc/{stage}` | 删文档 |
| POST | `/api/projects/{id}/run/{stage}` | **AI 生成（SSE 流式）** |
| POST | `/api/projects/{id}/gate/{stage}` | 跑门禁 |
| GET | `/api/projects/{id}/pack` | 打包交付物 |
| POST | `/api/projects/{id}/export` | 导出 |
| GET | `/api/scan` | 全量扫描（看板用） |

## 部署

```bash
# 1. 备份
sudo mkdir -p /tmp/bak-drama-$(date +%Y%m%d-%H%M)
cp -a /home/samson/cdzl-drama/sidecar/cdzl_drama /tmp/bak-drama-$(date +%Y%m%d-%H%M)/

# 2. 落位（仓库根目录 cdzl-drama/sidecar 就是整个 sidecar）
tar -xzf sidecar.tgz -C /home/samson/cdzl-drama/sidecar --overwrite

# 3. 语法自检 + 重启
cd /home/samson/cdzl-drama/sidecar && python3 -m py_compile cdzl_drama/*.py
sudo systemctl restart cdzl-drama.service
curl -s http://127.0.0.1:8790/api/health
```

自检脚本：`python3 sidecar/selftest.py`（不依赖网络）。

## 模型接入

`llm.py` 走 OpenAI 兼容的 `/chat/completions`，所以**任何** OpenAI 兼容端点都能用。

| 方式 | 配法 | 说明 |
|---|---|---|
| 本地 ollama | `DRAMA_LLM_BASE_URL=http://127.0.0.1:11434/v1` | 默认。`.88` 纯 CPU，14B 约 59 tok/s、8B 约 99 tok/s |
| 云端 API | 改 `DRAMA_LLM_BASE_URL` / `DRAMA_LLM_API_KEY` / `DRAMA_LLM_MODEL` | 更快，但要花钱且内容出本机 |
| GPU 机器 | 同上，指向 GPU 主机 | `.188`（RTX 3080 20G）上跑 ollama 最快，但该机常年离线 |

模型实测（16 核 CPU，预热后）：
- `qwen3:14b` — 3215 prompt + 200 completion = 57.6s
- `qwen3:8b` — 3215 prompt + 200 completion = 34.4s

qwen3 默认开"思考模式"，思考 token 不出现在 `/v1` 响应里但照样占时间和配额，
所以看起来像"生成很慢"。换模型时留意这点。

## ★ SSE 心跳必须短于链路上最短的 proxy_read_timeout

链路：浏览器 → 云端 47（`proxy_read_timeout 15s`）→ frp → .88（前端 nginx）→ NestJS → sidecar

**最短的是云端的 15 秒**，所以心跳取 5 秒（`DRAMA_SSE_HEARTBEAT`，默认 5），
且第一帧立刻发。曾经踩过：心跳间隔正好 15s，导致每次都在赌命 ——
公网表现为"点生成，一直转圈，一个字都不出来"，而直连后端却完全正常。

排查口诀：**SSE 不出字时，逐层 curl 上去**（18002 → 18000 → 公网），
看断点在哪一层，就知道是哪段 nginx 的 timeout 或 buffering 干的。

## 目录

```
sidecar/
├── run.py                 # 启动入口
├── selftest.py            # 离线自检
└── cdzl_drama/
    ├── config.py          # 环境变量配置
    ├── server.py          # HTTP 路由
    ├── project.py         # 项目 / 分集 / 文档读写与删除
    ├── stages.py          # 8 个阶段与依赖状态机
    ├── scan.py            # 看板扫描（只读）
    ├── llm.py             # OpenAI 兼容客户端
    ├── skills.py          # 技能发现
    ├── export.py          # 交付打包
    └── web/index.html     # sidecar 自带的极简页面
```

`skills/` 不在仓库里：那是 drama-skills 官方技能包，单独装在
`/home/samson/cdzl-drama/skills`（`DRAMA_SKILLS_HOME`）。
