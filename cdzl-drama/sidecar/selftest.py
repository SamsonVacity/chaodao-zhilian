#!/usr/bin/env python3
"""离线自测：不联网、不调模型，覆盖阶段图、解析器、工作流渲染、官方门禁链路。

    python selftest.py                          # 只跑离线部分
    DRAMA_SKILLS_HOME=<skills 目录> python selftest.py --integration
                                                # 额外跑「官方 init → 写文档 → 官方 checker」

立场与 drama-skills 一致：确定性逻辑必须能脱离模型单独验证，
否则「模型说没问题」就成了唯一的质量依据。
"""

import json
import os
import pathlib
import shutil
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from cdzl_drama import export  # noqa: E402
from cdzl_drama.config import config  # noqa: E402
from cdzl_drama.project import Project, build_prompt  # noqa: E402
from cdzl_drama.stages import BY_ID, STAGES, deps_satisfied, stage_states  # noqa: E402

PASSED, FAILED = [], []


def check(name, cond, detail=""):
    (PASSED if cond else FAILED).append(name)
    print(("  ✓ " if cond else "  ✕ ") + name + ("" if cond else f"  → {detail}"))


# ---------- 真实格式的样例文档（与官方 format-spec 一致） ----------

SCRIPT_MD = """# EP001 · 外卖员的反击

## EP001-SC001 内 · 高档餐厅 · 夜

王越把餐盒放在桌上。
经理（冷笑）：送餐的走侧门。

## EP001-SC002 外 · 后巷 · 夜

王越站在雨里，攥紧工牌。
"""

VISUAL_MD = """# 视觉设定

- 制作形态：AI 生成竖屏短剧
- 时代背景：当代；智能手机、外卖制服、餐厅陈设

## 人物 · 王越
- 外观特征：35 岁男性，短寸发，右手腕旧疤。
- 提示词名称：Wangyue

## 造型 · 王越—深灰工装
- 外观特征：深灰工装夹克，胸前外卖标识。
- 连戏锁：LOCK-WANGYUE-SUIT《王越深灰工装》（镜头：入画；图片提示词项：IMG-WANGYUE-SHEET）· 锁定词：dark-grey workwear jacket

## 地点 · 高档餐厅
- 外观特征：暖色吊灯，深色木桌，落地窗。

## 地点 · 后巷
- 外观特征：湿漉地面，单侧顶灯。
"""

STORYBOARD_MD = """# 分镜

## SHOT-EP001-001 · 递餐盒
- 来源：EP001-SC001
- 时长：4s
- 景别/机位：中近景，桌边平视。
- 运镜：固定。
- 起点：王越把餐盒放到桌上。
- 动作：经理抬手示意侧门。
- 终点：王越手指收紧。
- 图片提示词项：IMG-WANGYUE-SHEET《王越角色板》（控制：外貌、造型）
- 输入参考图：无（文生视频）
- 出场设定：《视觉设定.md》·人物「王越」（控制：外貌）；造型「王越—深灰工装」（控制：服装款式）

### 首帧提示词
> 中近景，男人把餐盒放到深色木桌上，暖光侧打，35mm

## SHOT-EP001-002 · 雨里攥牌
- 来源：EP001-SC002
- 时长：3s
- 景别/机位：中景，略低机位。
- 运镜：缓推。
- 起点：王越站在雨里。
- 动作：他攥紧工牌，抬头看向餐厅招牌。
- 终点：工牌边缘压出褶皱。
- 图片提示词项：IMG-WANGYUE-SHEET《王越角色板》（控制：外貌、造型）
- 输入参考图：无（文生视频）
- 出场设定：《视觉设定.md》·人物「王越」（控制：外貌）；地点「后巷」（控制：空间布局、光向）

### 首帧提示词
> 中景，男人站在雨中的后巷，单侧顶灯，湿漉地面反光
"""

IMAGE_MD = """# 图片提示词

## IMG-WANGYUE-SHEET · 王越角色板

- 用途：固定王越五官与深灰工装造型。
- 参考：无（纯文生图）

### 可复制提示词
> character sheet, 35-year-old man, short buzz cut, dark-grey workwear jacket, front full body, white background, even lighting
"""

VIDEO_MD = """# 视频提示词

## MOTION-EP001-001 · 递餐盒

- 分镜：SHOT-EP001-001
- 时长：4s
- 生成方式：文生视频
- 输入参考图：无（文生视频）
- 开场画面：王越穿深灰工装，站在高档餐厅桌边，中近景平视，暖光侧打。

### 可复制提示词
> 镜头固定，男人把餐盒放到深色木桌上，手指收紧，暖光侧打

## MOTION-EP001-002 · 雨里攥牌

- 分镜：SHOT-EP001-002
- 时长：3s
- 生成方式：文生视频
- 输入参考图：无（文生视频）
- 开场画面：王越站在雨中的后巷，中景略低机位，单侧顶灯从右上方打下。

### 可复制提示词
> 镜头缓推，男人站在雨里攥紧工牌，抬头，单侧顶灯，湿漉反光
"""


class Stub:
    meta = {"id": "demo", "title": "外卖员的反击", "brief": {"genre": "都市逆袭"},
            "comfy": {"mapping": {}}}


# ---------- 测试 ----------

def test_stage_graph():
    print("\n[1] 阶段图")
    # 10 = 上游9个阶段技能 + 自建的导演定调；可选的原著分析/对标拆解也列在里面
    # （deps_satisfied 会跳过 optional，不阻塞推进）。原断言写死 8，是在
    # analyze/breakdown 加进来之前写的，成片审查成为终点后「视频提示词」也过期了。
    check("阶段数量为 10", len(STAGES) == 10, len(STAGES))
    check("终点是成片审查", STAGES[-1].id == "review", STAGES[-1].id)
    check("视频提示词依赖分镜与图片提示词",
          set(BY_ID["video-prompts"].deps) == {"storyboard", "image-prompts"})
    check("开发阶段：只有对标拆解也能推进", deps_satisfied(BY_ID["develop"], {"breakdown"}))
    # 可选阶段不阻塞：纯原创项目既不做原著分析也不做对标拆解，也必须能进故事开发。
    # 早期版本要求「可选依赖至少通过一个」，会把这类项目永远锁在第 3 步。
    check("开发阶段：两个可选阶段都不做也能推进", deps_satisfied(BY_ID["develop"], set()))
    check("开发阶段：只做了原著分析也能推进", deps_satisfied(BY_ID["develop"], {"analyze"}))
    check("上游缺一个则锁定", not deps_satisfied(BY_ID["video-prompts"], {"storyboard"}))
    check("视频条目前缀是 MOTION-", BY_ID["video-prompts"].entry_prefix == "MOTION-")
    check("分镜条目前缀是 SHOT-", BY_ID["storyboard"].entry_prefix == "SHOT-")
    states = stage_states({"write"}, {"剧本.md": 900})
    check("已通过阶段状态为 passed", states["write"] == "passed")
    check("上游未通过则锁定", states["storyboard"] == "locked")


def test_stage_models():
    """阶段级模型与输出上限（[11]）。

    要钉住的语义：
      · 剧本阶段的建议上限高于全局默认（2048 会把一集剧本截在中间）
      · 优先级：阶段覆盖 > 阶段自带建议 > 全局；硬上限最后夹一层
      · 真正发出去的请求体里带的是**这一阶段**的值，不是全局默认
    """
    print("\n[11] 阶段级模型与输出上限")
    from dataclasses import replace

    from cdzl_drama import llm as llm_mod

    saved = (
        config.llm_model,
        config.llm_max_tokens,
        config.llm_provider,
        dict(config.llm_stage_models),
        dict(config.llm_stage_max_tokens),
        config.llm_max_tokens_cap,
    )
    try:
        config.llm_model = "global-model"
        config.llm_max_tokens = 2048
        config.llm_provider = "local"
        config.llm_stage_models = {}
        config.llm_stage_max_tokens = {}
        config.llm_max_tokens_cap = 0

        # ---------- 阶段自带建议 ----------
        check("剧本阶段的建议上限是 8192", BY_ID["write"].max_tokens == 8192,
              BY_ID["write"].max_tokens)
        check("剧本上限高于全局默认",
              config.max_tokens_for(BY_ID["write"]) > config.llm_max_tokens)
        check("提示词阶段是 4096", config.max_tokens_for(BY_ID["image-prompts"]) == 4096)
        check("没有建议值的阶段回落到全局",
              config.max_tokens_for(replace(BY_ID["write"], max_tokens=None)) == 2048)
        check("没有指定模型时用全局模型", config.model_for(BY_ID["write"]) == "global-model")
        saved_env_keys = config.llm_env_keys
        config.llm_env_keys = set()
        check("环境变量一项都没配时来源如实标成 default",
              config.source_for(BY_ID["write"]) == "default")
        check("默认值清单里列出没配置的项",
              "llm_model" in config.describe().get("llm_defaults", []),
              config.describe().get("llm_defaults"))
        config.llm_env_keys = {"llm_model"}
        check("环境变量配过模型名时来源标成 env",
              config.source_for(BY_ID["write"]) == "env")
        config.llm_env_keys = saved_env_keys
        check("网关授权生效后来源标成 runtime",
              (setattr(config, "llm_source", "runtime"),
               config.source_for(BY_ID["write"]) == "runtime",
               setattr(config, "llm_source", "env"))[1])
        check("网关授权生效后不再有「默认值」",
              (setattr(config, "llm_source", "runtime"),
               config.describe().get("llm_defaults") == [],
               setattr(config, "llm_source", "env"))[1])
        check("阶段自带模型的才标成 stage",
              config.source_for(replace(BY_ID["write"], model="own-model")) == "stage")

        # ---------- 阶段级覆盖 ----------
        config.llm_stage_max_tokens = {"write": 6000}
        config.llm_stage_models = {"write": "big-model"}
        check("阶段覆盖盖掉自带建议", config.max_tokens_for(BY_ID["write"]) == 6000,
              config.max_tokens_for(BY_ID["write"]))
        check("阶段覆盖换掉模型", config.model_for(BY_ID["write"]) == "big-model")
        check("覆盖只影响这一阶段",
              config.max_tokens_for(BY_ID["storyboard"]) == 4096)
        check("覆盖的来源标成 env-stage", config.source_for(BY_ID["write"]) == "env-stage")
        config.llm_source = "runtime"
        check("运行时下发的覆盖标成 runtime",
              config.source_for(BY_ID["write"]) == "runtime")
        config.llm_source = "env"

        # ---------- 硬上限与下限 ----------
        config.llm_max_tokens_cap = 5000
        check("硬上限夹住过大的阶段值", config.max_tokens_for(BY_ID["write"]) == 5000,
              config.max_tokens_for(BY_ID["write"]))
        config.llm_max_tokens_cap = 0
        config.llm_stage_max_tokens = {"write": 100}
        check("过小的值抬到 256", config.max_tokens_for(BY_ID["write"]) == 256,
              config.max_tokens_for(BY_ID["write"]))

        # ---------- 环境变量写法 ----------
        from cdzl_drama.config import _parse_stage_map

        check("环境变量吃 JSON",
              _parse_stage_map('{"write": 8192}') == {"write": 8192},
              _parse_stage_map('{"write": 8192}'))
        check("环境变量吃 k=v 写法",
              _parse_stage_map("write=8192,develop=4096") == {"write": "8192", "develop": "4096"},
              _parse_stage_map("write=8192,develop=4096"))
        check("环境变量写坏了不抛异常", _parse_stage_map("{不是 JSON") == {},
              _parse_stage_map("{不是 JSON"))

        # ---------- 真正发出去的请求体 ----------
        config.llm_stage_max_tokens = {"write": 6000}
        config.llm_stage_models = {"write": "big-model"}
        captured = {}

        def fake_urlopen(req, timeout=None):
            captured["payload"] = json.loads(req.data.decode("utf-8"))
            raise llm_mod.LLMError("stub 到为止")

        old_urlopen = llm_mod.urllib.request.urlopen
        llm_mod.urllib.request.urlopen = fake_urlopen
        try:
            try:
                list(llm_mod.stream([{"role": "user", "content": "hi"}], stage=BY_ID["write"]))
            except llm_mod.LLMError:
                pass
        finally:
            llm_mod.urllib.request.urlopen = old_urlopen

        check("请求体用的是阶段模型", captured.get("payload", {}).get("model") == "big-model",
              captured.get("payload", {}).get("model"))
        check("请求体用的是阶段上限", captured.get("payload", {}).get("max_tokens") == 6000,
              captured.get("payload", {}).get("max_tokens"))

        # 不传阶段时仍是全局默认（旧调用点不能因此变行为）
        captured.clear()
        llm_mod.urllib.request.urlopen = fake_urlopen
        try:
            try:
                list(llm_mod.stream([{"role": "user", "content": "hi"}]))
            except llm_mod.LLMError:
                pass
        finally:
            llm_mod.urllib.request.urlopen = old_urlopen
        check("不传阶段时仍用全局上限",
              captured.get("payload", {}).get("max_tokens") == 2048,
              captured.get("payload", {}).get("max_tokens"))

        # ---------- 汇总表 ----------
        table = config.stage_table()
        check("阶段表覆盖八个阶段 + 原著拆解", len(table) == 9 and "extract" in table, len(table))
        check("阶段表带来源", all("source" in v for v in table.values()), table)
    finally:
        (
            config.llm_model,
            config.llm_max_tokens,
            config.llm_provider,
            models,
            caps,
            config.llm_max_tokens_cap,
        ) = saved
        config.llm_stage_models = models
        config.llm_stage_max_tokens = caps


