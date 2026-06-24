"""
题材分类服务 — 内置中文网络小说题材树 + 开场白模式
纯只读静态数据
"""
import logging
from typing import Any, Dict

logger = logging.getLogger(__name__)

# 中文网络小说题材树（10 大类）
TAXONOMY_BUNDLES: Dict[str, Dict] = {
    "xianxia": {
        "id": "xianxia",
        "name": "仙侠",
        "subgenres": [
            {"id": "xiuzhen", "name": "修真", "keywords": ["修仙", "渡劫", "元婴", "金丹", "功法"]},
            {"id": "xiandao", "name": "仙道", "keywords": ["仙人", "仙界", "仙器", "天庭"]},
            {"id": "jianxian", "name": "剑仙", "keywords": ["剑修", "飞剑", "剑意", "剑阵"]},
            {"id": "fantasy_xianxia", "name": "幻想修仙", "keywords": ["异界", "穿越修仙", "系统修仙"]},
        ],
    },
    "xuanhuan": {
        "id": "xuanhuan",
        "name": "玄幻",
        "subgenres": [
            {"id": "dongfang", "name": "东方玄幻", "keywords": ["武者", "斗气", "元力", "大陆"]},
            {"id": "xifang", "name": "西方玄幻", "keywords": ["魔法", "斗气", "骑士", "龙"]},
            {"id": "shenhua", "name": "神话玄幻", "keywords": ["神话", "洪荒", "神魔", "上古"]},
        ],
    },
    "dushi": {
        "id": "dushi",
        "name": "都市",
        "subgenres": [
            {"id": "xiandai", "name": "现代都市", "keywords": ["总裁", "都市", "职场", "校园"]},
            {"id": "yishu", "name": "异术超能", "keywords": ["异能", "超能力", "都市修仙"]},
            {"id": "yule", "name": "娱乐明星", "keywords": ["娱乐圈", "明星", "歌手"]},
        ],
    },
    "lishi": {
        "id": "lishi",
        "name": "历史",
        "subgenres": [
            {"id": "gudai", "name": "架空历史", "keywords": ["穿越", "古代", "王朝", "争霸"]},
            {"id": "zhenshi", "name": "真实历史", "keywords": ["历史", "考证", "朝堂"]},
        ],
    },
    "kehuan": {
        "id": "kehuan",
        "name": "科幻",
        "subgenres": [
            {"id": "ying", "name": "硬科幻", "keywords": ["科技", "未来", "宇宙", "AI"]},
            {"id": "ruan", "name": "软科幻", "keywords": ["末世", "废土", "赛博朋克"]},
            {"id": "xingji", "name": "星际", "keywords": ["星际", "机甲", "舰队"]},
        ],
    },
    "yanqing": {
        "id": "yanqing",
        "name": "言情",
        "subgenres": [
            {"id": "xiandai_yanqing", "name": "现代言情", "keywords": ["总裁", "契约", "甜宠"]},
            {"id": "gudai_yanqing", "name": "古代言情", "keywords": ["宫斗", "宅斗", "穿越"]},
            {"id": "danmei", "name": "纯爱", "keywords": ["耽美", "BL"]},
        ],
    },
    "xuanyi": {
        "id": "xuanyi",
        "name": "悬疑",
        "subgenres": [
            {"id": "zhengtan", "name": "侦探推理", "keywords": ["侦探", "推理", "案件"]},
            {"id": "lingyi", "name": "灵异", "keywords": ["鬼怪", "灵异", "惊悚"]},
            {"id": "xuanyi_aiqing", "name": "悬疑爱情", "keywords": ["悬疑", "虐恋", "反转"]},
        ],
    },
    "youxi": {
        "id": "youxi",
        "name": "游戏",
        "subgenres": [
            {"id": "dianjing", "name": "电子竞技", "keywords": ["电竞", "LOL", "战队"]},
            {"id": "youxixitong", "name": "游戏异界", "keywords": ["游戏世界", "系统", "打怪"]},
        ],
    },
    "wuxia": {
        "id": "wuxia",
        "name": "武侠",
        "subgenres": [
            {"id": "chuantong", "name": "传统武侠", "keywords": ["江湖", "武林", "内功", "门派"]},
            {"id": "xinpai", "name": "新派武侠", "keywords": ["国术", "热血"]},
        ],
    },
    "junshi": {
        "id": "junshi",
        "name": "军事",
        "subgenres": [
            {"id": "zhanzheng", "name": "战争", "keywords": ["战争", "军事", "特种兵"]},
            {"id": "jiandie", "name": "谍战", "keywords": ["谍战", "间谍", "情报"]},
        ],
    },
}

