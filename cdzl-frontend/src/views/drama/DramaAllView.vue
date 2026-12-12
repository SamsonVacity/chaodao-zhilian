<script setup lang="ts">
/**
 * 短剧工坊 · 全部项目（/drama/all）
 *
 * 跨项目矩阵：每部剧的「集 × 阶段」五态看板，配一张「哪个阶段卡住的集数最多」的
 * 阶段完成度条。原来是独立的 /drama/progress 整页，页面合并时它的单集视图和
 * 文件视图搬进了项目页的标签（/drama/:id?tab=matrix|files），剩下的跨项目矩阵
 * 单独留在这里——因为「看单部剧」和「看所有剧」本来就是两个视角。
 *
 * 项目页顶栏的项目下拉里有「全部项目」一项，切过来就是这里。
 */
import { useRouter } from 'vue-router'
import DramaBoardPanel from './DramaBoardPanel.vue'

const router = useRouter()

/** 矩阵/单集里点「去处理这一集」：进那个项目页的流水线，并落到那一集 */
function onOpenEpisode(episode: string, projectId: string) {
  router.push(`/drama/${projectId}?tab=pipeline&ep=${encodeURIComponent(episode)}`)
}
</script>

<template>
  <DramaBoardPanel panel="matrix" @open-episode="onOpenEpisode" />
</template>
