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
| GET | `/api/stages`（经 `/api/scan`） | 10 个创作阶段与依赖关系（含导演定调/成片审查） |
| GET | `/api/trash` | 回收站清单 |
| GET | `/api/projects` | 项目列表 |
| POST | `/api/projects` | 新建项目（自动建 EP001） |
| GET | `/api/projects/{id}` | 项目详情（分集 + 各阶段状态） |
| PUT | `/api/projects/{id}` | 改剧名 / 简报 |
| DELETE | `/api/projects/{id}` | 删项目（需 `confirm=true`） |
| POST | `/api/projects/{id}/episodes` | 新建分集 |
| DELETE | `/api/projects/{id}/episodes/{ep}` | 删分集 |
| GET | `/api/projects/{id}/doc/{stage}` | 读文档 |
| PUT | `/api/projects/{id}/doc/{stage}` | 写文档（覆盖前自动把旧内容快照到 `.cdzl-history/`） |
| DELETE | `/api/projects/{id}/doc/{stage}` | 删文档 |
| GET | `/api/projects/{id}/doc/{stage}/versions` | 该文档历史版本清单 |
| GET | `/api/projects/{id}/doc/{stage}/versions/{vid}` | 读某一历史版本正文 |
| POST | `/api/projects/{id}/doc/{stage}/versions/{vid}/restore` | 恢复某一版本（当前内容会先另存为新快照） |
| POST | `/api/projects/{id}/run/{stage}` | **AI 生成（SSE 流式）** |
| POST | `/api/projects/{id}/gate/{stage}` | 跑门禁 |
| GET | `/api/projects/{id}/pack` | 打包交付物 |
| POST | `/api/projects/{id}/export` | 导出（`all_episodes:true` 时导出全部集） |
| GET | `/api/projects/{id}/images` | 本集已确认保存的配图（`制作成果/images`） |
| GET | `/api/projects/{id}/images/prompts?stage=` | 从图片提示词 / 分镜文档解析可出图条目 |
| POST | `/api/projects/{id}/images/generate` | 生成 3 张候选（并发 n=1×3，落 `.cdzl-images/candidates/`） |
| POST | `/api/projects/{id}/images/confirm` | 确认保存选中候选到 `剧集/<EP>/制作成果/images/` |
| GET | `/api/projects/{id}/memory` | 连载记忆（7 份记忆文件 + 22 项一致性检查） |
| PUT | `/api/projects/{id}/memory/{name}` | 保存某一封记忆文件 |
| POST | `/api/projects/{id}/memory/check` | 运行一致性检查 |
| POST | `/api/projects/{id}/memory/sync` | 从现有文档同步硬事实 |
| GET | `/api/scan` | 全量扫描（看板用） |
| GET | `/api/scan/{id}/source` | 原著章节目录（逐章清单；`/api/scan` 里只带汇总数字） |
| GET | `/api/scan/{id}/chapter/{seq}` | 原著某一章的提取正文（`seq` = `_index.json` 的 `sequence`） |
| GET | `/api/scan/{id}/original/{seq}` | 原著某一章的**原文**（小说本身，不是拆解提取；按索引行号截取） |
| GET | `/api/plotpilot/novels` | PlotPilot 里写好的小说清单（`?force=1` 跳过 30 秒缓存） |
| POST | `/api/projects/{id}/source/import-plotpilot` | 从 PlotPilot 导入一本小说（`{novel_id, confirm?}`） |
| POST | `/api/projects/{id}/source/upload` | 导入外部小说（分片上传，见下） |
| POST | `/api/projects/{id}/source/extract` | 开始一轮逐章拆解（`{from?, to?, count?, overwrite?}`；后台跑，立即返回） |
| GET | `/api/scan/{id}/source/extract` | 逐章拆解的进度（最近一轮 + 全书还剩多少） |
| POST | `/api/projects/{id}/source/extract/stop` | 停止拆解（正在生成的那一章不落盘） |
| GET | `/api/scan/{id}/source/binding` | 这本原著在 PlotPilot 里的写作进度（已写几章、比导入时多出几章） |
| GET | `/api/llm/config` | 回显当前模型接入配置（**不含密钥明文**） |
| GET | `/api/llm/probe` | 对当前配置的连通性探活 |
| PUT | `/api/llm/config` | 应用运行时配置并落盘（授权下发走这条） |
| DELETE | `/api/llm/config` | 复位到 env 基线（撤销授权走这条） |
| PUT | `/api/llm/stages` | 整表替换阶段级模型/上限覆盖 + 设置图片模型与尺寸 |