# 开场白模式（6 种）
OPENING_PROFILES: Dict[str, Dict] = {
    "action_hook": {
        "id": "action_hook",
        "name": "动作开场",
        "description": "以激烈动作/冲突直接开局，迅速抓住读者注意力",
        "template": "主角处于{场景}中，正在{动作}，突然{事件}发生了...",
    },
    "mystery_hook": {
        "id": "mystery_hook",
        "name": "悬疑开场",
        "description": "以谜题或悬念开局，勾起读者好奇心",
        "template": "{时间}，{地点}发生了一件怪事：{事件}。没有人知道为什么...",
    },
    "character_intro": {
        "id": "character_intro",
        "name": "人物开场",
        "description": "从角色日常生活切入，建立读者情感连接",
        "template": "{角色名}从未想过，今天会是改变一切的日子。他/她像往常一样{日常行为}...",
    },
    "world_intro": {
        "id": "world_intro",
        "name": "世界观开场",
        "description": "先描绘宏大世界观，吸引设定爱好者",
        "template": "在{世界名}，{规则描述}。这里{特征描述}...",
    },
    "dialogue_hook": {
        "id": "dialogue_hook",
        "name": "对话开场",
        "description": "以精彩对话开局，展现人物关系",
        "template": "\"{对话内容}\"，{角色A}说。{角色B}看着他/她，{反应}...",
    },
    "flashback_hook": {
        "id": "flashback_hook",
        "name": "倒叙开场",
        "description": "从结局或高潮倒叙，制造悬念",
        "template": "多年以后，{角色名}回想起那个{形容词}的{时间}...",
    },
}


class TaxonomyService:
    """题材树 & 开场白模式（纯只读静态数据）"""

    async def get_bundle(self, bundle_id: str) -> Dict:
        bundle = TAXONOMY_BUNDLES.get(bundle_id)
        if not bundle:
            return {"error": f"Bundle '{bundle_id}' not found", "available": list(TAXONOMY_BUNDLES.keys())}
        return bundle

    async def list_bundles(self) -> Dict:
        return {
            "total": len(TAXONOMY_BUNDLES),
            "bundles": [
                {"id": k, "name": v["name"], "subgenre_count": len(v.get("subgenres", []))}
                for k, v in TAXONOMY_BUNDLES.items()
            ],
        }

    async def get_opening_profile(self, profile_id: str) -> Dict:
        profile = OPENING_PROFILES.get(profile_id)
        if not profile:
            return {"error": f"Profile '{profile_id}' not found", "available": list(OPENING_PROFILES.keys())}
        return profile

    async def list_opening_profiles(self) -> Dict:
        return {
            "total": len(OPENING_PROFILES),
            "profiles": [
                {"id": k, "name": v["name"], "description": v["description"]}
                for k, v in OPENING_PROFILES.items()
            ],
        }


# 全局单例
_taxonomy_service: Optional[TaxonomyService] = None


def get_taxonomy_service() -> TaxonomyService:
    global _taxonomy_service
    if _taxonomy_service is None:
        _taxonomy_service = TaxonomyService()
    return _taxonomy_service