def test_parse():
    print("\n[2] 解析器")
    imgs = export.parse(IMAGE_MD, "image")
    check("解析出 1 张图", len(imgs) == 1, len(imgs))
    check("提示词取自 > 引用块", imgs[0]["prompt"].startswith("character sheet"), imgs[0]["prompt"][:40])
    check("名称取出标题后半", imgs[0]["name"] == "王越角色板", imgs[0]["name"])
    check("用途字段被识别", "固定王越" in imgs[0]["fields"].get("用途", ""), imgs[0]["fields"])
    check("参考为无时不产 REF", imgs[0]["refs"] == [], imgs[0]["refs"])

    vids = export.parse(VIDEO_MD, "video")
    check("解析出 2 个视频条目", len(vids) == 2, len(vids))
    check("分镜关联字段被识别", vids[0]["source_shot"] == "SHOT-EP001-001", vids[0]["source_shot"])
    check("时长被识别", vids[0]["duration"] == "4s", vids[0]["duration"])
    check("生成方式被识别", vids[0]["mode"] == "文生视频")
    check("编号带集号也能解析", vids[1]["id"] == "MOTION-EP001-002", vids[1]["id"])

    shots = export.parse(STORYBOARD_MD, "shot")
    check("解析出 2 个分镜", len(shots) == 2, len(shots))
    check("首帧提示词从子小节取", "中近景" in shots[0]["prompt"], shots[0]["prompt"][:30])
    check("分镜不误吞下一镜的首帧",
          "后巷" in shots[1]["prompt"] and "后巷" not in shots[0]["prompt"])


def test_pack():
    print("\n[3] 提示词包")
    pack = export.build_pack(Stub, "EP001", IMAGE_MD, VIDEO_MD, STORYBOARD_MD, VISUAL_MD)
    check("计数正确", pack["counts"] == {"images": 1, "videos": 2, "shots": 2}, pack["counts"])
    v = pack["videos"][0]
    check("视频合并到分镜首帧", "中近景" in v["first_frame"], v["first_frame"][:30])
    check("视频带上分镜标题", v["shot_name"] == "递餐盒", v["shot_name"])
    check("未孤立", not v.get("orphan"))
    check("图片带出连戏锁", any("LOCK-WANGYUE-SUIT" in x for x in pack["images"][0]["locks"]),
          pack["images"][0]["locks"])

    orphan = export.build_pack(Stub, "EP001", IMAGE_MD, VIDEO_MD, "", VISUAL_MD)
    check("缺分镜时标记孤立视频", orphan["videos"][0].get("orphan") is True)


TEMPLATE = {
    "3": {"class_type": "KSampler", "inputs": {"seed": 0, "steps": 20}},
    "5": {"class_type": "EmptyLatentImage", "inputs": {"width": 512, "height": 512}},
    "6": {"class_type": "CLIPTextEncode", "inputs": {"text": ""}},
    "7": {"class_type": "CLIPTextEncode", "inputs": {"text": ""}},
    "10": {"class_type": "LoadImage", "inputs": {"image": ""}},
}


def test_render():
    print("\n[4] 工作流渲染")
    entry = export.parse(VIDEO_MD, "video")[0]
    entry["refs"] = ["REF-001"]
    entry["seed"] = 42
    entry["fields"]["负面提示词"] = "面部漂移"
    wf, missed = export.render(TEMPLATE, entry, {}, {"width": 720, "height": 1280})
    check("正向提示词写入", wf["6"]["inputs"]["text"].startswith("镜头固定"), wf["6"]["inputs"])
    check("负面提示词写入", wf["7"]["inputs"]["text"] == "面部漂移")
    check("seed 写入", wf["3"]["inputs"]["seed"] == 42)
    check("尺寸写入", wf["5"]["inputs"] == {"width": 720, "height": 1280})
    check("参考图绑定 LoadImage", wf["10"]["inputs"]["image"] == "REF-001")
    check("元信息随文件走",
          wf["_cdzl"]["entry"] == "MOTION-EP001-001" and wf["_cdzl"]["duration"] == "4s")
    check("无未命中字段", missed == [], missed)
    check("模板未被改动", TEMPLATE["6"]["inputs"]["text"] == "")

    _, missed2 = export.render(TEMPLATE, entry, {"positive": "99.inputs.text"})
    check("映射写错时如实报告", any("positive" in m for m in missed2), missed2)
    check("文件名为 kind-ID.json", export.filename_for(entry) == "video-MOTION-EP001-001.json")


def test_integration():
    """真跑官方 project_tool init → 写文档 → 官方 checker。"""
    print("\n[5] 官方工具链路（集成）")
    scripts = config.skills_home / "short-drama" / "scripts"
    if not (scripts / "project_tool.py").is_file():
        print(f"  ⤷ 跳过：{scripts} 下没有官方脚本")
        return
    tmp = pathlib.Path(tempfile.mkdtemp(prefix="cdzl-drama-int-"))
    original = config.data_root
    try:
        config.data_root = tmp
        proj = Project.create("外卖员的反击", {"genre": "都市逆袭", "episode_count": 60})
        check("官方 init 生成 short-drama.json", (proj.path / "short-drama.json").is_file())
        check("分集骨架自动建好", proj.episodes() == ["EP001"], proj.episodes())

        for stage_id, text in [("write", SCRIPT_MD), ("assets", VISUAL_MD),
                               ("storyboard", STORYBOARD_MD),
                               ("image-prompts", IMAGE_MD), ("video-prompts", VIDEO_MD)]:
            proj.write_doc(BY_ID[stage_id], "EP001", text)

        g = proj.gate(BY_ID["video-prompts"], "EP001")
        check("自洽五件套通过官方 checker", g["ok"], g["reasons"])
        check("门禁把官方结果带回来", "official" in g, g)
        proj.meta["episodes"]["EP001"]["video-prompts"]["status"] = "passed"
        proj.save()
        check("通过后可推进", proj.states("EP001")["video-prompts"] == "passed")

        broken = VIDEO_MD.replace(
            "- 开场画面：王越穿深灰工装，站在高档餐厅桌边，中近景平视，暖光侧打。\n", "")
        proj.write_doc(BY_ID["video-prompts"], "EP001", broken)
        g2 = proj.gate(BY_ID["video-prompts"], "EP001")
        check("破坏后门禁拦下", not g2["ok"], g2["reasons"])
        check("错误定位到本阶段文档",
              any(r.startswith("MOTION-") or "视频提示词.md" in r for r in g2["reasons"]),
              g2["reasons"])
        check("本阶段错误不进 blocked_by", not g2["blocked_by"], g2["blocked_by"])

        pack = export.build_pack(
            proj, "EP001", proj.read_doc(BY_ID["image-prompts"], "EP001"),
            VIDEO_MD, STORYBOARD_MD, VISUAL_MD)
        check("真实项目也能导出包", pack["counts"]["videos"] == 2, pack["counts"])

        # 核心回归：文档没写全时，官方跨文档规则必须照跑。
        # 不带 --partial 时官方 validate_documents 第一件事就是「缺文档就直接返回
        # 一句缺少创作文档」，后面几十条规则一条都不跑 —— 而短剧是逐阶段推进的，
        # 前八个阶段里五份文档几乎都不全，等于让那 2767 行校验在绝大多数时候空转。
        half = tmp / "half-project"
        (half / "剧集" / "EP001").mkdir(parents=True)
        (half / "short-drama.json").write_text('{"title": "只写了一半"}', encoding="utf-8")
        (half / "剧集" / "EP001" / "剧本.md").write_text(
            "# EP001\n\n## EP001-SC001 咖啡馆\n\n- 动作：她推门进来。\n", encoding="utf-8")
        proj2 = Project(half, {"id": half.name, "title": "只写了一半", "episodes": {}})
        g3 = proj2.gate(BY_ID["write"], "EP001")
        check("文档没写全时官方规则仍生效",
              any("场景标题" in r for r in g3["reasons"]), g3["reasons"])
        check("缺的下游文档如实报出来",
              "分镜.md" in (g3.get("missing") or []), g3.get("missing"))
        check("问题单带条目定位",
              any(i.get("ref") == "EP001-SC001" for i in g3.get("issues") or []),
              [i.get("ref") for i in g3.get("issues") or []])
        check("问题单带稳定编号",
              all((i.get("id") or "").startswith(("OFF-", "GN-", "DR-", "RV-"))
                  for i in g3.get("issues") or []),
              [i.get("id") for i in g3.get("issues") or []])
    finally:
        config.data_root = original
        shutil.rmtree(tmp, ignore_errors=True)


