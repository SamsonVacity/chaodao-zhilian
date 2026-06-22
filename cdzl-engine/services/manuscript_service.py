"""
Manuscript Service
Provides entity extraction, index building, and index searching.
Uses regex-based NER combined with LLM for entity extraction.
"""
import json
import logging
import re
from typing import List, Optional, Dict, Any

from services.llm_service import llm_service

logger = logging.getLogger(__name__)


class ManuscriptService:
    """Manuscript analysis and indexing service."""

    # Regex patterns for basic entity extraction
    ENTITY_PATTERNS = {
        "character": [
            # Chinese names: 2-4 characters, typically surname + given name
            re.compile(r"(?:[李王张刘陈杨赵黄周吴徐孙马胡朱郭何罗高林]"
                       r"[一-龥]{1,3})(?=[，。！？、；：""''）\)\s]|$)"),
            # Title + name patterns: X先生/X小姐/X老师
            re.compile(r"[一-龥]{1,4}(?:先生|小姐|女士|老师|前辈|道友|掌门|长老|教主|皇帝|皇后|太子|公主|将军|城主)"),
        ],
        "location": [
            # Place patterns: XX山/XX城/XX国/XX殿/XX阁/XX府/XX宗
            re.compile(r"[一-龥]{1,6}(?:山|城|国|殿|阁|府|宗|派|谷|林|海|湖|河|峰|洞|宫|寺|庙|村|镇|州|郡|县|界|域|大陆|星球)"),
            # Directional places
            re.compile(r"(?:东|西|南|北|中|上|下)(?:方|域|界|海|荒|洲)"),
        ],
        "prop": [
            # Artifact/weapon patterns
            re.compile(r"[一-龥]{1,4}(?:剑|刀|枪|棍|鞭|弓|斧|盾|鼎|炉|镜|珠|符|阵|印|卷|丹|药|石|玉|甲|袍)"),
            # Named items in quotes
            re.compile(r"[「「『]([^」」』]{1,10})[」」』]"),
        ],
        "organization": [
            re.compile(r"[一-龥]{1,6}(?:宗|门|派|教|会|盟|帮|堂|楼|庄|谷|府|殿|阁|宫|寺|院)"),
        ],
    }

    # Chinese surname list (百家姓 top 100)
    SURNAMES = set(
        "李王张刘陈杨赵黄周吴徐孙马胡朱郭何罗高林郑梁谢宋唐许邓韩冯曹彭曾肖田董潘袁于蒋蔡余杜叶程苏魏吕丁任卢姚沈钟姜崔谭陆范汪廖石金韦贾夏付方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱严覃武戴莫孔向汤"
    )

    def _regex_extract_entities(self, text: str) -> List[dict]:
        """Extract entities using regex patterns."""
        entities = []
        seen = set()  # deduplicate by (type, name)

        for entity_type, patterns in self.ENTITY_PATTERNS.items():
            for pattern in patterns:
                for match in pattern.finditer(text):
                    name = match.group(1) if match.lastindex and match.lastindex >= 1 else match.group(0)
                    name = name.strip()
                    if not name or len(name) < 2:
                        continue

                    key = (entity_type, name)
                    if key in seen:
                        continue
                    seen.add(key)

                    start = match.start()
                    end = match.end()
                    # Get context snippet (20 chars before and after)
                    ctx_start = max(0, start - 20)
                    ctx_end = min(len(text), end + 20)
                    context_snippet = text[ctx_start:ctx_end].replace("\n", " ")

                    entities.append({
                        "entity_type": entity_type,
                        "entity_name": name,
                        "position_start": start,
                        "position_end": end,
                        "context_snippet": context_snippet,
                    })

        return entities

    async def extract_entities(
        self,
        text: str,
        use_llm: bool = True,
        model: Optional[str] = None,
    ) -> dict:
        """
        Extract character/location/prop/organization mentions from text.
        Uses regex first, optionally enhances with LLM.
        """
        # First pass: regex extraction
        regex_entities = self._regex_extract_entities(text)
        logger.info(f"Regex extracted {len(regex_entities)} entities")

        if not use_llm or len(text) < 100:
            return {
                "entities": regex_entities,
                "total_count": len(regex_entities),
                "by_type": self._group_by_type(regex_entities),
                "method": "regex",
            }

        # Second pass: LLM enhancement for better accuracy
        sample_text = text[:5000] if len(text) > 5000 else text

        # Build a summary of regex findings for the LLM
        regex_summary = json.dumps(
            [{"type": e["entity_type"], "name": e["entity_name"]} for e in regex_entities[:50]],
            ensure_ascii=False,
        )

        system_prompt = (
            "你是一个专业的命名实体识别专家。你需要从文学文本中提取实体。"
            "实体类型包括：character(角色/人物)、location(地点/场景)、"
            "prop(道具/法宝/器物)、organization(组织/门派/势力)。"
            "请补充和改进已识别的实体列表。"
        )

        user_prompt = (
            f"请从以下文本中提取所有命名实体，输出严格的JSON格式。\n\n"
            f"文本：\n{sample_text}\n\n"
            f"已通过正则识别的实体（供参考）：\n{regex_summary}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"entities": ['
            f'{{"entity_type": "character|location|prop|organization", '
            f'"entity_name": "实体名称", '
            f'"entity_role": "角色描述（仅character类型）", '
            f'"first_appearance_context": "首次出现的上下文"}}, ...'
            f'], "total_count": 10}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.2,
            "maxTokens": 3072,
            "responseFormat": {"type": "json_object"},
        }

        try:
            result = await llm_service.generate(
                prompt_node_key="manuscript.extract_entities",
                input_params=input_params,
                model=model,
                response_format={"type": "json_object"},
            )
            llm_data = json.loads(result["text"])
            llm_entities = llm_data.get("entities", [])

            # Merge: prefer LLM entities but keep regex ones not found by LLM
            llm_names = {(e["entity_type"], e["entity_name"]) for e in llm_entities}
            merged = list(llm_entities)
            for re_entity in regex_entities:
                key = (re_entity["entity_type"], re_entity["entity_name"])
                if key not in llm_names:
                    merged.append(re_entity)

            return {
                "entities": merged,
                "total_count": len(merged),
                "by_type": self._group_by_type(merged),
                "method": "regex+llm",
            }
        except (json.JSONDecodeError, Exception) as e:
            logger.warning(f"LLM entity extraction failed: {e}, using regex only")
            return {
                "entities": regex_entities,
                "total_count": len(regex_entities),
                "by_type": self._group_by_type(regex_entities),
                "method": "regex",
            }

    async def build_index(
        self,
        entities: List[dict],
        text: str,
        index_name: str = "default",
    ) -> dict:
        """
        Build a searchable index from entity extractions.
        Creates an inverted index: entity_name -> list of positions in text.
        """
        index: Dict[str, dict] = {}

        for entity in entities:
            name = entity.get("entity_name", "")
            etype = entity.get("entity_type", "unknown")

            if name not in index:
                index[name] = {
                    "entity_type": etype,
                    "occurrences": [],
                    "total_occurrences": 0,
                }

            occurrence = {
                "position_start": entity.get("position_start", 0),
                "position_end": entity.get("position_end", 0),
                "context_snippet": entity.get("context_snippet", ""),
            }
            index[name]["occurrences"].append(occurrence)
            index[name]["total_occurrences"] = len(index[name]["occurrences"])

        # Sort entities by occurrence count (most frequent first)
        sorted_index = dict(
            sorted(index.items(), key=lambda x: x[1]["total_occurrences"], reverse=True)
        )

        logger.info(f"Built index '{index_name}' with {len(sorted_index)} entries")

        return {
            "index_name": index_name,
            "total_entries": len(sorted_index),
            "index": sorted_index,
            "entity_types": self._count_by_type(entities),
        }

    async def search_index(
        self,
        query: str,
        index: Dict[str, dict],
        top_k: int = 10,
    ) -> dict:
        """
        Search the manuscript index for entities matching the query.
        Supports partial name matching.
        """
        results = []

        for entity_name, entity_data in index.items():
            # Case-insensitive partial matching
            if query.lower() in entity_name.lower():
                results.append({
                    "entity_name": entity_name,
                    "entity_type": entity_data["entity_type"],
                    "total_occurrences": entity_data["total_occurrences"],
                    "occurrences": entity_data["occurrences"][:5],  # limit to 5 samples
                    "score": 1.0 if query == entity_name else 0.7,
                })

        # Also search in context snippets
        for entity_name, entity_data in index.items():
            for occ in entity_data.get("occurrences", []):
                snippet = occ.get("context_snippet", "")
                if query.lower() in snippet.lower():
                    already_added = any(r["entity_name"] == entity_name for r in results)
                    if not already_added:
                        results.append({
                            "entity_name": entity_name,
                            "entity_type": entity_data["entity_type"],
                            "total_occurrences": entity_data["total_occurrences"],
                            "occurrences": [occ],
                            "score": 0.5,
                        })
                        break

        # Sort by score descending, then by occurrence count
        results.sort(key=lambda x: (x["score"], x["total_occurrences"]), reverse=True)
        results = results[:top_k]

        return {
            "query": query,
            "total_results": len(results),
            "results": results,
        }

    def _group_by_type(self, entities: List[dict]) -> dict:
        """Group entities by their type."""
        grouped: Dict[str, int] = {}
        for e in entities:
            etype = e.get("entity_type", "unknown")
            grouped[etype] = grouped.get(etype, 0) + 1
        return grouped

    def _count_by_type(self, entities: List[dict]) -> dict:
        """Count entities by type."""
        return self._group_by_type(entities)


# Global singleton
manuscript_service = ManuscriptService()
