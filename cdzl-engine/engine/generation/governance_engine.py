"""
GovernanceEngine — 质量护栏与契约检查

对标 cdzl-plotpilot/src/modules/generation/engines/governance-engine.service.ts (407行)

功能：
- 7 维度加权质量护栏检查
- 优先调用 cdzl-engine guardrail API
- 降级：本地启发式检查（正则+统计，零 LLM 调用）
"""

from __future__ import annotations

import logging
import re
from typing import Any, Dict, List, Optional

import aiohttp

from ...domain.value_objects import (
    ContractResult,
    RuleCheckResult,
)
from ...shared.enums import GUARDRAIL_CHECK_URL, GUARDRAIL_WEIGHTS

logger = logging.getLogger(__name__)


class GovernanceEngine:
    """治理引擎 — 质量护栏执行"""

    def __init__(self):
        self._guardrail_weights = GUARDRAIL_WEIGHTS

    async def enforce_contract(
        self,
        chapter_content: str,
        chapter_number: int = 0,
        novel_context: Optional[Dict[str, Any]] = None,
    ) -> ContractResult:
        """执行全部契约检查"""
        if not chapter_content or len(chapter_content) < 200:
            return ContractResult(
                passed=True,
                overall_score=100.0,
                rule_results=[],
                violation_count=0,
                critical_violations=[],
            )

        # 优先使用 cdzl-engine guardrail API
        try:
            return await self._check_via_engine(chapter_content, chapter_number)
        except Exception as e:
            logger.warning(f"Engine guardrail check failed, using local fallback: {e}")

        # 降级：本地启发式检查
        return self._check_local(chapter_content)

    async def check_guardrails(
        self,
        chapter_content: str,
        chapter_number: int = 0,
    ) -> ContractResult:
        """运行 7 个质量护栏检查"""
        return await self.enforce_contract(chapter_content, chapter_number)

    async def _check_via_engine(
        self, content: str, chapter_number: int
    ) -> ContractResult:
        """通过 cdzl-engine guardrail API 检查"""
        async with aiohttp.ClientSession() as session:
            async with session.post(
                GUARDRAIL_CHECK_URL,
                json={
                    "text": content,
                    "context": {"chapter_number": chapter_number},
                },
            ) as resp:
                if resp.status != 200:
                    raise RuntimeError(f"Guardrail API responded {resp.status}")

                data = await resp.json()
                results = data.get("results", [])

                rule_results = [
                    RuleCheckResult(
                        rule_name=r.get("name", "unknown"),
                        passed=r.get("score", 80) >= 70,
                        score=r.get("score", 80),
                        issues=r.get("issues", []),
                    )
                    for r in results
                ]

                critical_violations = []
                weighted_sum = 0.0
                total_weight = 0.0

                for r in results:
                    weight = self._guardrail_weights.get(r.get("name", ""), 0.1)
                    weighted_sum += (r.get("score", 80) or 80) * weight
                    total_weight += weight

                    if (r.get("score", 100) or 100) < 40:
                        critical_violations.append(
                            f"{r.get('name', 'unknown')}: {'；'.join(r.get('issues', []))}"
                        )

                overall_score = (
                    round(weighted_sum / total_weight)
                    if total_weight > 0
                    else data.get("overall_score", 80)
                )

                return ContractResult(
                    passed=data.get("passed", True) and overall_score >= 70,
                    overall_score=float(overall_score),
                    rule_results=rule_results,
                    violation_count=sum(1 for r in rule_results if not r.passed),
                    critical_violations=critical_violations,
                )

    def _check_local(self, content: str) -> ContractResult:
        """本地启发式检查（降级方案，零 LLM 调用）"""
        rule_results: List[RuleCheckResult] = []
        critical_violations: List[str] = []

        # 1. 语言风格
        lang = self._check_language_style(content)
        rule_results.append(lang)
        if not lang.passed and lang.score < 40:
            critical_violations.append(f"language_style: {'；'.join(lang.issues)}")

        # 2. 情节密度
        density = self._check_plot_density(content)
        rule_results.append(density)
        if not density.passed and density.score < 40:
            critical_violations.append(f"plot_density: {'；'.join(density.issues)}")

        # 3. 节奏
        rhythm = self._check_rhythm(content)
        rule_results.append(rhythm)

        # 4. 命名规范
        naming = self._check_naming(content)
        rule_results.append(naming)

        # 5. 视角控制
        viewpoint = self._check_viewpoint(content)
        rule_results.append(viewpoint)

        # 6. 宏观节奏
        pacing = self._check_macro_pacing(content)
        rule_results.append(pacing)

        # 7. 角色一致性 — 本地启发式检查
        char_consistency = self._check_character_consistency(content)
        rule_results.append(char_consistency)
        if not char_consistency.passed and char_consistency.score < 40:
            critical_violations.append(f"character_consistency: {'；'.join(char_consistency.issues)}")

        passed = all(r.passed for r in rule_results)
        weighted_sum = 0.0
        total_weight = 0.0
        for r in rule_results:
            w = self._guardrail_weights.get(r.rule_name, 0.1)
            weighted_sum += r.score * w
            total_weight += w

        overall_score = round(weighted_sum / total_weight) if total_weight > 0 else 80

        return ContractResult(
            passed=passed,
            overall_score=float(overall_score),
            rule_results=rule_results,
            violation_count=sum(1 for r in rule_results if not r.passed),
            critical_violations=critical_violations,
        )

    # ==================== 本地启发式检查器 ====================

    def _check_language_style(self, content: str) -> RuleCheckResult:
        issues = []

        # 播音腔检测
        broadcast_patterns = [
            r'总而言之[，,]', r'综上所述[，,]', r'不可否认[，,]',
            r'显而易见[，,]', r'众所周知[，,]', r'毋庸置疑[，,]',
        ]
        broadcast_count = 0
        for p in broadcast_patterns:
            matches = re.findall(p, content)
            broadcast_count += len(matches)
        if broadcast_count >= 3:
            issues.append(f"播音腔词汇出现{broadcast_count}次，建议口语化处理")

        # "的"字黏连度
        de_count = len(re.findall(r'的', content))
        de_rate = de_count / len(content) if content else 0
        if de_rate > 0.04:
            issues.append(f'"的"字密度过高 ({de_rate*100:.1f}%)，建议精简修饰')

        # 主语单调检测
        ta_starts = len(re.findall(r'^[他她]', content, re.MULTILINE))
        sentences = [s.strip() for s in re.split(r'[。！？\n]', content) if len(s.strip()) > 5]
        if ta_starts > 0 and len(sentences) > 10 and ta_starts / len(sentences) > 0.4:
            issues.append(f'主语单调：{int(ta_starts/len(sentences)*100)}% 句子以"他/她"起手')

        score = max(0, 100 - len(issues) * 15)
        return RuleCheckResult(
            rule_name="language_style", passed=score >= 70, score=float(score), issues=issues
        )

    def _check_plot_density(self, content: str) -> RuleCheckResult:
        issues = []
        word_count = len(re.sub(r'\s', '', content))

        scene_markers = re.findall(r'[#*\-]{3,}|场景[一二三四五六七八九十]', content)
        scene_count = len(scene_markers) if scene_markers else 1

        if word_count > 3000 and scene_count < 2:
            issues.append("场景较少，建议拆分场景增强节奏感")
        if word_count < 1000:
            issues.append(f"字数过少 ({word_count}字)")
        if word_count > 15000:
            issues.append(f"字数过多 ({word_count}字)")

        dialogue_count = len(re.findall(r'[""「」][^""「」]{3,}[""「」]', content))
        if word_count > 2000 and dialogue_count == 0:
            issues.append("缺少对话互动")

        score = max(0, 100 - len(issues) * 15)
        return RuleCheckResult(
            rule_name="plot_density", passed=score >= 70, score=float(score), issues=issues
        )

    def _check_rhythm(self, content: str) -> RuleCheckResult:
        issues = []

        sentences = [s.strip() for s in re.split(r'[。！？\n]', content) if len(s.strip()) > 0]
        if len(sentences) > 10:
            lengths = [len(s) for s in sentences]
            avg = sum(lengths) / len(lengths)
            variance = sum((l - avg) ** 2 for l in lengths) / len(lengths)
            if variance < 20 and avg > 15:
                issues.append(f"句长过于均匀 (方差{variance:.1f})，建议长短句交错")

        paragraphs = re.split(r'\n{2,}', content)
        for i, p in enumerate(paragraphs):
            if len(p) > 500:
                issues.append(f"第{i+1}段过长 ({len(p)}字)，建议拆分")
                break

        score = max(0, 100 - len(issues) * 12)
        return RuleCheckResult(
            rule_name="rhythm", passed=score >= 70, score=float(score), issues=issues
        )

    def _check_naming(self, content: str) -> RuleCheckResult:
        issues = []

        mixed = re.findall(r'[\u4e00-\u9fa5][a-zA-Z]{2,}[\u4e00-\u9fa5]', content)
        if len(mixed) >= 3:
            issues.append(f"中英文混用{len(mixed)}处: {', '.join(mixed[:3])}")

        score = max(0, 100 - len(issues) * 10)
        return RuleCheckResult(
            rule_name="naming", passed=score >= 70, score=float(score), issues=issues
        )

    def _check_viewpoint(self, content: str) -> RuleCheckResult:
        issues = []

        sentences = [s.strip() for s in re.split(r'[。！？]', content) if len(s.strip()) > 3]
        first_person = sum(1 for s in sentences if '我' in s)
        third_person = sum(1 for s in sentences if re.search(r'[他她它]', s))

        if first_person > 3 and third_person > 3:
            ratio = min(first_person, third_person) / max(first_person, third_person)
            if ratio > 0.3:
                issues.append(f"视角混杂：第一人称{first_person}处，第三人称{third_person}处")

        score = max(0, 100 - len(issues) * 10)
        return RuleCheckResult(
            rule_name="viewpoint", passed=score >= 70, score=float(score), issues=issues
        )

    def _check_macro_pacing(self, content: str) -> RuleCheckResult:
        issues = []
        word_count = len(re.sub(r'\s', '', content))

        first500 = content[:500]
        has_action = bool(re.search(r'[打斗战杀攻逃跑追逐击刺劈砍挥拳脚]', first500))

        if word_count > 2000 and not has_action:
            issues.append("开头500字内缺乏动作/冲突暗示，节奏偏慢")

        score = max(0, 100 - len(issues) * 10)
        return RuleCheckResult(
            rule_name="macro_pacing", passed=score >= 70, score=float(score), issues=issues
        )

    def _check_character_consistency(self, content: str) -> RuleCheckResult:
        """本地启发式角色一致性检查"""
        issues = []

        # 1. 浮动对话检测（无说话人归属的对话）
        dialogue_pattern = re.compile(r'[""「」『』][^""「」『』]{3,}[""「」『』]')
        dialogues = dialogue_pattern.findall(content)
        floating_count = 0
        for d in dialogues:
            pos = content.find(d)
            before = content[max(0, pos - 30):pos]
            if not re.search(r'(说|道|问|答|喊|叫|嚷|低语|吼|喃喃|开口|出声|开口|冷笑|淡笑|叹|开口|怒|骂|喝)', before):
                floating_count += 1

        if floating_count > 3:
            deduction = min(15, (floating_count - 3) * 3)
            issues.append(f"检测到 {floating_count} 处无归属对话（缺少说话人标识）")

        # 2. 同一角色名多种写法检测
        sentences = [s.strip() for s in re.split(r'[。！？\n]', content) if len(s.strip()) > 5]
        name_variants = {}
        for s in sentences:
            names = re.findall(r'[\u4e00-\u9fa5]{2,4}(?:说|道|问|答|喊|叫)', s)
            for n in names:
                base = n[:-1]  # 去掉说话动词
                if base not in name_variants:
                    name_variants[base] = 1
                else:
                    name_variants[base] += 1

        # 3. 性别称谓一致性
        male_titles = len(re.findall(r'他(?:的|们|俩|等|自己)?', content))
        female_titles = len(re.findall(r'她(?:的|们|俩|等|自己)?', content))
        if male_titles > 0 and female_titles > 0:
            # 混用比例检查
            total = male_titles + female_titles
            minority_ratio = min(male_titles, female_titles) / total
            if 0.1 < minority_ratio < 0.4:
                issues.append(f"他/她人称混用：他{male_titles}次 / 她{female_titles}次，确认是否有多个 POV 角色")

        # 4. 情绪一致性（同一段落内情绪突变检测）
        paragraphs = re.split(r'\n{2,}', content)
        abrupt_shifts = 0
        positive_emo = r'(笑|喜|乐|欢|欣|悦|慰|暖|甜|幸|美)'
        negative_emo = r'(哭|怒|悲|哀|恨|惧|恐|忧|愁|苦|痛|伤)'
        for p in paragraphs:
            pos_count = len(re.findall(positive_emo, p))
            neg_count = len(re.findall(negative_emo, p))
            if pos_count >= 2 and neg_count >= 2 and len(p) < 300:
                abrupt_shifts += 1
        if abrupt_shifts >= 2:
            issues.append(f"检测到 {abrupt_shifts} 处段落内情绪突变，可能导致角色情绪不一致")

        score = max(0, 100 - len(issues) * 12)
        return RuleCheckResult(
            rule_name="character_consistency",
            passed=score >= 70,
            score=float(score),
            issues=issues,
        )


# 全局单例
governance_engine = GovernanceEngine()