### ★ 任务编排 / 版本历史 / 阶段配图

- **整季连跑**：`POST /api/projects/{id}/pipeline/run` 的 body 加 `all_episodes: true`
  （`mode` 按 auto 处理）。按分集顺序对每集跑 auto 全流程，某集必需阶段全过才进下一集；
  任何一集卡住（`blocked/awaiting/error/stopped`）立即停在该集并带 `episodes` 汇总。
  已完成的集/阶段跳过 → 再次调用即断点续跑。事件多出 `series_episode_start {ep,index,total}`，
  结束时 `pipeline_done` 带 `scope:'series'`；停止仍走 `/pipeline/stop`（会掐掉整个 series）。
- **文档版本历史**：每次 `write_doc` 覆盖前，若旧内容非空且不同，自动快照到
  `项目/.cdzl-history/<EP>/<stage>/<YYYYMMDD-HHMMSS-mmm>.md`（每文档保留最近 30 份，隐藏目录不进文件清单）。
  恢复版本本质是「读旧版 → write_doc」，所以当前内容也会先入快照，可反悔。
- **阶段配图（只做图片生成）**：
  - 只在 `image-prompts`（解析 `## IMG-… · 名称` 的 `### 可复制提示词`）与
    `storyboard`（解析 `## SHOT-… · 名称` 的 `### 首帧提示词` / `### 尾帧提示词`）两个阶段出现；
  - 一次生成 3 张候选（3 个并发 `POST /v1/images/generations`，`n=1`；兼容 `b64_json` 与 `url` 两种返回），
    候选存 `.cdzl-images/candidates/<gen_id>/<0..2>.<ext>` + `meta.json`（隐藏目录，不进正式产出）；
  - 点「确认保存」才复制到 `剧集/<EP>/制作成果/images/<条目>_<gen_id>_<n>.<ext>` 并登记
    `.cdzl-images/saved.json`（图库索引）；「重新生成」直接再开一批候选；
  - 配置：`image_model` 走 `PUT /api/llm/stages`（或环境变量 `DRAMA_IMAGE_MODEL`），
    地址与密钥默认沿用 LLM 网关（`DRAMA_IMAGE_BASE_URL` / `DRAMA_IMAGE_API_KEY` / `DRAMA_IMAGE_SIZE` 可覆盖）。
    没配图片模型时界面提示「未配置」，打接口也会明确报 400；
    网关侧需要存在可用的 image 模型渠道并给令牌授权该模型（否则会原样透出 403/404 原因）。
- **阶段级模型/上限**：`PUT /api/llm/stages`
  `{stage_models:{}, stage_max_tokens:{}, image_model, image_size}` 整表替换并落运行时文件；
  传空表 = 清空覆盖回到全局默认。`extract`（逐章拆解）也属于可覆盖阶段。
- **导出全部集**：`POST /api/projects/{id}/export` body `{all_episodes:true}` 逐集导出到 `导出/<EP>/`，
  返回 `{results:[...]}`（单集失败不打断其它集，各自带 error）。

### ★ 原著导入（工坊「原著」页的入口）

两条入口在 sidecar 这边落到同一个地方：原著写到项目根的 `输入/<文件名>`，
章节索引写到 `项目开发/source-analysis/_index.json`（与 short-drama-novel-analyze 的约定一致，
看板与拆解流程照常从这两处读，不另存状态）。导入后索引里多一项 `origin`，
说明这本原著从哪来（`kind: plotpilot | upload`）以及索引由谁建立（`indexer`）。

