"""阶段定义与状态机。

一条铁律：阶段推进不靠模型自觉，靠门禁。没过的阶段，下一步按钮是灰的。

阶段图沿用 drama-skills 官方，并在文本向加强中补两步：
    原著分析 ─┐
    对标拆解 ─┴→ 开发 → 剧本 → 视觉设定 → 导演定调 → {图片提示词, 分镜} → 视频提示词 → 成片审查
"""

from dataclasses import dataclass, field
from typing import List, Optional


@dataclass
class Stage:
    id: str
    name: str
    skill: str            # drama-skills 里的技能目录名（本仓库新增 skill 也放在同一 SKILLS_HOME）
    doc: str              # 产出文档文件名（中文，必须与官方校验脚本一致）
    deps: List[str]       # 上游阶段
    # 书级共享产物（如「原著分析」→ 项目开发/source-analysis/analysis.md）：
    # 不是某一集的东西，所有集共用一份；doc 仍保留旧文件名做兼容/展示。
    book_rel: Optional[str] = None
    optional: bool = False
    min_chars: int = 400
    # 文档必须包含的小标题关键词（结构门禁，宁松不严，免得挡住正常产出）
    required_sections: List[str] = field(default_factory=list)
    # 需要按结构标题计数的阶段（如剧本场景）要求的最少条目数
    min_entries: int = 0
    # 条目 ID 前缀固定时用 entry_prefix（如 SHOT-）；ID 含集号等可变前缀时用
    # entry_pattern 正则（如剧本场景 `## EP001-SC001 内 · 地点 · 时间`）。
    # 门禁不能拿「场景」这种自然语言关键词做子串匹配——技能规定的标题格式
    # 里根本没有这两个字，合规产出会被误拦。
    entry_prefix: Optional[str] = None
    entry_pattern: Optional[str] = None
    entry_hint: str = ""
    hint: str = ""
    # 这一阶段的输出上限与模型。留空就走全局默认（DRAMA_LLM_MAX_TOKENS / DRAMA_LLM_MODEL）。
    # 为什么按阶段给：中文一集剧本/分镜/导演定调动辄 4000～8000 字，用全局 2048 或旧版
    # 4096 会被截在中间；现在统一给中文产出留足余量（上限只是天花板，模型写完会自己停，
    # 不会再靠小上限逼它「灌水」）。撞上限时 pipeline 会明确报截断、绝不落半截稿。
    max_tokens: Optional[int] = None
    model: Optional[str] = None
    # 优先注入 references 的文件名（按此顺序优先占用提示词参考预算）。
    refs: List[str] = field(default_factory=list)
    # 本阶段的参考预算（字符）。默认 12000 与历史行为一致；点名参考合计超预算的
    # 阶段（write / director）必须调高，否则排在后面的点名文件会被整份丢掉——
    # 这是批1 吸收剧作工艺时暴露的既有缺陷：write 的 anti-AI、director 的
    # director-lenses 长期落在 12000 预算之外。
    refs_budget: int = 12000
    # 本阶段额外注入的技能正文。一个阶段只能有一个主 skill，但漫剧专用的
    # 画风/资产卡/人物列/判分规则要跟着对应阶段一起进提示词——不加这个字段，
    # 新建的技能永远不会被流水线读到，只能给人看。
    extra_skills: List[str] = field(default_factory=list)