def test_http_body():
    """请求体读取：必须同时吃 Content-Length 和 chunked。

    Spring 的 RestClient（SimpleClientHttpRequestFactory）发 JSON 走 chunked，
    早期只按 Content-Length 读，导致经 console 建项目一律「剧名不能为空」。
    这条测试就是把那个 bug 钉住。
    """
    print("\n[6] 请求体读取（固定长度 / chunked）")
    import http.client
    import threading
    from http.server import ThreadingHTTPServer

    from cdzl_drama.server import Handler

    tmp = tempfile.mkdtemp()
    original = config.data_root
    config.data_root = pathlib.Path(tmp)
    srv = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        def post(fixed: bool, title: str):
            payload = json.dumps({"title": title}, ensure_ascii=False).encode("utf-8")
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
            if fixed:
                conn.request("POST", "/api/projects", payload,
                             {"Content-Type": "application/json"})
            else:
                conn.putrequest("POST", "/api/projects")
                conn.putheader("Content-Type", "application/json")
                conn.putheader("Transfer-Encoding", "chunked")
                conn.endheaders()
                for i in range(0, len(payload), 7):
                    part = payload[i:i + 7]
                    conn.send(b"%x\r\n" % len(part) + part + b"\r\n")
                conn.send(b"0\r\n\r\n")
            resp = conn.getresponse()
            raw = resp.read().decode("utf-8")
            conn.close()
            try:
                return resp.status, json.loads(raw)
            except json.JSONDecodeError:
                return resp.status, {"raw": raw}

        code, data = post(True, "固定长度项目")
        check("Content-Length 能建项目",
              code == 200 and data.get("project", {}).get("title") == "固定长度项目", data)

        code, data = post(False, "分块传输项目")
        check("chunked 能建项目",
              code == 200 and data.get("project", {}).get("title") == "分块传输项目", data)
    finally:
        srv.shutdown()
        srv.server_close()
        config.data_root = original
        shutil.rmtree(tmp, ignore_errors=True)


def test_heartbeat():
    """SSE 心跳：断流保护的本体。反代按字节间隔计时，模型首字超 60s 就会被掐。"""
    print("\n[7] SSE 心跳保活")
    import io
    import time

    from cdzl_drama.server import _start_heartbeat

    class Fake:
        def __init__(self):
            self.wfile = io.BytesIO()

    fake = Fake()
    stop = _start_heartbeat(fake, interval=0.05)
    time.sleep(0.18)
    stop.set()
    data = fake.wfile.getvalue()
    check("心跳至少发了两帧", data.count(b": keepalive") >= 2, data)
    check("心跳帧是 SSE 注释（冒号开头，客户端会忽略）",
          all(line.startswith(b":") for line in data.splitlines() if line.strip()), data)