- **PlotPilot 导入**（`import-plotpilot`）：从 `DRAMA_PLOTPILOT_URL`（默认 `http://127.0.0.1:8005/api/v1`）
  拉章节正文，每章写成 `## 第N章 标题`。章节边界是精确已知的，索引直接按落盘行号生成，
  **不走正则**——正文里只要有一行以「第三章」开头，正则就会把一章劈成两半。
  PlotPilot 后续续写后对同一本再调一次即「同步最新章节」：已有章节的行号不变，已拆的 `ch-N-extract.md` 照旧对得上。
  正文为空的章会被跳过，并在返回的 `warnings` 里列出。
- **外部小说上传**（`upload`）：后端请求体有 100KB 上限，整本书由前端切片逐片转发，
  每片 `{upload_id, name, seq, text, last, confirm?}`，最后一片带 `last=true` 时才落盘并建索引
  （中间分片返回 `{ok, received, chars}`，最后一片返回导入结果）。
  文件在浏览器里先解码（UTF-8 / UTF-16 / GB18030），服务端只收纯文本；分片只放内存，1 小时没传完自动丢弃。
  建索引**优先调用官方 `novel_index.py`**（`DRAMA_SKILLS_HOME/short-drama-novel-analyze/scripts/`），
  官方脚本缺席时才退回内置的同规则实现，并如实记在 `origin.indexer` 里；
  两种规则都认不出章节的书退化为整本一章，不丢内容。
- **换书必须确认**：项目里已有原著时，换成另一本（或上传另一份文件）服务端回 `409`，
  需带 `confirm=true` 重发；同步同一本 PlotPilot 小说不算换书，不需要确认。
  已有的拆解文件不会被删除，但换书后可能对不上新的章节目录。
- 文件名一律清洗（去路径分隔符、路径回溯与非法字符），落点由代码拼出，不接受外部传路径。

NestJS 侧需要同步登记白名单路由（`drama.controller.ts`）：
`GET drama/plotpilot/novels`、`POST drama/projects/:id/source/import-plotpilot`、
`POST drama/projects/:id/source/upload`、`GET drama/scan/:id/original/:seq`、
`POST drama/projects/:id/source/extract`、`GET drama/scan/:id/source/extract`、
`POST drama/projects/:id/source/extract/stop`、`GET drama/scan/:id/source/binding`。
上传路由跳过限流（一本长篇要传一百多片，而限流是每分钟 100 次），审计只记最后一片。

### ★ 工坊项目与 PlotPilot 小说的绑定

从 PlotPilot 导入过原著的项目，就与那本小说绑定（索引的 `origin.novel_id` 记着是哪一本）。
「原著」页头部据此显示小说的写作进度（已写几章 / 目标几章 / 当前阶段），
并在小说续写后提示**新增了几章** —— 新章要点「同步最新章节」才会进到项目里，
之后才能拆解、才能进「原著分析」的素材。不自动同步：同步会改写原著文件，得由创作者点一下。

- `GET scan/:id/source/binding`：`available=true` 时带 `title / author / written / target_chapters /
  stage / autopilot_status / new_chapters / imported_chapters / imported_at`。
- 上传来源的原著不查 PlotPilot（`available=false`）；书在 PlotPilot 里被删了回 `missing=true`；
  连不上 PlotPilot 回 `error`。两种情况页面都如实提示，不影响已导入的原著阅读与拆解。
- 小说清单走 30 秒缓存，前端 60 秒最多刷新一次，页面轮询不压 PlotPilot。

### ★ 逐章拆解（工坊里的 S2）

导入原著之后，「原著」页可以一章一章地拆：产出就是官方 short-drama-novel-analyze 的
`项目开发/source-analysis/chapters/ch-N-extract.md`（N = 索引的 `sequence`），格式与自检规则
照搬官方 `references/chapter-extraction.md`，不另立一套 —— 所以官方技能、看板的
「原著拆解进度」和这里的产出互相认得。

