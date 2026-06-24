from abc import ABC, abstractmethod
from typing import List, Optional
from domain.novel.entities.novel import Novel, AutopilotStatus
from domain.novel.value_objects.novel_id import NovelId


class NovelRepository(ABC):
    """小说仓储接口

    多用户改造说明：
    - list_all() / get_by_id() / delete() / exists()：保持原签名，供管理员或守护进程使用
    - list_by_user(user_id)：新增，普通用户只看自己的小说
    - get_by_id_and_user(novel_id, user_id)：新增，所有权校验（无权限返回 None）
    - save(novel)：Novel 实体已含 user_id 字段，保存时自动写入
    """

    @abstractmethod
    def save(self, novel: Novel) -> None:
        """保存小说（Novel.user_id 自动写入 novels.user_id 列）"""
        pass

    @abstractmethod
    def patch(self, novel_id: NovelId, **fields) -> None:
        """增量更新小说字段（只写传入的字段，减少锁竞争）"""
        pass

    @abstractmethod
    async def async_save(self, novel: Novel) -> None:
        """异步保存小说（守护进程使用）"""
        pass

    @abstractmethod
    def get_by_id(self, novel_id: NovelId) -> Optional[Novel]:
        """根据 ID 获取小说（管理员/守护进程使用，不校验所有权）"""
        pass

    @abstractmethod
    def get_by_id_and_user(self, novel_id: NovelId, user_id: str) -> Optional[Novel]:
        """根据 ID + 用户 ID 获取小说（普通用户使用，校验所有权）

        Args:
            novel_id: 小说 ID
            user_id: 当前用户 ID（超导智联 JWT sub 字段）

        Returns:
            Novel 实体，如果小说不存在或不属于该用户则返回 None
        """
        pass

    @abstractmethod
    def list_all(self) -> List[Novel]:
        """列出所有小说（管理员使用，看全部用户的小说）"""
        pass

    @abstractmethod
    def list_by_user(self, user_id: str) -> List[Novel]:
        """列出指定用户的所有小说（普通用户使用）

        Args:
            user_id: 用户 ID（超导智联 JWT sub 字段）

        Returns:
            该用户拥有的小说列表
        """
        pass

    @abstractmethod
    def find_by_autopilot_status(self, status: AutopilotStatus) -> List[Novel]:
        """根据自动驾驶状态查询小说（守护进程使用，跨用户）"""
        pass

    @abstractmethod
    def delete(self, novel_id: NovelId) -> None:
        """删除小说（级联删除所有关联数据）"""
        pass

    @abstractmethod
    def exists(self, novel_id: NovelId) -> bool:
        """检查小说是否存在"""
        pass