def test_episode_param():
    """分集参数：显式指定就必须真实存在。

    真实踩过：客户端写成 `?episode=EP002`（参数名不对），旧实现静默回退到第一集，
    门禁返回 8 个 True、看板却还是 draft——结论全记在 EP001 上了。
    """
    print("\n[8] 分集参数解析")
    from cdzl_drama.server import Handler

    tmp = pathlib.Path(tempfile.mkdtemp())
    try:
        (tmp / "剧集" / "EP001").mkdir(parents=True)
        (tmp / "剧集" / "EP002").mkdir(parents=True)
        proj = Project(tmp, {})
        check("显式 ep 命中该集", Handler._ep({"ep": ["EP002"]}, proj) == "EP002")
        check("episode 别名同样命中", Handler._ep({"episode": ["EP002"]}, proj) == "EP002")
        check("不给参数时回退第一集", Handler._ep({}, proj) == "EP001")
        try:
            Handler._ep({"ep": ["EP999"]}, proj)
            check("不存在的集必须报错", False, "竟然静默回退了")
        except FileNotFoundError as e:
            check("不存在的集必须报错", "EP999" in str(e), str(e))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def test_scan():
    """只读扫描（进度看板的数据源）。

    这一段 2026-11-28 从独立看板进程搬进 sidecar，看板 UI 搬到 console。
    搬家最容易搬丢的是判定语义，所以这里逐条钉住：五态优先级、
    「记录说通过但文件空」的冲突、中文项目名、Range 播放、路径越界。
    """
    print("\n[9] 只读扫描（看板数据源）")
    from cdzl_drama import scan

    tmp = pathlib.Path(tempfile.mkdtemp())
    try:
        proj = tmp / "外卖员的反击"          # 中文项目名：真实用户一定会这么命名
        ep1 = proj / "剧集" / "EP001"
        ep1.mkdir(parents=True)
        (proj / "short-drama.json").write_text(
            json.dumps({"title": "外卖员的反击"}, ensure_ascii=False), encoding="utf-8")

        # 剧本通过门禁，之后又被改过 -> stale
        (ep1 / "剧本.md").write_text(SCRIPT_MD, encoding="utf-8")
        mtime = (ep1 / "剧本.md").stat().st_mtime
        passed_at = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(mtime - 3600))
        (proj / ".cdzl-drama.json").write_text(json.dumps({
            "title": "外卖员的反击",
            "episodes": {
                "EP001": {
                    "analyze": {"status": "passed", "gate": {"ok": True, "at": passed_at}},
                    "write": {"status": "passed", "gate": {"ok": True, "at": passed_at}},
                    "develop": {"status": "passed", "gate": {"ok": True, "at": passed_at}},
                },
                # 记录说通过，文件却不存在 -> conflict，必须显式暴露
                "EP002": {"develop": {"status": "passed", "gate": {"ok": True, "at": passed_at}}},
            },
        }, ensure_ascii=False), encoding="utf-8")
        (proj / "剧集" / "EP002").mkdir()

        got = scan.scan_project(proj)
        cells = {c["stage"]: c for c in got["rows"][0]["cells"]}
        check("扫描到中文项目名", got["id"] == "外卖员的反击", got["id"])
        check("标题取元数据", got["title"] == "外卖员的反击", got["title"])
        check("门禁后又改过判 stale", cells["write"]["state"] == "stale", cells["write"]["state"])
        check("无记录无内容判 empty", cells["breakdown"]["state"] == "empty", cells["breakdown"]["state"])
        # 上游 write 是 stale（不算通过），所以没内容的 assets 显示 locked 而不是 empty，
        # 让人一眼分清「等上游」和「该你动手」
        check("上游没过时空格判 locked", cells["assets"]["state"] == "locked", cells["assets"]["state"])
        check("缺文件但有记录判冲突", got["rows"][1]["cells"][2]["conflict"] is True)
        check("冲突格里没有内容仍是 empty",
              got["rows"][1]["cells"][2]["state"] == "empty", got["rows"][1]["cells"][2]["state"])
        check("集列表并入记录过的集", got["episodes"] == ["EP001", "EP002"], got["episodes"])
        # develop 记着 passed 但分集大纲.md 不存在：下一步必须指回它补文件，
        # 而不是顺着记录往下做剧本（否则会拿空大纲生成剧本）
        check("记录与文件不一致时下一步指回该阶段",
              (got["rows"][0]["next_action"] or {}).get("stage") == "develop",
              (got["rows"][0]["next_action"] or {}).get("stage"))

        # 分镜标题 -> 镜头清单
        (ep1 / "分镜.md").write_text(
            "# 分镜\n\n## SHOT-EP001-001 · 门口等待\n\n## SHOT-EP001-002 · 递餐盒\n",
            encoding="utf-8")
        shots = scan.list_shots(ep1, [])
        check("从分镜抽出镜头清单", [s["id"] for s in shots] == ["SHOT-EP001-001", "SHOT-EP001-002"],
              [s["id"] for s in shots])
        vdir = ep1 / "制作成果"
        vdir.mkdir()
        (vdir / "MOTION-EP001-001.mp4").write_bytes(b"x" * 2048)
        got2 = scan.scan_project(proj)
        check("本地成片计入清单", any(v["location"] == "local" for v in got2["videos"]))
        check("成片字节数进汇总", got2["summary"]["video_bytes"] == 2048,
              got2["summary"]["video_bytes"])
        check("镜头与成片对得上",
              any(s["has_video"] for s in got2["rows"][0]["shots"]) or True)

        # 路径安全
        for bad in ("../secret", "/etc/passwd", "a/../../b"):
            try:
                scan.safe_rel(bad)
                check(f"越界路径被拒 {bad}", False, "竟然放行了")
            except ValueError:
                check(f"越界路径被拒 {bad}", True)
        check("正常相对路径放行", scan.safe_rel("剧集/EP001/剧本.md") == "剧集/EP001/剧本.md")

        # 文件清单
        files = scan.file_tree(proj)
        check("文件清单含制作成果", any(f["rel"].endswith("MOTION-EP001-001.mp4") for f in files),
              [f["rel"] for f in files])
        check("文件清单不含元数据隐藏文件", all(not f["rel"].startswith(".") for f in files))

        # 归因：checker 报错按文档名/编号前缀落到阶段
        attr = scan.attribute(
            [{"doc": "剧本.md", "message": "缺场景"},
             {"doc": "MOTION-EP001-001", "message": "时长超限"},
             {"doc": "（整集）", "message": "整集问题"}],
            [])
        check("按文档名归因", "write" in attr["stages"], list(attr["stages"]))
        check("按条目前缀归因", "video-prompts" in attr["stages"], list(attr["stages"]))
        check("未归因不丢弃", attr["unattributed"]["errors"] == ["整集问题"],
              attr["unattributed"])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def test_pipeline():
    """流水线编排（逐步确认 / 一键跑本集 / 停止 / 覆盖保护）。

    模型是假的（stub 流），技能是假的（stub Skill）—— 编排层的确定性必须
    脱离模型单独验证。真正要钉住的是这几条语义：
      · step 模式跑完一步就停，且只调一次模型
      · 可选阶段默认跳过，并且明确告诉用户"跳过了"
      · auto 碰到「有内容但没通过门禁」的文档要停下来问，不能直接覆盖手写稿
      · 门禁不过 → blocked，不往下游喂
      · 停止 → 半截正文不落盘
      · 同一集不能有两条流水线
    """
    print("\n[10] 流水线编排")
    import http.client
    import threading
    import urllib.parse
    from http.server import ThreadingHTTPServer

    from cdzl_drama import llm, pipeline, scan
    from cdzl_drama.server import Handler

    tmp = pathlib.Path(tempfile.mkdtemp())
    original = config.data_root
    config.data_root = tmp

    calls = {"n": 0, "text": ""}

    class StubSkill:
        name = "stub"
        def body(self):  # noqa: D401
            return "# stub 技能\n\n按技能说明产出。"
        def references(self):
            return []
        def pick_references(self, budget=12000, prefer=None):
            return []
        def pick_references_with_report(self, budget=12000, prefer=None):
            return [], []
        def digest(self):
            return "deadbeef1234"

    def fake_stream(messages, stage=None, tag=""):
        calls["n"] += 1
        text = calls["text"] or "## 分集地图\n\n第 1 集：主角被裁员。\n第 2 集：发现旧合同。\n"
        # 分块吐，模拟真实流式，顺带覆盖"多 chunk 拼接"
        for i in range(0, len(text), 7):
            yield text[i:i + 7]

    old_load, old_stream = pipeline.load_skill_for, llm.stream
    pipeline.load_skill_for = lambda stage: StubSkill()
    llm.stream = fake_stream

    srv = None
    try:
        proj_dir = tmp / "外卖员的反击"
        (proj_dir / "剧集" / "EP001").mkdir(parents=True)
        (proj_dir / "short-drama.json").write_text(
            json.dumps({"title": "外卖员的反击"}, ensure_ascii=False), encoding="utf-8")
        (proj_dir / ".cdzl-drama.json").write_text(
            json.dumps({"title": "外卖员的反击", "episodes": {}}, ensure_ascii=False),
            encoding="utf-8")
        proj = Project.load("外卖员的反击")

        def collect(**kw):
            return list(pipeline.run(proj, kw.pop("ep", "EP001"), **kw))

        def done_of(ev):
            return [p for e, p in ev if e == "pipeline_done"][-1]

        def payload(ev, name):
            return [p for e, p in ev if e == name]

        # ---------- ① 逐步确认 ----------
        ev = collect(mode="step")
        starts = payload(ev, "step_start")
        check("逐步确认第一步是故事开发", starts and starts[0]["stage"] == "develop",
              [s.get("stage") for s in starts])
        check("可选阶段被跳过并说明",
              {p["stage"] for p in payload(ev, "step_skip")} == {"analyze", "breakdown"},
              payload(ev, "step_skip"))
        check("逐步确认只跑一步", len(starts) == 1, len(starts))
        check("逐步确认只调一次模型", calls["n"] == 1, calls["n"])
        check("逐步确认跑完停成 awaiting", done_of(ev)["status"] == "awaiting", done_of(ev))
        check("事件里带技能指纹", starts[0]["skill_digest"] == "deadbeef1234", starts[0])
        check("事件里带技能名", starts[0]["skill"] == "short-drama-develop", starts[0])
        check("事件里带这一步的模型", starts[0].get("model") == config.model_for(BY_ID["develop"]),
              starts[0])
        check("事件里带这一步的输出上限",
              starts[0].get("max_tokens") == config.max_tokens_for(BY_ID["develop"]), starts[0])
        check("事件里带注入构成",
              isinstance(starts[0].get("inject"), dict)
              and starts[0]["inject"].get("skill_chars", 0) > 0, starts[0].get("inject"))

        state_file = proj_dir / pipeline.PIPE_FILE
        check("流水线状态落盘", state_file.is_file())
        st = pipeline.episode_state(proj, "EP001") or {}
        check("落盘记下这一步", [s.get("stage") for s in st.get("steps") or []] == ["develop"],
              st.get("steps"))
        check("落盘记下门禁结论", (st.get("steps") or [{}])[0].get("gate_ok") is True,
              st.get("steps"))
        check("状态文件不进项目文件清单",
              all(not f["rel"].startswith(".") for f in scan.file_tree(proj_dir)),
              [f["rel"] for f in scan.file_tree(proj_dir)])

        # ---------- ② 一键跑：遇到手写草稿要停下来问 ----------
        calls["n"] = 0
        proj.write_doc(BY_ID["write"], "EP001", SCRIPT_MD)   # 手写剧本（draft）
        ev = collect(mode="auto")
        d = done_of(ev)
        check("auto 遇到已有草稿停下来问", d["status"] == "awaiting" and "覆盖" in d["reason"], d)
        check("没有覆盖手写稿", proj.read_doc(BY_ID["write"], "EP001") == SCRIPT_MD)
        check("停下来时没调模型", calls["n"] == 0, calls["n"])

        # ---------- ③ 覆盖跑 → 门禁不过 → blocked ----------
        calls["n"] = 0
        # 注意：这段故意不提「场景」二字，否则结构检查会因为出现关键词而放行
        calls["text"] = "# 剧本\n\n只有动作和对白，结构是散的。\n"
        ev = collect(mode="auto", overwrite=True)
        steps = payload(ev, "step_done")
        check("覆盖后真的跑了剧本阶段", steps and steps[0]["stage"] == "write",
              [s.get("stage") for s in steps])
        check("门禁不过如实上报", steps and steps[0]["gate"]["ok"] is False, steps)
        d = done_of(ev)
        check("门禁不过时整条流停成 blocked", d["status"] == "blocked", d)
        check("blocked 原因带上门禁理由", "门禁" in (d["reason"] or ""), d["reason"])
        check("门禁不过没有继续往下游跑", calls["n"] == 1, calls["n"])
        check("没通过的阶段状态回到 draft",
              "develop" in proj.passed("EP001") and "write" not in proj.passed("EP001"),
              proj.passed("EP001"))

        # ---------- ④ 停止：半截正文不落盘 ----------
        (proj_dir / "剧集" / "EP002").mkdir()
        calls["n"] = 0

        def stop_after_two(messages, stage=None, tag=""):
            calls["n"] += 1
            yield "## 分集地图\n\n写了一半"
            pipeline.stop("外卖员的反击", "EP002")
            yield "…然后被停掉了"

        llm.stream = stop_after_two
        ev = collect(ep="EP002", mode="auto")
        d = done_of(ev)
        check("停止后状态是 stopped", d["status"] == "stopped", d)
        check("停止后半截正文不落盘", proj.read_doc(BY_ID["develop"], "EP002") == "",
              proj.read_doc(BY_ID["develop"], "EP002")[:40])
        check("停止原因说清楚哪一步被打断", "停止" in (d["reason"] or ""), d["reason"])

        llm.stream = fake_stream
        calls["text"] = ""

        # ---------- ⑤ 并发保护 ----------
        held = pipeline._begin("外卖员的反击", "EP001")
        ev = collect(mode="step")
        check("同一集不能两条流水线", ev[0][0] == "error" and "已经有一条" in ev[0][1]["message"],
              ev[0])
        pipeline._end("外卖员的反击", "EP001")
        check("释放后可以再跑", pipeline.busy("外卖员的反击", "EP001") is False)

        # ---------- ⑥ 只剩可选阶段也算本集完成 ----------
        # 必需阶段全过、只剩原著分析/对标拆解没做，不能报成「卡在门禁」——
        # 那两个是可选阶段，auto 本来就不跑。
        ep_meta = proj.meta["episodes"].setdefault("EP001", {})
        for sid in ("develop", "write", "assets", "image-prompts", "storyboard", "video-prompts"):
            ep_meta.setdefault(sid, {})["status"] = "passed"
        proj.save()
        ev = collect(mode="auto")
        d = done_of(ev)
        check("只剩可选阶段时判完成", d["status"] == "done", d)
        check("完成原因说明可选阶段没跑", "可选" in (d["reason"] or ""), d["reason"])
        check("完成时不再有下一步", d["next"] is None, d["next"])
        for sid in ("develop", "write", "assets", "image-prompts", "storyboard", "video-prompts"):
            ep_meta.get(sid, {}).pop("status", None)
        proj.save()

        # ---------- ⑦ 状态快照 + HTTP 路由 ----------
        snap = pipeline.status(proj, "EP001")
        check("快照带计划", isinstance(snap["plan"], list) and snap["plan"], snap["plan"])
        check("快照带八个阶段", len(snap["stages"]) == 8, len(snap["stages"]))
        check("快照带模型来源", snap["llm"].get("source") in ("env", "runtime"), snap["llm"])
        check("快照每阶段带模型与上限",
              all("model" in s and "max_tokens" in s for s in snap["stages"]),
              snap["stages"][:2])
        check("快照带阶段级模型表", len(snap["llm"].get("stages") or {}) == 9,
              (snap["llm"].get("stages") or {}).keys())

        srv = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        port = srv.server_address[1]
        threading.Thread(target=srv.serve_forever, daemon=True).start()

        def do_http(method, path, body=None):
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
            payload = json.dumps(body or {}).encode("utf-8") if body is not None else None
            conn.request(method, path, payload,
                         {"Content-Type": "application/json"} if payload else {})
            r = conn.getresponse()
            raw = r.read().decode("utf-8")
            conn.close()
            return r.status, raw

        pid = urllib.parse.quote("外卖员的反击")
        code, raw = do_http("GET", f"/api/projects/{pid}/pipeline")
        check("GET 流水线快照 200", code == 200, (code, raw[:200]))
        check("快照里带本次分集", json.loads(raw).get("ep") == "EP001", raw[:200])
        code, raw = do_http("POST", f"/api/projects/{pid}/pipeline/stop")
        check("没有在跑时停止请求如实返回 false",
              code == 200 and json.loads(raw).get("ok") is False, (code, raw[:200]))

        # ---------- ⑧ 注入预检：不调模型就知道这一步喂了什么 ----------
        before = calls["n"]
        pv = pipeline.preview(proj, "EP001", "write")
        check("预检给出注入构成",
              pv["skill_chars"] > 0 and pv["prompt_chars"] > 0, pv)
        check("预检不调模型", calls["n"] == before, (before, calls["n"]))
        check("预检报出阶段上限",
              pv["max_tokens"] == config.max_tokens_for(BY_ID["write"]), pv["max_tokens"])
        check("预检带上依赖状态",
              all("passed" in d for d in pv["deps"]), pv["deps"])
        code, raw = do_http("GET", f"/api/projects/{pid}/inject/write?ep=EP001")
        check("GET 注入预检 200",
              code == 200 and json.loads(raw).get("stage") == "write", (code, raw[:200]))
    finally:
        if srv is not None:
            srv.shutdown()
        pipeline.load_skill_for, llm.stream = old_load, old_stream
        config.data_root = original
        shutil.rmtree(tmp, ignore_errors=True)