- **后台跑，页面只轮询**：`POST source/extract` 立即返回，拆解在 sidecar 的后台线程里做，
  浏览器关掉也会继续。进度落在项目里的 `.cdzl-extract.json`；文件里写「在跑」而内存里没有时，
  如实报 `interrupted`（服务重启过），下次从断点续。
- **范围**：不传 `from` 时从推进沿之后的第一个未拆章起；`count` 是这一轮最多拆多少章
  （默认 20，`to` 与 `count` 二选一），已拆的章默认跳过，`overwrite=true` 才重拆。
- **格式自检**：首行 `# ch-N <标题>`、情节点四段（类型限七项、第三段含「涉及」、第四段含「功能：」）、
  `## 载体记录` 至少 1 条数据行、五段齐全、篇幅达标。不过就带着问题清单重试 1 次；
  仍不过不落正式文件，草稿存到 `chapters/_failed/`，并记进官方约定的 `_progress.md`。
- **熔断**：连续 3 章调不通模型、或连续 5 章格式不过，整轮停下，不再白烧额度。
- **模型**：按阶段 id `extract` 取（`llm_stage_models["extract"]` / `llm_stage_max_tokens["extract"]`，
  建议上限 4096）。逐章拆解是长活，建议在模型配置里单独给它配一个便宜、长上下文的模型。

### ★ 原著分析读的是逐章提取

「原著分析」（`analyze`）的素材不是原文（一本几百万字塞不进上下文），而是上面拆出来的
`chapters/ch-N-extract.md`：`Project.extract_context()` 把已拆章节的提取拼进提示词，
并在开头向模型交代覆盖范围（全书几章、已拆几章、这次注入哪几章）。

- **零拆解时拦截**：项目里导入了原著却一章没拆时，`can_run(analyze)` 为假，
  点名跑它回 `409` 并说明「先到原著页拆解」。没有导入原著的纯原创项目不受影响。
  依赖之外这类拦截统一走 `Project.block_reason()`，`/api/projects/{id}` 的每个阶段都带 `block_reason`。
- **预算与取样**：提取总量超过 `DRAMA_EXTRACT_BUDGET`（默认 60000 字）时**沿全书均匀取样**、首尾必取，
  而不是只取开头 —— 否则「分集候选」只会覆盖前几十章。
  取样后会在提示词里明确告诉模型「哪些章没有带进来」，不让它把没读到的剧情当成不存在。
- **看得见注入了什么**：`GET /api/projects/{id}/inject/analyze` 与流水线的 `step_start.inject` 带
  `extract_done / extract_total / extract_count / extract_chars / extract_sampled`，工坊「这一步注入」卡片原样显示。

### ★ 用量按项目 / 阶段归账

sidecar 每次调模型都会在请求头里带上 `X-CDZL-Tag: drama:<项目>:<阶段>[:<分集>]`
（项目名与分集名做 percent-encoding，保证请求头里只有 ASCII；逐章拆解记为 `drama:<项目>:extract:ch<N>`）。
模型网关（cdzl-models）读到后清洗并存进用量日志的 `tag` 列，于是「这笔 token 花在哪个项目的哪一步」可以查出来：

- 工坊流水线页右栏「本项目用量」：按阶段列出调用次数、token、失败次数与费用，并有合计；
  跑完一步约 5 秒后自动更新（网关的日志是攒 5 秒批量落库的）。
- 模型管理页「用量归账」页签：按项目 / 按阶段 / 按标签汇总全部工坊项目，可按日期筛选。
- 接口：`GET /api/v1/models/logs/usage/by-tag?app=drama&group=project|stage|tag&project=<项目>&startDate=&endDate=`
  （管理端 JWT 鉴权）；使用日志明细多了 `tag` 字段，并支持 `tag`（精确）/ `tagPrefix`（前缀）筛选。