STAGES: List[Stage] = [
    Stage(
        id="analyze",
        name="原著分析",
        skill="short-drama-novel-analyze",
        doc="原著分析.md",
        # 书级共享：原著是整本书的，拆解结果也是整本书的；每集重复生成一份
        # 既浪费 token，又会让各集的分集候选互相矛盾。旧项目 EP 目录里的
        # 原著分析.md 仍可读（见 Project.read_doc 的兼容回退）。
        book_rel="项目开发/source-analysis/analysis.md",
        deps=[],
        optional=True,
        min_chars=600,
        required_sections=["分集"],
        hint="读「原著」页已拆章节的逐章提取，给出改编价值判定与分集候选；"
             "导入过原著的项目要先拆解至少开头几章。没有原著可跳过。",
        max_tokens=12288,
    ),
    Stage(
        id="breakdown",
        name="对标拆解",
        skill="short-drama-breakdown",
        doc="对标拆解.md",
        # 书级共享：对标剧的节奏测量是整部剧参照，所有集共用一份（与官方技能
        # 「项目开发/对标拆解.md」位置一致）；旧集目录里的同名文件 read_doc 会回退读取。
        book_rel="项目开发/对标拆解.md",
        deps=[],
        optional=True,
        min_chars=400,
        hint="有对标爆款素材（字幕/文本放入项目「输入/对标/」或「对标/」目录）时自动先拆，"
             "分析其集长、镜长、开场与集尾节奏；无对标素材时自动跳过。",
        max_tokens=12288,
    ),
    Stage(
        id="develop",
        name="故事开发",
        skill="short-drama-develop",
        doc="分集大纲.md",
        deps=["analyze", "breakdown"],   # 任一存在即可推进
        min_chars=600,
        required_sections=["分集"],
        hint="产出本集分集大纲；滚动规划当前已拆原文能支撑的集区间（首集建图 / 补拆后延展时在文末附 "
             "本批分集地图 JSONL 区块：集 ↔ 原著章节区间 + 钩子/爽点，门禁通过后系统才写入 "
             "项目开发/source-analysis/episode-map.jsonl 并经官方 check-map 门禁）。",
        # 除分集大纲正文外，建图/滚动延展时还要在文末输出本批分集地图 JSONL；
        # 滚动批次限制集数上限，单次输出量可控，12288–16384 余量充足。
        max_tokens=16384,
        refs=["structure-models.md", "style-fit-index.md"],
    ),
    Stage(
        id="write",
        name="分集剧本",
        skill="short-drama-write",
        doc="剧本.md",
        deps=["develop"],
        min_chars=800,
        min_entries=1,
        entry_pattern=r"^#{2,4}[ \t]+(?:[A-Za-z0-9]+-)*EP\d+-SC\d+(?=[\s·]|$)",
        entry_hint="每个场景以 `## EP001-SC001 内 · 地点 · 时间` 开头，至少写 1 场",
        hint="可拍剧本：场景标题、动作、对白、钩子，够片场直接用。参考钩子/断章公式与对白去 AI 味清单。",
        max_tokens=16384,
        # 顺序＝注入优先级。批1 吸收的剧作工艺排最前：预算内能带进
        # 场景工艺 + 两份既有参考；其余仍入库备查，装不下的由 refs_dropped 报出。
        refs=[
            "sw-scene-craft.md",
            "cliffhanger-formulas.md",
            "dialogue-doctor-anti-ai.md",
            "sw-scene-craft-reference.md",
            "sw-dialogue.md",
            "sw-story-structure.md",
            "sw-premise-theme.md",
            "sw-character-conflict.md",
            "sw-workflow-terms.md",
        ],
        refs_budget=50000,
    ),
    Stage(
        id="assets",
        name="视觉设定",
        skill="short-drama-assets",
        doc="视觉设定.md",
        deps=["write"],
        min_chars=600,
        required_sections=["角色"],
        hint="人物造型、场景机位、道具状态，以及跨镜连戏锁的固定短语。",
        max_tokens=12288,
        extra_skills=["short-drama-manga-style", "short-drama-asset-reference"],
    ),
    Stage(
        id="image-prompts",
        name="图片提示词",
        skill="short-drama-image-prompts",
        doc="图片提示词.md",
        deps=["assets"],
        min_chars=200,
        min_entries=3,
        entry_prefix="IMG-",
        hint=(
            "角色/场景/道具参考图与状态变体提示词，每条带 IMG-* 编号。"
            "跨集已有成图且外观未变时写 `- 沿用图片：已确认图片路径` 自动复用不重出；"
            "新条目写 `- 设定：人物「…」` 关联视觉设定；变体图可写 `- 基准图：IMG-…` 自动垫本体设定图。"
        ),
        # 线上成稿已到 2 万字节（约 8 千字），12288 余量偏紧，给到 16384。
        max_tokens=16384,
        extra_skills=["short-drama-asset-reference"],
    ),
    Stage(
        id="director",
        name="导演定调",
        skill="short-drama-director",
        doc="导演定调.md",
        deps=["write", "assets"],
        min_chars=600,
        required_sections=["导演定调", "节奏规划"],
        hint="按项目导演风格（brief.director_style）完成导演定调 → 节奏规划 → 剧本微调建议；"
             "输出七项视听决策、母题意象、分场节奏波浪与分镜策略（不逐一写分镜表）。",
        # 导演定调要写七项视听决策、分场节奏表、剧本微调建议与分镜策略，
        # 中文成稿常 5000～8000 字（线上实测旧稿 13.6KB，近期 20KB），4096 必然写半截被截断；
        # 12288 对长稿也偏紧，给到 16384。
        max_tokens=16384,
        refs=["director-playbook.md", "director-lenses.md", "scene-criteria.md"],
        # director-lenses.md 有 14.9KB，旧的 12000 预算装不下，长期被整份丢掉
        refs_budget=25000,
    ),
    Stage(
        id="storyboard",
        name="分镜与首帧",
        skill="short-drama-storyboard",
        doc="分镜.md",
        deps=["director", "write", "assets"],
        min_chars=600,
        min_entries=3,
        entry_prefix="SHOT-",
        hint=(
            "严格按 format-spec.md 的机读格式逐镜落稿，只输出一份分镜正文："
            "每镜一个二级标题 `## SHOT-EP001-001 · 名称`，标题下写 `- 字段：值` 列表，"
            "【严禁写成 Markdown 大表格】（不要九列/十列宽表，也不要两列表格），首帧提示词也不要塞进表格列。"
            "每镜字段按此顺序写全：`- 来源：`（填剧本真实场次 ID，如 EP001-SC001，每场均须有镜头覆盖）、"
            "`- 时长：`（只写 5s/8s/10s/15s/20s/30s）、"
            "`- 认领节拍：`（按顺序把 节拍.json 里的 B 编号全部恰好认领一遍、不重不漏，可写区间如 B01-B03，行内只放 B 编号和连接符）、"
            "`- 人物：`（本镜在场角色名，无人物写 无）、`- 景别/机位：`、`- 起点：`、`- 动作：`、`- 终点：`、"
            "`- 声音：`（点明谁说台词及语气语速，同框无台词角色注明嘴唇闭合不开口）、`- 目的：`、"
            "`- 出场设定：`（按 format-spec.md 语法列首帧实际入画的人物/造型/地点/道具，名称须与《视觉设定.md》逐字一致，无条目写 无）、"
            "`- 输入参考图：无（待补参考图：首帧出图后回填）`（不要编造 IMG- 编号、PLAN- 编号或图片文件路径）；"
            "随后紧跟 `### 首帧提示词` 小节，小节内只放顶格以 `> ` 开头的简体中文提示词引用行（定格本镜起点瞬间画面），不加备注或分隔线。"
            "时长口径（重要）：5/8/10/15/20/30s 是 AI 单次生成镜头（SHOT）的时长档位，不是最终剪辑切点；"
            "若导演定调写了 1.2~3s 快切或 22~26 镜，把这些快切节奏写进 SHOT 内部的子动作与声音节奏里，"
            "顶层 SHOT 数量按单集目标时长控制（例如 60s 目标排 9～12 个顶层 SHOT），各镜档位之和必须落在目标时长 ±10% 内（60s 即 54~66s）；"
            "在全片 50%～83% 位置（峰值段）安排恰好一个 15s 镜头，不要写 20s 或 30s。"
            "表演写微动作与声线节奏（不写空泛情绪词）。"
        ),
        # 100s 单集通常 12～18 个镜头，每镜字段列表 + 首帧提示词，中文实测 1.3 万字
        # （15s 长镜头多时更长），12288 已出现线上截断；再留一倍余量，仍受全局 max_tokens_cap 保护。
        max_tokens=24576,
        # format-spec.md 是机读字段与参考图/出场设定语法的唯一标准出处，必须进上下文。
        refs=["format-spec.md", "shot-fields.md", "cinematic-lexicon.md"],
        refs_budget=22000,
        # 打戏走专用方法（构思先于画面、五阶尺度、五维交替）；
        # 不再挂 short-drama-shot-people（它要求输出十列大表格，与 export.parse / format-spec.md 的机读格式冲突）。
        extra_skills=["short-drama-combat"],
    ),
    Stage(
        id="video-prompts",
        name="视频提示词",
        skill="short-drama-video-prompts",
        doc="视频提示词.md",
        deps=["storyboard", "image-prompts"],
        min_chars=500,
        min_entries=3,
        entry_prefix="MOTION-",
        hint="逐镜写成视频模型能吃的提示词，含运镜、动作推进与参考图绑定；"
             "`- 时长：` 必须与对应 SHOT 的时长完全相等且在档位内；"
             "只写 MOTION / GROUP 视频条目，不要附 MUSIC-* 配乐条目（全剧配乐统一在项目级《配乐方案.md》）。"
             "表演用面部微动作+手部小动作+声线语速表现，不用空泛情绪词；说话人编号全集固定，"
             "台词标签外写说话人与语气，同框无台词角色必须写明嘴唇保持闭合。",
        # 与分镜一一对应（每个 SHOT 一条 MOTION + 长提示词），体量与分镜同量级甚至更大
        # （线上实测 2.4 万字），与分镜同样留足预算，避免写到最后一个镜头被截断。
        max_tokens=24576,
        # format-spec.md 给出 MOTION 必填字段（分镜编号/时长/生成方式/可复制提示词）的精确写法；
        # 配乐标签词表 music-tags.md 归书级「全剧配乐」（music）阶段专用，不再挤占视频提示词预算。
        refs=["format-spec.md", "feed-gate.md"],
        refs_budget=16000,
        extra_skills=[],
    ),
    Stage(
        id="review",
        name="成片审查",
        skill="short-drama-review",
        doc="审查报告.md",
        deps=["video-prompts"],
        min_chars=200,
        required_sections=["结论"],
        hint="独立审查剧本、分镜、视频提示词与视觉设定：按 merged-review-checklist 输出"
             "结论（APPROVE / APPROVE_WITH_NOTES / PROVISIONAL / REVISE）与问题单"
             "（## <Blocker|Major|Minor|Note> · REV-<编号> · <标题>，逐行位置/证据/影响/修改要求/规则）。",
        max_tokens=12288,
        refs=["merged-review-checklist.md", "continuity-ledger.md"],
        extra_skills=["short-drama-qa-rubric"],
    ),
    # 全剧配乐：贯穿整部剧的声音资产，不是某一集的东西。
    # 书级共享落在 项目开发/配乐方案.md；optional=True 且不在 pipeline.plan 白名单内，
    # 自动跑本集/整季不会把它排进去，只由用户在「全剧音乐」页主动生成或点名运行。
    Stage(
        id="music",
        name="全剧配乐",
        skill="short-drama-music",
        doc="配乐方案.md",
        book_rel="项目开发/配乐方案.md",
        deps=[],
        optional=True,
        min_chars=400,
        required_sections=["音乐总纲"],
        min_entries=4,
        entry_prefix="MUSIC-",
        entry_hint="每个全剧曲库条目以 `## MUSIC-01 · <曲名>` 开头（编号不带集号），至少 4 首",
        hint="为整部剧设计统一的音乐总纲与曲库（主题曲/角色主题/情绪配乐/插曲/转场音乐），"
             "所有分集共用这一份；只产出简体中文配乐提示词文本，不写 MOTION 条目。",
        max_tokens=16384,
        refs=["music-tags.md"],
        refs_budget=12000,
        extra_skills=[],
    ),
    # 配乐落位：把全剧曲库映射到本集分镜区间（集级《配乐落位.md》，CUE-* 条目）。
    # 与 music 同为可选阶段：不进 pipeline.plan/_pick 的自动推进，只由用户点名运行；
    # deps 含 music 但 deps_satisfied 跳过 optional 依赖——曲库缺失不锁死阶段，
    # 由 context_for 给出「先生成曲库」提示、check 在曲库缺失时降级不冤枉落位单。
    Stage(
        id="music-cue",
        name="配乐落位",
        skill="short-drama-music-cue",
        doc="配乐落位.md",
        deps=["storyboard", "music"],
        optional=True,
        min_chars=200,
        required_sections=["配乐落位"],
        min_entries=1,
        entry_prefix="CUE-",
        entry_hint="每条落位以 `## CUE-EP001-001 · <名称>` 开头（编号带 EP、全角中点带名称），至少 1 条",
        hint="把全剧曲库的 MUSIC-* 按系统预排落到本集 SHOT-* 区间：写清镜头区间、时长（区间和）、"
             "曲目、进出淡变、强度与触发理由；不写新曲、不改分镜。",
        max_tokens=16384,
        refs=[],
        refs_budget=8000,
        extra_skills=[],
    ),
]