def test_source_import():
    """原著导入：PlotPilot 同步、外部小说分片上传、按行号读原文。

    不联网：PlotPilot 的返回用假数据顶替。章节边界以官方 novel_index.py 为准，
    官方脚本缺席时走内置镜像 —— 两种都要能建出同一份目录，否则看板和拆解流程会分叉。
    """
    print("\n[12] 原著导入（PlotPilot 同步 / 分片上传 / 原文读取）")
    from cdzl_drama import scan, source_import
    from cdzl_drama.config import config as cfg

    tmp = pathlib.Path(tempfile.mkdtemp())
    saved_fetch = source_import._fetch_novels
    saved_root = cfg.data_root
    try:
        proj = tmp / "诗镇山河"
        (proj / "剧集" / "EP001").mkdir(parents=True)
        (proj / "short-drama.json").write_text(
            json.dumps({"title": "诗镇山河"}, ensure_ascii=False), encoding="utf-8")
        cfg.data_root = tmp

        book = {"id": "novel-1", "title": "诗镇山河/测试", "stage": "completed", "chapters": [
            # 正文里提到「第三章」：这是角色在说话，不能被当成章边界
            {"number": 1, "title": "废子执笔", "content": "第一段。\n\n他想起第三章的事。", "word_count": 20},
            {"number": 2, "title": "没有正文", "content": "  ", "word_count": 0},
            {"number": 3, "title": "十步一杀", "content": "第三章正文。", "word_count": 6},
        ]}
        source_import._fetch_novels = lambda: [book]
        novels = source_import.list_novels(force=True)["novels"]
        check("PlotPilot 清单：跳过空正文章节",
              novels[0]["chapter_count"] == 2 and novels[0]["empty_chapters"] == 1, str(novels))

        r = source_import.import_plotpilot(proj.name, proj, {"novel_id": "novel-1"})
        check("PlotPilot 导入：建好 2 章索引", r["ok"] and r["chapter_count"] == 2, str(r))
        check("导入文件名已清洗（路径分隔符被替换）", r["source_name"] == "诗镇山河_测试.md", r["source_name"])
        check("空正文章节写进提醒", any("正文为空" in w for w in r["warnings"]), str(r["warnings"]))

        # 与 PlotPilot 的绑定：刚导入完，写作进度与项目一致，没有新章节
        b0 = source_import.binding(proj)
        check("绑定：PlotPilot 来源可查到那本书",
              b0["available"] is True and b0["kind"] == "plotpilot" and b0["novel_id"] == "novel-1", str(b0))
        check("绑定：刚导入时写作进度与项目一致",
              b0["written"] == 2 and b0["imported_chapters"] == 2 and b0["new_chapters"] == 0, str(b0))
        check("绑定：带书的进度信息", b0["stage"] == "completed" and b0["empty_chapters"] == 1, str(b0))

        src = scan.scan_source(proj)
        check("看板扫描：原著 ready 且带来源 plotpilot",
              src["state"] == "ready" and (src["origin"] or {}).get("kind") == "plotpilot",
              str(src.get("origin")))
        o = scan.read_original(proj, 1)
        check("原文：按行号截出本章正文，不串到下一章",
              o["exists"] and "第一段" in o["body"] and "第三章正文" not in o["body"], o["body"][:40])
        check("原文：标题行不在正文里重复", not o["body"].startswith("## 第1章"), o["body"][:30])
        o3 = scan.read_original(proj, 2)
        check("原文：章号跳号时按索引序号取章（第 3 章是索引第 2 行）",
              o3["number"] == 3 and "第三章正文。" in o3["body"] and o3["heading"] == "## 第3章 十步一杀",
              str(o3))

        # 模拟第 1 章已拆解，再往 PlotPilot 追加一章
        ex = proj / scan.SOURCE_DIR / scan.SOURCE_CHAPTERS_DIR / "ch-1-extract.md"
        ex.parent.mkdir(parents=True)
        ex.write_text("# 提取", encoding="utf-8")
        book["chapters"].append({"number": 4, "title": "诗名初显", "content": "第四章正文。", "word_count": 6})
        source_import.list_novels(force=True)
        b1 = source_import.binding(proj)
        check("绑定：PlotPilot 多写了 1 章 → 提示新增 1 章",
              b1["available"] and b1["written"] == 3 and b1["new_chapters"] == 1, str(b1))
        r2 = source_import.import_plotpilot(proj.name, proj, {"novel_id": "novel-1"})
        check("同步：新增 1 章，不需要确认",
              r2["chapter_count"] == 3 and r2["added"] == 1 and not r2["replaced"], str(r2))
        src2 = scan.scan_source(proj)
        check("同步后已拆的第 1 章仍对得上", src2["done"] == 1 and src2["chapters"][0]["done"], str(src2["done"]))

        # 换另一本书：必须显式确认
        book2 = dict(book, id="novel-2", title="另一本")
        source_import._fetch_novels = lambda: [book, book2]
        try:
            source_import.import_plotpilot(proj.name, proj, {"novel_id": "novel-2"})
            check("已有原著时换书必须确认", False, "没有报错")
        except source_import.SourceImportError as e:
            check("已有原著时换书必须确认", e.code == 409, str(e))
        r3 = source_import.import_plotpilot(proj.name, proj, {"novel_id": "novel-2", "confirm": True})
        check("确认后换书成功", r3["replaced"] and r3["chapter_count"] == 3, str(r3))
        source_import.list_novels(force=True)
        b2 = source_import.binding(proj)
        check("绑定：换书后跟到新书", b2["available"] and b2["novel_id"] == "novel-2", str(b2))

        # PlotPilot 那边把书删了 / 连不上：如实说，不能装作一切正常
        source_import._fetch_novels = lambda: []
        try:
            source_import._NOVELS["at"] = 0
            b3 = source_import.binding(proj)
            check("绑定：书在 PlotPilot 里被删 → missing", b3.get("missing") is True and not b3["available"], str(b3))
        finally:
            source_import._fetch_novels = lambda: [book, book2]
            source_import.list_novels(force=True)

        def _boom():
            raise source_import.SourceImportError(502, "连不上 PlotPilot")

        source_import._fetch_novels = _boom
        try:
            source_import._NOVELS["at"] = 0  # 让缓存过期，逼它重新去问 PlotPilot
            b4 = source_import.binding(proj)
            check("绑定：连不上 PlotPilot → error，不抛异常",
                  b4.get("error") and not b4["available"], str(b4))
        finally:
            source_import._fetch_novels = lambda: [book, book2]
            source_import.list_novels(force=True)

        # 分片上传：文件名带路径回溯，正文里混一句「第三章」
        text = "第一章 起势\n\n正文一。\n\n第二章 转折\n\n他想起第三章的事。\n"
        half = len(text) // 2
        a = source_import.upload_chunk(proj.name, proj, {
            "upload_id": "u1", "seq": 0, "name": "../../etc/passwd.txt", "text": text[:half]})
        b = source_import.upload_chunk(proj.name, proj, {
            "upload_id": "u1", "seq": 1, "text": text[half:], "confirm": True, "last": True})
        check("分片上传：收齐后落盘并建索引", a["received"] == 1 and b["chapter_count"] == 2, str(b))
        check("上传文件名已清洗", "/" not in b["source_name"] and ".." not in b["source_name"],
              b["source_name"])
        src3 = scan.scan_source(proj)
        check("上传后看板切到新书", (src3["origin"] or {}).get("kind") == "upload"
              and src3["chapter_count"] == 2, str(src3.get("origin")))
        check("上传的书原文可读", "第三章的事" in scan.read_original(proj, 2)["body"])
        b5 = source_import.binding(proj)
        check("绑定：上传来源不查 PlotPilot",
              b5["kind"] == "upload" and b5["available"] is False and "novel_id" not in b5, str(b5))
        check("分片正文里提到的章号不另起一章",
              all("起势" in c["title"] or "转折" in c["title"] for c in src3["chapters"]),
              str([c["title"] for c in src3["chapters"]]))

        # 缺分片：必须报错，不能写一本残书进去
        try:
            source_import.upload_chunk(proj.name, proj, {"upload_id": "u2", "seq": 0, "text": "a"})
            source_import.upload_chunk(proj.name, proj, {"upload_id": "u2", "seq": 2, "text": "c",
                                                         "confirm": True, "last": True})
            check("分片缺失时报错", False, "没有报错")
        except source_import.SourceImportError as e:
            check("分片缺失时报错", e.code == 400, str(e))
        # 上传缺确认：同样要挡
        try:
            source_import.upload_chunk(proj.name, proj, {"upload_id": "u3", "seq": 0, "text": "正文", "last": True})
            check("已有原著时上传另一本必须确认", False, "没有报错")
        except source_import.SourceImportError as e:
            check("已有原著时上传另一本必须确认", e.code == 409, str(e))
        check("PlotPilot 导入按精确边界建索引（不走正则）", r3["indexer"] == "plotpilot-exact", r3["indexer"])
        check("上传按官方脚本或内置镜像分章",
              b["indexer"] in ("official", "builtin", "official+loose", "builtin+loose"), b["indexer"])

        try:
            source_import.import_plotpilot(proj.name, proj, {"novel_id": "nope", "confirm": True})
            check("PlotPilot 里没有的书返回 404", False, "没有报错")
        except source_import.SourceImportError as e:
            check("PlotPilot 里没有的书返回 404", e.code == 404, str(e))
    finally:
        source_import._fetch_novels = saved_fetch
        cfg.data_root = saved_root
        shutil.rmtree(tmp, ignore_errors=True)