- **前提是模型的接入地址指向网关**：直连外部模型时网关不知道这些调用，用量页会如实显示「没有记录」。
  没带标签的调用（脚本、外部工具直接调接口）不进归账，但仍记录在使用日志明细里。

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

`llm.py` 走 OpenAI 兼容的 `/chat/completions`，所以**任何** OpenAI 兼容端点都能用；
Anthropic 的 Messages API 也直接支持（`DRAMA_LLM_PROVIDER=anthropic`）。

| 方式 | 配法 | 说明 |
|---|---|---|
| 本地 ollama | `DRAMA_LLM_BASE_URL=http://127.0.0.1:11434/v1` | 默认。`.88` 纯 CPU，14B 约 59 tok/s、8B 约 99 tok/s |
| 云端 API | 改 `DRAMA_LLM_BASE_URL` / `DRAMA_LLM_API_KEY` / `DRAMA_LLM_MODEL` | 更快，但要花钱且内容出本机 |
| 超导智联网关 | `DRAMA_LLM_BASE_URL=http://127.0.0.1:18003/v1` + 网关令牌 | 统一在超导智联里管渠道与令牌（**推荐**） |
| Anthropic | `DRAMA_LLM_PROVIDER=anthropic` + `DRAMA_LLM_BASE_URL=https://api.anthropic.com` | Messages API，`x-api-key` 头 |
| GPU 机器 | 同上，指向 GPU 主机 | `.188`（RTX 3080 20G）上跑 ollama 最快，但该机常年离线 |

`DRAMA_LLM_PROVIDER` 取值：`local`（默认）/ `openai` / `anthropic` / `gateway`。
`gateway` 与 `openai` 协议一致，区别只在于语义（走自家模型网关）。

### ★ 思考型模型会把正文放在 reasoning 字段

qwen3 等模型默认开"思考模式"：`content` 返回**空字符串**，正文全在
`reasoning` / `reasoning_content` 里。客户端只读 `delta.content` 就会拿到一片空白。

`llm.py` 的做法是：流式过程中收集 reasoning 字段；如果整个流结束都没产出过
任何 `content`，就把收集到的 reasoning 作为最终产出（`DRAMA_LLM_FALLBACK_REASONING`
默认开）。混合格式（content 与 reasoning 都有）时只取 content。

另外 ollama 的 `/v1` 端点**不认** `chat_template_kwargs.enable_thinking=false`，
想关思考模式只能换模型或走原生 `/api/chat`。

**压思考强度**：`DRAMA_LLM_REASONING_EFFORT`（或运行时覆盖文件 / `/api/llm/config`
里的 `llm_reasoning_effort`）可设 `none` / `low` / `high` / `xhigh`，留空则不传、走上游默认。
Qwen4 等模型默认 `high`，思考过程会把 `max_tokens` 吃光，正文还没写就 `length` 截断，
此时回退出来的是一段思考独白，拆解/分析的结构自检必挂 —— 对这类模型建议设 `none`。
网关（`/v1`）会把该字段原样透传给上游。

### ★ 必须设 max_tokens

不设上限时 ollama 会无限生成，纯 CPU 上单次生成实测跑到 **297 秒**。
`DRAMA_LLM_MAX_TOKENS` 默认 2048。

模型实测（16 核 CPU，预热后）：
- `qwen3:14b` — 3215 prompt + 200 completion = 57.6s
- `qwen3:8b` — 3215 prompt + 200 completion = 34.4s

### ★ 阶段级模型与输出上限

八个阶段的产出长度差一个量级：剧本一集 3000～8000 字，图片提示词几百字。
全用同一个 `DRAMA_LLM_MAX_TOKENS` 只有两种结果 —— 剧本被截在半句话上，
或者提示词白烧几倍的钱。所以 `stages.py` 给每个阶段写了建议值：

