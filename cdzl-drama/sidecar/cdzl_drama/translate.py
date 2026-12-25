"""按需中文翻译：把英文提示词翻成简体中文，只回给界面阅读，不改项目文档。

为什么不写进文档：docs 里的可复制提示词是给图片/视频模型的输入，语种由
short-drama.json#/format/prompt_language 决定；译文只是给人看的辅助，
写进文档既会拉长输出、又会干扰官方门禁的语种与结构判断。
界面按条点击翻译并缓存，不自动批量调用模型。
"""

from types import SimpleNamespace
from typing import Iterator

from . import llm


class TranslateError(RuntimeError):
    """要翻译的内容本身不合法（空文本/过长），按 400 返回。"""


# 单条提示词上限：一条镜头提示词通常几百字，6000 字符足够且能安稳落在 4096 token 内。
MAX_INPUT_CHARS = 6000

_TRANSLATE_STAGE = SimpleNamespace(id="translate", model=None, max_tokens=4096)

_SYSTEM = (
    "你是影视分镜与 AI 图像/视频生成提示词的中文翻译。"
    "把用户发来的英文提示词译成自然、准确、可直接阅读的简体中文。\n"
    "要求：\n"
    "1. 只输出译文正文，不要标题、解释、注释或代码围栏；\n"
    "2. 景别、运镜、焦段、机位、光线等镜头术语译成中文行内通用说法，必要时可保留英文术语括注；\n"
    "3. 引号或书名号里的台词、画面文字、镜头号、条目编号与槽位编号（SHOT-/IMG-/MOTION-/REF-/PLAN- 等）保持原样；\n"
    "4. 人名、地名沿用原文常见译名，没有通行译名就音译并保持前后一致；\n"
    "5. 逐句对应翻译，不省略、不扩写、不添加原文没有的内容。"
)


def translate_stream(text: str, *, tag: str = "", on_reasoning=None) -> Iterator[str]:
    """逐块产出中文译文。调用方负责在结束检查 llm.finish_reason() 是否被截断。

    思考型模型在正文前会先产出大量 reasoning（思考期间可能几十秒）：
    若提供 on_reasoning，透传给 llm.stream 钩子（只作进度提示，不混进译文正文），
    并在结束/异常时清理线程钩子，避免泄漏给复用线程的下一次请求。
    """
    raw = (text or "").strip()
    if not raw:
        raise TranslateError("缺少要翻译的提示词正文")
    if len(raw) > MAX_INPUT_CHARS:
        raise TranslateError(
            f"这条提示词太长（{len(raw)} 字符），超过单次翻译上限 {MAX_INPUT_CHARS} 字符"
        )
    messages = [
        {"role": "system", "content": _SYSTEM},
        {"role": "user", "content": raw},
    ]
    try:
        llm.set_stream_hooks(on_reasoning=on_reasoning)
        yield from llm.stream(messages, stage=_TRANSLATE_STAGE, tag=tag)
    finally:
        llm.set_stream_hooks()