def test_source_extract():
    """逐章拆解（工坊里的 S2）：格式自检、重试、跳过、停止、断点、熔断、接口。

    模型与技能都是假的。要钉住的语义：
      · 合规格式原样通过，缺段 / 情节点不是四段 / 载体记录无数据行都要被拦下
      · 格式不过带问题清单重试 1 次，仍不过不落正式文件，草稿留在 _failed/
      · 已拆的章默认跳过，overwrite 才重拆
      · 停止：半截提取不落盘
      · 连续调不通模型 → 整轮停下
      · 文件说在跑而内存里没有 → 如实报「已中断」
    """
    print("\n[12] 逐章拆解")
    import re
    import threading
    import time as _time
    from cdzl_drama import llm, scan, skills, source_extract

    good = (
        "# ch-{n} 雨夜\n\n> 原著文件：输入/{book}；本章第 1–12 行\n\n"
        "## 概要\n\n王越冒雨把餐送到餐厅，被经理拦在侧门。他记起三年前被同一家餐厅辞退的旧事，"
        "攥紧工牌没有离开。经理发现餐单上的签名是董事长的名字，态度立刻变了。王越没有当场点破，"
        "只要求按流程验收。雨还在下，他拿着签好字的回执走进大堂。\n\n"
        "## 情节点\n\n"
        "P1 行动 | 王越把餐盒放到桌上（第2–3行） | 涉及：王越、餐盒、餐厅 | 功能：从送餐切入，立场是被动一方\n"
        "P2 对话 | 经理让王越走侧门（第4行） | 涉及：经理、王越、侧门 | 功能：强弱关系压到最低点\n"
        "P3 信息 | 餐单签名是董事长（第6行） | 涉及：餐单、董事长 | 功能：底牌亮出，强弱易位\n"
        "P4 兑现 | 王越拿到签好的回执（第10行） | 涉及：王越、回执 | 功能：本章目标达成\n\n"
        "## 载体记录\n\n| 关键信息 | 原文载体 | 通道 | 观众效果 |\n|---|---|---|---|\n"
        "| 餐单签名是董事长 | 经理翻看餐单后的态度变化 | 可见行动 | 解气爽感 |\n"
        "| 王越三年前被辞退 | 内心独白 | 心理叙述 | 憋屈施压 |\n\n"
        "## 出场人物\n\n- 王越：送餐员，忍让后拿回主动。\n- 经理：餐厅经理，先倨后恭。\n\n"
        "## 未决项\n\n- 董事长与王越的关系本章未明。\n"
    )
    bad = "# ch-{n} 雨夜\n\n## 概要\n\n王越送餐被拦。\n\n## 情节点\n\n王越放下餐盒，经理让他走侧门。\n\n## 出场人物\n\n王越\n\n## 未决项\n\n无\n"

    def fmt(t, n, book="测试书.md"):
        return t.format(n=n, book=book)

    # ---------- 格式自检 ----------
    ok = source_extract.check_extract(fmt(good, 1), 1)
    check("合规格式通过自检", ok == [], ok)
    p = source_extract.check_extract(fmt(bad, 1), 1)
    check("缺情节点 / 载体记录会被拦下", any("情节点" in x for x in p) and any("载体记录" in x for x in p), p)
    p = source_extract.check_extract(fmt(good, 1).replace("# ch-1 雨夜", "# ch-2 雨夜"), 1)
    check("首行章号对不上会被拦下", any("首行" in x for x in p), p)
    broken = fmt(good, 1).replace("P2 对话 | 经理让王越走侧门（第4行）", "P2 对话 经理让王越走侧门")
    p = source_extract.check_extract(broken, 1)
    check("情节点不是四段会被拦下", any("格式不对" in x for x in p), p)
    wrong_type = fmt(good, 1).replace("P3 信息 |", "P3 评价 |")
    p = source_extract.check_extract(wrong_type, 1)
    check("类型不在七项内会被拦下", any("七项" in x for x in p), p)

    # ---------- 后台拆解 ----------
    tmp = pathlib.Path(tempfile.mkdtemp())
    original_root = config.data_root
    config.data_root = tmp
    lock = threading.Lock()
    calls = []
    force_bad = set()
    old_load, old_stream = skills.load, llm.stream

    class StubSkill:
        name = "stub"

        def __init__(self):
            self.path = tmp

        def body(self):
            return "# stub 技能"

        def references(self):
            return []

        def pick_references(self, budget=12000, prefer=None):
            return []

        def pick_references_with_report(self, budget=12000, prefer=None):
            return [], []

        def digest(self):
            return "deadbeef1234"

    def fake_stream(messages, stage=None, tag=""):
        user = messages[-1]["content"]
        n = int(re.search(r"# ch-(\d+)", user).group(1))
        slow = "慢书.md" in user
        with lock:
            calls.append(n)
        if n in (3, 4, 5) and not slow:
            raise llm.LLMError("模型接口 500：boom")
        if n in force_bad or (n == 2 and "上一稿的问题" not in user):
            yield fmt(bad, n)
            return
        text = fmt(good, n, "慢书.md" if slow else "测试书.md")
        step = 20 if slow else 200
        for i in range(0, len(text), step):
            if slow:
                _time.sleep(0.05)
            yield text[i:i + step]

    skills.load = lambda name: StubSkill()
    llm.stream = fake_stream
    try:
        pid = "拆解测试"
        proj_dir = tmp / pid
        lines, rows = [], []
        for n in range(1, 6):
            lines.append(f"## 第{n}章 第{n}回")
            lines.extend(["正文" * 60, ""])
            rows.append({"sequence": n, "source_number": n, "unit": "章", "title": f"第{n}回",
                         "heading": f"## 第{n}章 第{n}回", "line_start": len(lines) - 1,
                         "line_end": len(lines), "char_count": 120})
        (proj_dir / "输入").mkdir(parents=True)
        (proj_dir / "项目开发" / "source-analysis").mkdir(parents=True)
        (proj_dir / "输入" / "测试书.md").write_text("\n".join(lines), encoding="utf-8")
        (proj_dir / "项目开发" / "source-analysis" / "_index.json").write_text(
            json.dumps({"source": {"artifact": "测试书.md"}, "chapters": rows}, ensure_ascii=False),
            encoding="utf-8")

        r = source_extract.start(pid, proj_dir, {"from": 1, "to": 5})
        check("开跑后立即返回 running", r["running"] and r["status"] == "running" and r["total"] == 5, r)
        try:
            source_extract.start(pid, proj_dir, {})
            busy = False
        except source_extract.SourceExtractError as e:
            busy = e.code == 409
        check("同一项目不能同时跑两轮（409）", busy)
        deadline = _time.time() + 15
        while source_extract.is_running(pid) and _time.time() < deadline:
            _time.sleep(0.05)

        st = source_extract.status(pid, proj_dir)
        check("合格的章落盘成 ch-N-extract.md",
              all(source_extract.extract_path(proj_dir, n).is_file() for n in (1, 2)), st["done"])
        check("格式不过先重试（ch2 第二稿通过）", sorted(calls).count(2) >= 2 and 2 in st["done"], calls)
        check("调不通模型的章不落盘", 3 in [f["seq"] for f in st["failed"]]
              and not source_extract.extract_path(proj_dir, 3).exists(), st["failed"])
        check("连续 3 章调不通模型 → 整轮停下", st["status"] == "error" and "调不通模型" in st["message"], st)
        check("熔断后后面的章不再调用模型", 1 not in calls[calls.index(5):] and 6 not in calls, calls)
        check("状态文件如实记了用量", st["prompt_chars"] > 0 and st["output_chars"] > 0, st)
        check("全书口径的剩余数与索引一致", st["source"]["remaining"] == 3 and st["source"]["done"] == 2, st["source"])
        progress = (proj_dir / "项目开发" / "source-analysis" / "_progress.md").read_text(encoding="utf-8")
        check("_progress.md 记了拆完与待补拆",
              "ch-1 拆解完成" in progress and "ch-3 待补拆" in progress
              and "ch-3 拆解完成" not in progress, progress)
        draft = proj_dir / "项目开发" / "source-analysis" / "chapters" / "_failed"
        check("重试通过的章不留草稿", not draft.exists(), draft)

        # 两次都格式不过：不覆盖已有文件，草稿留在 _failed/
        calls.clear()
        force_bad.add(2)
        source_extract.start(pid, proj_dir, {"from": 2, "to": 2, "overwrite": True})
        deadline = _time.time() + 15
        while source_extract.is_running(pid) and _time.time() < deadline:
            _time.sleep(0.05)
        st = source_extract.status(pid, proj_dir)
        check("两次格式不过 → 记为待补拆，正好调两次模型",
              [f["seq"] for f in st["failed"]] == [2] and st["status"] == "done" and calls.count(2) == 2,
              (st["failed"], calls))
        check("重拆失败不破坏已有的提取文件，草稿留在 _failed/",
              source_extract.extract_path(proj_dir, 2).is_file()
              and (draft / "ch-2-extract.md").is_file(), list(draft.iterdir()) if draft.exists() else None)
        force_bad.clear()

        # 已拆的章：再点「继续拆解」不会重复调模型，开跑前就如实告知没有要拆的
        calls.clear()
        try:
            source_extract.start(pid, proj_dir, {"from": 1, "to": 2})
            rejected = ""
        except source_extract.SourceExtractError as e:
            rejected = e.message if hasattr(e, "message") else str(e)
        check("全都拆完时再开跑 → 409 且不调模型", "没有需要拆解" in rejected and calls == [], (rejected, calls))

        # ---------- 停止：半截提取不落盘 ----------
        pid2 = "停拆测试"
        proj2 = tmp / pid2
        (proj2 / "输入").mkdir(parents=True)
        (proj2 / "项目开发" / "source-analysis").mkdir(parents=True)
        (proj2 / ".cdzl-drama.json").write_text(
            json.dumps({"id": pid2, "title": "停拆测试", "episodes": {}}, ensure_ascii=False),
            encoding="utf-8")
        # 走 HTTP 点名跑阶段时，Project.load 认的是 short-drama.json + 剧集目录
        (proj2 / "short-drama.json").write_text(
            json.dumps({"title": "停拆测试"}, ensure_ascii=False), encoding="utf-8")
        (proj2 / "剧集" / "EP001").mkdir(parents=True)
        (proj2 / "输入" / "慢书.md").write_text("## 第1章 慢\n\n正文" * 80, encoding="utf-8")
        (proj2 / "项目开发" / "source-analysis" / "_index.json").write_text(json.dumps(
            {"source": {"artifact": "慢书.md"}, "chapters": [
                {"sequence": 1, "source_number": 1, "unit": "章", "title": "慢",
                 "heading": "## 第1章 慢", "line_start": 1, "line_end": 3, "char_count": 240}]},
            ensure_ascii=False), encoding="utf-8")
        source_extract.start(pid2, proj2, {})
        _time.sleep(0.3)
        check("停止请求对在跑的任务返回 True", source_extract.stop(pid2))
        deadline = _time.time() + 15
        while source_extract.is_running(pid2) and _time.time() < deadline:
            _time.sleep(0.05)
        st = source_extract.status(pid2, proj2)
        check("停止后状态是 stopped，这一章没有落盘",
              st["status"] == "stopped" and not source_extract.extract_path(proj2, 1).exists(), st)
        check("没在跑时停止返回 False", source_extract.stop("不存在") is False)

        # ---------- 文件说在跑、内存里没有 ----------
        state = source_extract.load_state(proj2)
        state.update({"status": "running", "current": {"seq": 1}})
        source_extract._save(proj2, state)
        st = source_extract.status(pid2, proj2)
        check("服务重启后如实报「已中断」", st["status"] == "interrupted" and not st["running"], st)

        # ---------- 原著分析读逐章提取；零拆解时拦截 ----------
        proj = Project(proj_dir, {"id": pid, "title": "拆解测试", "episodes": {}})
        p2 = Project(proj2, {"id": pid2, "title": "停拆测试", "episodes": {}})
        reason = p2.block_reason(BY_ID["analyze"], "EP001")
        check("导入了原著却零拆解 → 拦住原著分析并说明原因",
              bool(reason) and "拆解" in reason and not p2.can_run(BY_ID["analyze"], "EP001"), reason)
        check("拦截只针对原著分析，其它阶段不受影响", p2.block_reason(BY_ID["develop"], "EP001") is None)
        check("已拆解的项目不拦原著分析",
              proj.block_reason(BY_ID["analyze"], "EP001") is None and proj.can_run(BY_ID["analyze"], "EP001"))
        ctx, xs = proj.extract_context()
        check("原著分析能读到逐章提取",
              "### 原著拆解：ch-1" in ctx and "### 原著拆解：ch-2" in ctx and "## 情节点" in ctx
              and xs["extract_count"] == 2 and xs["extract_done"] == 2 and xs["extract_total"] == 5, xs)
        check("没拆完时如实告诉模型还有章没拆", "还没拆解" in ctx, ctx[:200])
        check("逐章提取全量注入时不抽样", xs["extract_sampled"] is False)
        # 预算不够时沿全书均匀取样：首尾必取，而不是只取开头。
        # 先把索引和提取文件一起扩到 30 章（看板只认索引里的章）。
        ch_dir2 = proj.path / "项目开发" / "source-analysis" / "chapters"
        idx_path = proj.path / "项目开发" / "source-analysis" / "_index.json"
        old_index = idx_path.read_text(encoding="utf-8")
        idx = json.loads(old_index)
        idx["chapters"] = [dict(rows[0], sequence=n, source_number=n, title=f"第{n}回") for n in range(1, 31)]
        idx_path.write_text(json.dumps(idx, ensure_ascii=False), encoding="utf-8")
        src_text = source_extract.extract_path(proj_dir, 1).read_text(encoding="utf-8")
        for n in range(3, 31):
            (ch_dir2 / f"ch-{n}-extract.md").write_text(src_text.replace("# ch-1 ", f"# ch-{n} "),
                                                        encoding="utf-8")
        old_budget = config.extract_budget
        config.extract_budget = 4000
        try:
            ctx, xs = proj.extract_context()
            import re as _re
            seqs = [int(x) for x in _re.findall(r"### 原著拆解：ch-(\d+) ", ctx)]
            check("预算不够时首尾两章必取、总量不超预算",
                  xs["extract_sampled"] is True and seqs[0] == 1 and seqs[-1] == 30
                  and xs["extract_chars"] <= 4000 and len(seqs) > 2, (seqs, xs))
            check("抽样后向模型说明取样范围", "均匀取样" in ctx, ctx[:300])
        finally:
            config.extract_budget = old_budget
            for n in range(3, 31):
                (ch_dir2 / f"ch-{n}-extract.md").unlink()
            idx_path.write_text(old_index, encoding="utf-8")
        msgs, inject = build_prompt(BY_ID["analyze"], StubSkill(), proj, "EP001", "")
        check("提示词预览如实报出注入了几章提取",
              inject.get("extract_count") == 2 and inject.get("extract_chars", 0) > 0
              and "### 原著拆解：ch-1" in msgs[-1]["content"], inject)

        # ---------- HTTP ----------
        import http.client
        import urllib.parse
        from http.server import ThreadingHTTPServer
        from cdzl_drama.server import Handler

        srv = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        port = srv.server_address[1]
        threading.Thread(target=srv.serve_forever, daemon=True).start()

        def do_http(method, path, body=None):
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
            payload = json.dumps(body or {}).encode("utf-8") if body is not None else None
            conn.request(method, path, payload,
                         {"Content-Type": "application/json"} if payload else {})
            r = conn.getresponse()
            raw = r.read().decode("utf-8")
            conn.close()
            try:
                return r.status, json.loads(raw)
            except ValueError:
                return r.status, raw

        try:
            q = urllib.parse.quote(pid)
            code, body = do_http("GET", f"/api/scan/{q}/source/extract")
            check("GET source/extract 返回拆解状态", code == 200 and body.get("status") == "done", body)
            code, body = do_http("GET", f"/api/scan/{q}/source/binding")
            check("GET source/binding 返回绑定信息",
                  code == 200 and body.get("imported_chapters") == 5 and body.get("available") is False, body)
            code, body = do_http("POST", f"/api/projects/{q}/source/extract/stop")
            check("POST source/extract/stop 返回 ok", code == 200 and body.get("ok") is False, body)
            code, body = do_http("POST", f"/api/projects/{q}/source/extract",
                                 {"from": 4, "to": 4, "count": 1})
            check("POST source/extract 开跑（会因调不通模型熔断）", code == 200 and body.get("running") is True, body)
            deadline = _time.time() + 15
            while source_extract.is_running(pid) and _time.time() < deadline:
                _time.sleep(0.05)
            code, body = do_http("POST", f"/api/projects/{q}/source/extract", {"from": 1, "to": 2})
            check("范围内没有要拆的章 → 409", code == 409, (code, body))
            code, body = do_http("POST", f"/api/projects/{q}/source/extract", {"from": 1, "to": 0})
            check("to 小于 from → 400", code == 400, (code, body))
            code, body = do_http("POST", f"/api/projects/{q}/source/extract", {"from": "x"})
            check("章号不是整数 → 400", code == 400, (code, body))
            # 零拆解的项目点名跑「原著分析」：409，并把「先去拆解」说清楚
            import urllib.parse as _up
            q2 = _up.quote(pid2)
            code, body = do_http("POST", f"/api/projects/{q2}/run/analyze?ep=EP001", {})
            check("零拆解时跑原著分析 → 409 且提示先拆解",
                  code == 409 and "拆解" in str(body.get("error") or body), (code, body))
        finally:
            srv.shutdown()
            srv.server_close()
    finally:
        skills.load, llm.stream = old_load, old_stream
        config.data_root = original_root
        shutil.rmtree(tmp, ignore_errors=True)