| 阶段 | 建议上限 |
|---|---|
| 原著分析 / 对标拆解 / 故事开发 / 视觉设定 / 图片提示词 / 分镜 / 视频提示词 | 4096 |
| 原著拆解 `extract`（见「逐章拆解」） | 4096 |
| 分集剧本 `write` | 8192 |

取值优先级（`config.max_tokens_for()` / `model_for()`）：

```
运行时覆盖文件（授权下发） > 环境变量 > 阶段建议值 > 全局 DRAMA_LLM_MAX_TOKENS
```

想单独换某一阶段的模型，改环境变量即可（JSON 或 `k=v` 两种写法都认）：

```bash
DRAMA_LLM_STAGE_MODELS={"write":"qwen3:32b","storyboard":"qwen3:32b"}
DRAMA_LLM_STAGE_MAX_TOKENS=write=8192,storyboard=4096
# 可选硬上限：>0 时对最终生效值做 min()，防手抖写出 200000 把费用跑飞
DRAMA_LLM_MAX_TOKENS_CAP=16000
```

运行时覆盖文件同样支持这两个键（`llm_stage_models` / `llm_stage_max_tokens`），
所以「授权下发」可以只给某一阶段换模型，不影响其它阶段。

`GET /api/llm/config` 与流水线快照都会给出**每阶段最终生效**的
`model` / `max_tokens` / `source`。`source` 说明这一阶段的**模型**来自哪一层：
`runtime`（网关授权）/ `env-stage`（环境变量里的阶段覆盖）/ `stage`（阶段自带模型）/
`env`（环境变量里的全局模型）/ `default`（没有配置过，用的是代码默认值）。
前端工坊卡片显示的就是这个值 —— 不是全局默认，免得「为什么这集只出了 800 字」查不明白。

`GET /api/llm/config` 另外给出 `llm_env_keys`（环境变量里设置过的模型配置项）与
`llm_defaults`（仍在用代码默认值的配置项）。服务器上一项模型配置都没写时，
生效的地址、协议、模型、上限全是代码默认值，工坊卡片会逐项标「默认」。

### ★ 运行时覆盖（授权下发的落点）

`DRAMA_LLM_RUNTIME_FILE` 指向一个 JSON 文件，内容形如：

```json
{
  "llm_base_url": "http://127.0.0.1:18003/v1",
  "llm_api_key": "sk-xxxx",
  "llm_model": "cdzl-local",
  "llm_provider": "gateway",
  "llm_max_tokens": 2048,
  "llm_stage_models": { "write": "cdzl-large" },
  "llm_stage_max_tokens": { "write": 8192 },
  "updated_at": "2026-11-30T12:00:00+08:00"
}
```

sidecar 启动时读它覆盖 env 基线（`GET /api/llm/config` 返回的 `llm_source`
会变成 `runtime`）。超导智联的一键授权就是通过 `PUT /api/llm/config` 写这个文件，
写完**立刻生效，不用重启服务**。

文件权限 0600；`DELETE /api/llm/config` 会删除该文件并复位到 env 基线。

## 授权下发（cdzl-grant）

短剧工坊是**授权下发代理**的一个目标（`drama-workshop`，api 模式）。
用户在超导智联里创建令牌后，选「授权应用 → 短剧工坊」，
代理会调本 sidecar 的 `PUT /api/llm/config` 热更新，无需手动改任何配置文件。

详见 `cdzl-grant/README.md`。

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
    ├── stages.py          # 8 个阶段与依赖状态机（含各阶段建议输出上限）
    ├── pipeline.py        # 流水线编排（逐步确认 / 一键跑本集 / 停止）
    ├── scan.py            # 看板扫描（只读）
    ├── llm.py             # OpenAI 兼容客户端（按阶段取模型与上限）
    ├── skills.py          # 技能发现
    ├── export.py          # 交付打包
    └── web/index.html     # sidecar 自带的极简页面
```

`skills/` 不在仓库里：那是 drama-skills 官方技能包，单独装在
`/home/samson/cdzl-drama/skills`（`DRAMA_SKILLS_HOME`）。
