"""题材 Agent 实现"""

from .wuxia import WuxiaThemeAgent
from .urban import UrbanThemeAgent
from .fantasy import FantasyThemeAgent
from .xianxia import XianxiaThemeAgent
from .suspense import SuspenseThemeAgent
from .scifi import SciFiThemeAgent
from .historical import HistoricalThemeAgent
from .military import MilitaryThemeAgent
from .supernatural import SupernaturalThemeAgent
from .gaming import GamingThemeAgent
from .lightnovel import LightNovelThemeAgent
from .romance import RomanceThemeAgent

__all__ = [
    "WuxiaThemeAgent",
    "UrbanThemeAgent",
    "FantasyThemeAgent",
    "XianxiaThemeAgent",
    "SuspenseThemeAgent",
    "SciFiThemeAgent",
    "HistoricalThemeAgent",
    "MilitaryThemeAgent",
    "SupernaturalThemeAgent",
    "GamingThemeAgent",
    "LightNovelThemeAgent",
    "RomanceThemeAgent",
]