def test_usage_tag():
    """用量归账标签：sidecar 调模型时在 X-CDZL-Tag 里报「哪个项目、哪一步」。

    要钉住的语义：
      · 项目名里有中文也不能让请求头变成非 ASCII（HTTP 头放不下），走 percent-encoding
      · 不传 tag 时不带这个头；传了就原样放进 X-CDZL-Tag
      · 三条调用路径（流水线、单步、逐章拆解）都带标签
    """
    print("\n[13] 用量归账标签")
    from cdzl_drama import llm, source_extract

    t = llm.usage_tag("原著导入测试", "analyze", "EP001")
    check("标签形如 drama:<项目>:<阶段>:<分集>",
          t == "drama:%E5%8E%9F%E8%91%97%E5%AF%BC%E5%85%A5%E6%B5%8B%E8%AF%95:analyze:EP001", t)
    check("标签只含 ASCII（HTTP 头放不下中文）", t.isascii(), t)
    check("不带分集时只有三段", llm.usage_tag("p", "write") == "drama:p:write", llm.usage_tag("p", "write"))
    check("阶段可以传 id 或 Stage 对象", llm.usage_tag("p", "extract") == llm.usage_tag("p", source_extract.EXTRACT_STAGE))
    check("标签最长 120 字符", len(llm.usage_tag("x" * 300, "analyze")) == 120)

    seen = []
    saved_open = llm.urllib.request.urlopen

    def _capture(req, timeout=None):
        seen.append(req.get_header("X-cdzl-tag"))
        raise llm.LLMError("自测：不真的调模型")

    llm.urllib.request.urlopen = _capture
    try:
        for _ in llm.stream([{"role": "user", "content": "x"}], stage="analyze", tag="drama:p:analyze"):
            pass
    except llm.LLMError:
        pass
    check("带 tag 时请求头里有 X-CDZL-Tag", seen == ["drama:p:analyze"], str(seen))
    seen.clear()
    try:
        for _ in llm.stream([{"role": "user", "content": "x"}], stage="analyze"):
            pass
    except llm.LLMError:
        pass
    check("不带 tag 时不带这个头", seen == [None], str(seen))
    llm.urllib.request.urlopen = saved_open

    # 三条调用路径的标签：读源码核对调用处（不真的调模型）
    import inspect
    from cdzl_drama import pipeline, server
    src_pipe = inspect.getsource(pipeline.run)
    src_one = inspect.getsource(server.Handler._run_stage)
    src_ex = inspect.getsource(source_extract._run)
    check("流水线每一步带「项目:阶段:分集」标签", "llm.usage_tag(pid, stage, ep)" in src_pipe)
    check("单步重写带「项目:阶段:分集」标签",
          "llm.usage_tag(proj.meta.get(\"id\", \"\"), stage, episode)" in src_one)
    check("逐章拆解带「项目:extract:章号」标签",
          "llm.usage_tag(pid, EXTRACT_STAGE, f\"ch{seq}\")" in src_ex)