BY_ID = {s.id: s for s in STAGES}

FINAL_STAGE = "review"

# 逐章拆解（原著页「拆解本章 / 继续拆解」）。它不进 STAGES：STAGES 是「集 × 阶段」矩阵的行，
# 拆解是整本书的事，不属于任何一集；单独定义是为了让模型 / 输出上限能按阶段 id `extract`
# 单独配置（llm_stage_models / llm_stage_max_tokens），和在「模型配置」里被列出来。
EXTRACT_STAGE = Stage(
    id="extract",
    name="原著拆解",
    skill="short-drama-novel-analyze",
    doc="ch-N-extract.md",
    deps=[],
    # 一章正文 + 提取结果中文量不小，4096 容易写到一半被截断；线上典型单章提取
    # 约 1.9k tokens，遇到内容多的章节能到 4.2k，提到 12288 给长章留足余量。
    max_tokens=12288,
    hint="按官方逐章提取格式，一章一份 ch-N-extract.md；拆解结果供「原著分析」取用。",
)


# 全书汇总（原著页「生成全书汇总」）。同样不进 STAGES：它属于整本书，不是某一集。
# 对应官方 short-drama-novel-analyze 的 S1 改编价值快评与 S3–S5（剧情单元与爽点 /
# 人物与世界观 / 改编取舍与分集候选），一次汇总所有已拆章节，产出落在
# 项目开发/source-analysis/ 下，供「原著分析」与「故事开发」直接读取。
BOOK_STAGE = Stage(
    id="source-book",
    name="全书汇总",
    skill="short-drama-novel-analyze",
    doc="story-units.md",
    deps=[],
    # reduce 一次要同时吐出 story-units / characters / world / adaptation-value
    # 四份文档，整本书汇总时篇幅远大于单集文档，12288 容易在第四份写半截；
    # 给到 24576（模型 1M 上下文，输入预算不受影响）。
    max_tokens=24576,
    hint="把已拆章节按 10–20 章分段汇总，再合并成全书产物：剧情单元与爽点、人物、"
         "世界观、改编取舍与分集候选（episode-candidates.jsonl）。",
)