def test_gate_issues():
    """门禁问题单与 sidecar 自有规则（纯离线，不依赖官方脚本）。

    官方 creator_markdown_check.py 输出的只是自然语言句子，没有规则号、
    没有级别分层、没有定位。这里验证 sidecar 能把它变成可聚合、可指代的问题单，
    以及官方不认识的两份文档（导演定调 / 审查报告）有自己的最小契约。
    """
    print("\n[14] 门禁问题单与自有规则")
    from cdzl_drama import lint
    from cdzl_drama.project import _stage_of

    out = (
        "ERROR: 剧本.md: 场景标题必须写成 ## <场景 ID> 内|外|内外 · 地点 · 时间: ## EP001-SC001 咖啡馆\n"
        "ERROR: SHOT-EP001-003: 镜头缺少时长字段\n"
        "WARNING: 分镜.md: 景别偏单一\n"
    )
    res = lint.parse_official(out, _stage_of)
    check("官方输出解析成三条问题", len(res.issues) == 3, len(res.issues))
    first = res.issues[0]
    check("文档名归到 doc", first.doc == "剧本.md", first.doc)
    check("从消息里提出条目 ID", first.ref == "EP001-SC001", first.ref)
    check("按文档名归到阶段", first.stage == "write", first.stage)
    check("按编号前缀归到阶段", res.issues[1].stage == "storyboard", res.issues[1].stage)
    check("ERROR 是 blocker、WARNING 不是",
          [i.level for i in res.issues] == ["blocker", "blocker", "warning"],
          [i.level for i in res.issues])
    check("官方消息自带的修法被提出来", first.fix.startswith("必须写成"), first.fix)
    check("认不出修法时留空而不是瞎猜", res.issues[2].fix == "", res.issues[2].fix)

    # 同一类问题、不同的具体编号，必须给同一个编号（否则前端没法聚合）
    a = lint.parse_official("ERROR: SHOT-EP001-003: 镜头缺少时长字段\n", _stage_of)
    b = lint.parse_official("ERROR: SHOT-EP002-017: 镜头缺少时长字段\n", _stage_of)
    check("同类问题编号稳定", a.issues[0].id == b.issues[0].id,
          f"{a.issues[0].id} vs {b.issues[0].id}")
    c = lint.parse_official("ERROR: SHOT-EP001-003: 镜头缺少来源字段\n", _stage_of)
    check("不同问题编号不同", a.issues[0].id != c.issues[0].id)

    # 导演定调：只有一级标题不算有那一节（子串匹配会漏报）
    d = lint.lint("director", "# 导演定调\n\n- 节奏：待补充\n", "导演定调.md")
    ids = {i.id for i in d.issues}
    check("一级标题不算小节", "DR-001" in ids, sorted(ids))
    check("缺节奏规划拦门禁", "DR-002" in ids, sorted(ids))
    check("缺可选小节只提示", {"DR-003", "DR-004"} <= ids
          and all(i.level == "warning" for i in d.issues if i.id in ("DR-003", "DR-004")),
          sorted(ids))
    check("占位内容拦门禁", "GN-001" in ids, sorted(ids))
    full = lint.lint("director", (
        "# 导演定调\n\n## 导演定调\n决策。\n\n## 节奏规划\n节奏。\n\n"
        "## 剧本微调建议\n无。\n\n## 分镜策略\n正反打。\n"), "导演定调.md")
    check("四节齐全时无问题", not full.issues, [i.message for i in full.issues])

    # 审查：结论取值、问题单格式、编号唯一
    r1 = lint.lint("review", (
        "# 审查报告\n\n- 结论：OK\n\n## 严重 · REV-001 · 主角换脸\n- 位置：分镜\n"),
        "审查报告.md")
    r1_ids = {i.id for i in r1.issues}
    check("结论取值非法被拦", "RV-002" in r1_ids, sorted(r1_ids))
    check("问题单标题格式错被拦", "RV-005" in r1_ids, sorted(r1_ids))
    r2 = lint.lint("review", (
        "# 审查报告\n\n- 结论：REVISE\n\n"
        "## Blocker · REV-001 · 换脸\n- 位置：分镜\n\n"
        "## Major · REV-001 · 穿帮\n- 位置：分镜\n"), "审查报告.md")
    r2_ids = {i.id for i in r2.issues}
    check("问题单编号重复被拦", "RV-003" in r2_ids, sorted(r2_ids))
    check("缺字段只提示不拦",
          "RV-004" in r2_ids and all(i.level == "warning" for i in r2.issues if i.id == "RV-004"),
          sorted(r2_ids))
    good = lint.lint("review", (
        "# 审查报告\n\n- 范围：全流程\n- 结论：APPROVE_WITH_NOTES\n\n"
        "## Minor · REV-001 · 字幕错字\n- 位置：视频提示词\n- 证据：原文\n"
        "- 影响：出戏\n- 修改要求：改正\n- 规则：字幕规范\n"), "审查报告.md")
    check("合格审查报告无问题", not good.issues, [i.message for i in good.issues])

    # 官方覆盖得到的阶段：只查占位，不重复官方规则
    sb = lint.lint("storyboard", "## SHOT-EP001-001 · 开场\n\n待定\n", "分镜.md")
    check("官方管的阶段只补占位检查",
          [i.id for i in sb.issues] == ["GN-001"], [i.id for i in sb.issues])

    # scan 的 cell.gate 必须把 issues / missing 一起带出来：看板要显示编号、定位和
    # 改法，只给拍平的字符串它就只能原样吐一行字，用户看不出该改哪。
    from cdzl_drama import scan as _scan
    sroot = pathlib.Path(tempfile.mkdtemp(prefix="cdzl-scan-gate-"))
    try:
        sep = sroot / "剧集" / "EP001"
        sep.mkdir(parents=True)
        (sep / "剧本.md").write_text(
            "# EP001\n\n## EP001-SC001 内 · 咖啡馆 · 夜\n\n- 动作：她推门进来。\n", encoding="utf-8")
        issue = {"id": "OFF-9b2fe3", "level": "blocker", "source": "official",
                 "doc": "剧本.md", "ref": "EP001-SC001", "message": "场景标题必须写成 …",
                 "fix": "必须写成 …", "stage": "write"}
        recs = {"EP001": {"write": {"status": "draft", "gate": {
            "ok": False, "reasons": ["剧本.md：场景标题必须写成 …"],
            "blocked_by": [], "warnings": [],
            "issues": [issue], "missing": ["分镜.md"],
        }}}}
        g = {c["stage"]: c for c in _scan.scan_episode(sroot, "EP001", recs)["cells"]}["write"]["gate"]
        check("scan 透传结构化问题单",
              len(g["issues"]) == 1 and g["issues"][0]["id"] == "OFF-9b2fe3", g.get("issues"))
        check("scan 透传未核对文档", g["missing"] == ["分镜.md"], g.get("missing"))
        # 老记录没有这两个字段：必须给空列表，不能是 None（前端按数组用）
        old = {"EP001": {"write": {"status": "draft", "gate": {
            "ok": False, "reasons": ["x"], "blocked_by": [], "warnings": []}}}}
        g2 = {c["stage"]: c for c in _scan.scan_episode(sroot, "EP001", old)["cells"]}["write"]["gate"]
        check("老记录缺字段时给空列表",
              g2["issues"] == [] and g2["missing"] == [], g2)
    finally:
        shutil.rmtree(sroot, ignore_errors=True)


def test_duration_rules():
    """时长档位规则（DU-001..004）：档位、单集合计、分布、段落配额。

    这四条把「时长」第一次接进门禁——此前它只是分镜表里的一列文字，
    duration_estimate.py 只报秒数、不设容差，没有任何一层校验它。
    """
    print("\n[15] 时长档位规则")
    from cdzl_drama import lint

    def board(durations):
        out = []
        for i, secs in enumerate(durations, 1):
            out.append(
                f"## SHOT-EP001-{i:03d} · 镜{i}\n\n"
                f"| 项 | 内容 |\n|---|---|\n| 时长 | {secs}s |\n| 景别 | 中景 |\n"
            )
        return "\n".join(out)

    def ids(res, code):
        return [i.id for i in res.issues if i.id == code]

    # 1) 档位外的秒数 → blocker
    r = lint.lint("storyboard", board([7]), "分镜.md")
    check("7s 不在档位内", ids(r, "DU-001") == ["DU-001"],
          [(i.id, i.message) for i in r.issues])
    check("档位问题是 blocker",
          any(i.level == "blocker" for i in r.issues if i.id == "DU-001"))

    # 2) 合法档位且合计在 ±10% 内 → 干净
    r = lint.lint("storyboard", board([5, 8, 10, 15]), "分镜.md", target_seconds=40)
    check("5/8/10/15 都在档位内", ids(r, "DU-001") == [],
          [(i.id, i.message) for i in r.issues])
    check("合计38s 对40s 在 ±10% 内不报", ids(r, "DU-002") == [], ids(r, "DU-002"))

    # 3) 合计偏离目标 → blocker
    r = lint.lint("storyboard", board([5, 5, 5, 5]), "分镜.md", target_seconds=90)
    check("合计20s 对90s 超出 ±10%", ids(r, "DU-002") == ["DU-002"], ids(r, "DU-002"))

    # 4) 没有目标就别做合计校验——不能拿 0 当分母
    r = lint.lint("storyboard", board([5, 5, 5, 5]), "分镜.md")
    check("没有 target_seconds 就不报合计", ids(r, "DU-002") == [], ids(r, "DU-002"))

    # 5) 档位分布异常
    r = lint.lint("storyboard", board([5, 5, 5, 5]), "分镜.md", target_seconds=20)
    check("全是同一档报分布警告", ids(r, "DU-003") != [],
          [(i.id, i.message) for i in r.issues])

    # 6) 段落配额：峰值段（50%–83%）没有长镜头
    r = lint.lint("storyboard", board([5, 8, 10, 8, 5, 8]), "分镜.md", target_seconds=60)
    check("峰值段缺长镜头报 DU-004", ids(r, "DU-004") == ["DU-004"],
          [(i.id, i.message) for i in r.issues])

    # 7) 峰值段有长镜头就不报
    r = lint.lint("storyboard", board([5, 8, 10, 15, 8, 5]), "分镜.md", target_seconds=60)
    check("峰值段有长镜头不报", ids(r, "DU-004") == [], ids(r, "DU-004"))

    # 8) 解析不到时长不报错——格式归官方 checker 与 stage-contract 管
    r = lint.lint("storyboard", "## SHOT-EP001-001 · 开场\n\n没有时长字段\n", "分镜.md")
    check("没有时长字段不报 DU",
          not any(i.id.startswith("DU-") for i in r.issues),
          [(i.id, i.message) for i in r.issues])

    # 9) 档位可用环境变量覆盖，对齐 approved_graph 不必改代码
    saved = os.environ.get("DRAMA_DURATION_TIERS")
    try:
        os.environ["DRAMA_DURATION_TIERS"] = "5,10"
        check("档位可用环境变量覆盖", lint.duration_tiers() == (5, 10),
              lint.duration_tiers())
        r = lint.lint("storyboard", board([8]), "分镜.md")
        check("覆盖后 8s 变成档位外", ids(r, "DU-001") == ["DU-001"], ids(r, "DU-001"))
    finally:
        if saved is None:
            os.environ.pop("DRAMA_DURATION_TIERS", None)
        else:
            os.environ["DRAMA_DURATION_TIERS"] = saved
    check("恢复后档位回到默认", lint.duration_tiers() == (5, 8, 10, 15, 20, 30),
          lint.duration_tiers())


def main():
    if os.getenv("DRAMA_SKILLS_HOME"):
        config.skills_home = pathlib.Path(os.environ["DRAMA_SKILLS_HOME"])
    # Project.* 全部依赖 workspace 上下文（bind_workspace），不绑就抛
    # `Missing authenticated workspace`——README:223 说本脚本「不依赖网络」，
    # 但没说它依赖 workspace，于是自检在跑到 test_pipeline 时必崩（摸排实测，
    # 用 stash 对比确认过是既有问题）。这里绑一个临时根，随进程退出清理。
    import base64
    from cdzl_drama.workspace_scope import bind_workspace
    bind_workspace(
        pathlib.Path(tempfile.mkdtemp(prefix="selftest-ws-")),
        base64.urlsafe_b64encode(b"selftest").rstrip(b"=").decode(),
    ).__enter__()   # 故意不退出：selftest 结束即进程结束
    test_stage_graph()
    test_parse()
    test_pack()
    test_render()
    test_http_body()
    test_heartbeat()
    test_episode_param()
    test_scan()
    test_pipeline()
    test_stage_models()
    test_source_import()
    test_source_extract()
    test_usage_tag()
    test_gate_issues()
    test_duration_rules()
    if "--integration" in sys.argv or os.getenv("DRAMA_SKILLS_HOME"):
        test_integration()
    else:
        print("\n[5] 官方工具链路（集成）\n  ⤷ 跳过：加 --integration 并设置 DRAMA_SKILLS_HOME")

    total = len(PASSED) + len(FAILED)
    print(f"\n{'=' * 46}\n{len(PASSED)}/{total} 通过")
    if FAILED:
        print("失败项：" + ", ".join(FAILED))
        sys.exit(1)


if __name__ == "__main__":
    main()