def deps_satisfied(stage: Stage, passed: set) -> bool:
    """依赖判定：只认必需依赖，可选阶段（原著分析 / 对标拆解）不做也能往下走。

    为什么不再要求「可选依赖至少通过一个」：optional 的含义就是可以跳过。
    原来那版会让纯原创项目（既不拆原著也不拆对标）永远卡在第 3 步，
    而这两个阶段本来就是「有素材才做」。
    """
    return all(d in passed for d in stage.deps if not BY_ID[d].optional)


def stage_states(
    passed: set,
    docs: dict,
    analyze_required: bool = False,
    breakdown_required: bool = False,
) -> dict:
    """给前端算每个阶段该显示什么状态。

    analyze_required：项目导入过原著且已拆≥1 章时为 True。这时「原著分析」
    是故事开发的前置（拆解产物只有它会读），不能再按可选依赖放行。
    breakdown_required：项目里存在对标素材时为 True。这时「对标拆解」同样是
    故事开发的前置；无对标素材时仍按可选阶段跳过，不卡纯原创项目。
    """
    out = {}
    for s in STAGES:
        if s.id in passed:
            status = "passed"
        elif not deps_satisfied(s, passed) or (
            analyze_required and s.id == "develop" and "analyze" not in passed
        ) or (
            breakdown_required and s.id == "develop" and "breakdown" not in passed
        ):
            # 依赖没满足就是锁死，哪怕脚手架已经预建了骨架文档。
            # 顺序判断必须优先于"文件是否存在"：否则第 3 步锁着、第 4 步却显示草稿，
            # 用户会以为流程可以乱走，前端导轨上的顺序约束也就失效了。
            status = "locked"
        elif docs.get(s.doc):
            status = "draft"
        else:
            status = "ready"
        out[s.id] = status
    return out


def entry_stage(skill: str) -> Optional[Stage]:
    for s in STAGES:
        if s.skill == skill:
            return s
    return None
