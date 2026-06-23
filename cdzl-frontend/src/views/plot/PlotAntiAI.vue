<template>
  <div class="plot-subpage">
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>
    <header class="plot-header">
      <button class="back-btn" @click="goBack"><span class="back-arrow">←</span><span class="back-text">返回详情</span></button>
      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList"><span class="breadcrumb-link">墨枢</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack"><span class="breadcrumb-link">{{ novelTitle }}</span></n-breadcrumb-item>
          <n-breadcrumb-item><span class="breadcrumb-current">反AI防御</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">🛡️ 反AI风味防御</h2>

        <div class="tab-bar">
          <button v-for="t in tabs" :key="t.key" class="tab-btn" :class="{ active: activeTab === t.key }" @click="activeTab = t.key">{{ t.label }}</button>
        </div>

        <!-- 规则管理 -->
        <template v-if="activeTab === 'rules'">
          <div class="toolbar">
            <span class="toolbar-title">规则列表（共 {{ rules.length }} 个）</span>
            <el-button size="small" type="primary" @click="openRuleDialog()"><el-icon><Plus /></el-icon>添加规则</el-button>
          </div>
          <div v-if="rules.length === 0" class="empty-area"><div class="empty-icon">📋</div><p>暂无规则</p></div>
          <table v-else class="data-table">
            <thead><tr><th>名称</th><th>类别</th><th>严重度</th><th>正则</th><th>状态</th><th>操作</th></tr></thead>
            <tbody>
              <tr v-for="r in rules" :key="r.id">
                <td>{{ r.name }}</td><td>{{ r.category }}</td>
                <td><el-tag :type="severityTag(r.severity)" size="small">{{ r.severity }}</el-tag></td>
                <td><code>{{ r.regex }}</code></td>
                <td><el-switch v-model="r.is_active" size="small" disabled /></td>
                <td>
                  <el-button size="small" text @click="openRuleDialog(r)">编辑</el-button>
                  <el-button v-if="r.novel_id" size="small" text type="danger" @click="deleteRule(r.id)">删除</el-button>
                </td>
              </tr>
            </tbody>
          </table>
        </template>

        <!-- 白名单 -->
        <template v-if="activeTab === 'whitelist'">
          <div class="toolbar">
            <span class="toolbar-title">白名单（共 {{ whitelist.length }} 条）</span>
            <el-button size="small" type="primary" @click="showWlDialog = true"><el-icon><Plus /></el-icon>添加白名单</el-button>
          </div>
          <div v-if="whitelist.length === 0" class="empty-area"><p>暂无白名单</p></div>
          <table v-else class="data-table">
            <thead><tr><th>文本</th><th>作用域</th><th>原因</th><th>操作</th></tr></thead>
            <tbody>
              <tr v-for="w in whitelist" :key="w.id">
                <td>{{ w.text }}</td><td>{{ w.scope }} {{ w.scope_value || '' }}</td><td>{{ w.reason || '-' }}</td>
                <td><el-button size="small" text type="danger" @click="deleteWhitelist(w.id)">删除</el-button></td>
              </tr>
            </tbody>
          </table>
        </template>

        <!-- 扫描 -->
        <template v-if="activeTab === 'scan'">
          <div class="scan-box">
            <el-input v-model="scanContent" type="textarea" :rows="6" placeholder="粘贴需要扫描的文本..." />
            <div style="margin-top:8px;display:flex;gap:8px">
              <el-input-number v-model="scanChapter" :min="1" placeholder="章节号" />
              <el-button type="primary" @click="doScan" :loading="scanning">🔍 扫描</el-button>
            </div>
          </div>
          <div v-if="scanResult" class="scan-results">
            <div class="scan-stats">
              <span>共命中 <strong>{{ scanResult.total_matches }}</strong> 处</span>
              <span v-for="(v,k) in scanResult.by_severity" :key="k">{{ k }}: {{ v }}</span>
            </div>
            <div v-for="r in scanResult.results" :key="r.id" class="scan-hit">
              <el-tag :type="severityTag(r.severity)" size="small">{{ r.severity }}</el-tag>
              <code>{{ r.matched_text }}</code>
              <span class="scan-pos">位置: {{ r.position }}</span>
            </div>
          </div>
        </template>

        <!-- 统计 -->
        <template v-if="activeTab === 'stats'">
          <div v-if="stats" class="stats-grid">
            <div v-for="ch in stats.by_chapter" :key="ch.chapter_number" class="stats-card">
              <strong>第 {{ ch.chapter_number }} 章</strong>
              <span>总计: {{ ch.total }} | 待处理: {{ ch.pending }} | 已解决: {{ ch.resolved }}</span>
            </div>
          </div>
          <div v-else class="empty-area"><p>暂无统计数据</p></div>
        </template>
      </main>
    </div>

    <!-- 规则弹窗 -->
    <el-dialog v-model="showRuleDialog" :title="editingRule ? '编辑规则' : '创建规则'" width="440px">
      <el-form :model="ruleForm" label-position="top">
        <el-form-item label="名称"><el-input v-model="ruleForm.name" /></el-form-item>
        <el-form-item label="类别"><el-input v-model="ruleForm.category" /></el-form-item>
        <el-form-item label="严重度"><el-select v-model="ruleForm.severity"><el-option v-for="s in ['low','medium','high','critical']" :key="s" :label="s" :value="s" /></el-select></el-form-item>
        <el-form-item label="正则表达式"><el-input v-model="ruleForm.regex" /></el-form-item>
        <el-form-item label="描述"><el-input v-model="ruleForm.description" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showRuleDialog = false">取消</el-button>
        <el-button type="primary" @click="saveRule" :loading="savingRule">保存</el-button>
      </template>
    </el-dialog>

    <!-- 白名单弹窗 -->
    <el-dialog v-model="showWlDialog" title="添加白名单" width="400px">
      <el-form :model="wlForm" label-position="top">
        <el-form-item label="文本"><el-input v-model="wlForm.text" /></el-form-item>
        <el-form-item label="作用域"><el-select v-model="wlForm.scope"><el-option v-for="s in ['chapter','character','scene','global']" :key="s" :label="s" :value="s" /></el-select></el-form-item>
        <el-form-item label="原因"><el-input v-model="wlForm.reason" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showWlDialog = false">取消</el-button>
        <el-button type="primary" @click="saveWhitelist">添加</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Plus, Loading } from '@element-plus/icons-vue'
import { antiAiApi, type AntiAiRule, type WhitelistEntry, type ScanResponse, type AntiAiStats } from '@/api/plot/anti-ai'
import { novelApi } from '@/api/plot-novel'
import { ElMessage } from 'element-plus'

const route = useRoute(); const router = useRouter()
const novelId = route.params.novelId as string
const novelTitle = ref('')
const activeTab = ref('rules')
const tabs = [{ key: 'rules', label: '规则管理' }, { key: 'whitelist', label: '白名单' }, { key: 'scan', label: '扫描检测' }, { key: 'stats', label: '统计数据' }]

const rules = ref<AntiAiRule[]>([])
const whitelist = ref<WhitelistEntry[]>([])
const scanContent = ref('')
const scanChapter = ref(1)
const scanning = ref(false)
const scanResult = ref<ScanResponse | null>(null)
const stats = ref<AntiAiStats | null>(null)

const showRuleDialog = ref(false)
const editingRule = ref<AntiAiRule | null>(null)
const savingRule = ref(false)
const ruleForm = ref({ name: '', category: '', severity: 'medium', regex: '', description: '' })
const showWlDialog = ref(false)
const wlForm = ref({ text: '', scope: 'global', reason: '' })

function severityTag(s: string) { return s === 'critical' ? 'danger' : s === 'high' ? 'warning' : s === 'medium' ? 'primary' : 'info' }

async function load() {
  try {
    const novel = await novelApi.get(novelId); novelTitle.value = novel.title
    await Promise.all([loadRules(), loadWhitelist()])
  } catch (e: any) { ElMessage.error(e.message || '加载失败') }
}
async function loadRules() { try { rules.value = await antiAiApi.listRules(novelId) } catch {} }
async function loadWhitelist() { try { whitelist.value = await antiAiApi.listWhitelist(novelId) } catch {} }
async function loadStats() { try { stats.value = await antiAiApi.getStatistics(novelId) } catch {} }

function openRuleDialog(rule: AntiAiRule | null = null) {
  editingRule.value = rule
  if (rule) ruleForm.value = { name: rule.name, category: rule.category, severity: rule.severity, regex: rule.regex, description: rule.description || '' }
  else ruleForm.value = { name: '', category: '', severity: 'medium', regex: '', description: '' }
  showRuleDialog.value = true
}
async function saveRule() {
  savingRule.value = true
  try {
    if (editingRule.value) await antiAiApi.updateRule(novelId, editingRule.value.id, ruleForm.value)
    else await antiAiApi.createRule(novelId, ruleForm.value)
    showRuleDialog.value = false; ElMessage.success('保存成功'); loadRules()
  } catch (e: any) { ElMessage.error(e.message || '保存失败') }
  finally { savingRule.value = false }
}
async function deleteRule(id: string) { try { await antiAiApi.deleteRule(novelId, id); ElMessage.success('已删除'); loadRules() } catch (e: any) { ElMessage.error(e.message) } }
async function saveWhitelist() { try { await antiAiApi.addWhitelist(novelId, wlForm.value); showWlDialog.value = false; ElMessage.success('已添加'); loadWhitelist() } catch (e: any) { ElMessage.error(e.message) } }
async function deleteWhitelist(id: string) { try { await antiAiApi.deleteWhitelist(novelId, id); ElMessage.success('已删除'); loadWhitelist() } catch (e: any) { ElMessage.error(e.message) } }
async function doScan() {
  scanning.value = true
  try { scanResult.value = await antiAiApi.scan(novelId, { content: scanContent.value, chapterNumber: scanChapter.value }) }
  catch (e: any) { ElMessage.error(e.message || '扫描失败') }
  finally { scanning.value = false }
}

function goToList() { router.push('/plot') }
function goBack() { router.push(`/plot/book/${novelId}/workbench`) }
onMounted(() => { load(); loadStats() })
</script>

<style scoped>
@import './plot-subpage-common.scss';
.tab-bar { display: flex; gap: 4px; margin-bottom: 16px; }
.tab-btn { padding: 6px 16px; border: 1px solid rgba(255,255,255,0.08); border-radius: 6px; background: transparent; color: #ccc; cursor: pointer; }
.tab-btn.active { background: rgba(167,139,250,0.15); border-color: #a78bfa; color: #a78bfa; }
.scan-box { margin-bottom: 20px; }
.scan-results { margin-top: 12px; }
.scan-stats { display: flex; gap: 16px; padding: 8px 12px; background: rgba(167,139,250,0.06); border-radius: 6px; margin-bottom: 12px; }
.scan-hit { display: flex; gap: 8px; align-items: center; padding: 6px 0; border-bottom: 1px solid rgba(255,255,255,0.04); }
.scan-pos { font-size: 11px; color: #666; }
.stats-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; }
.stats-card { padding: 12px; border: 1px solid rgba(255,255,255,0.07); border-radius: 8px; }
.stats-card strong { display: block; margin-bottom: 4px; }
.stats-card span { font-size: 12px; color: #999; }
code { font-size: 12px; color: #fbbf24; word-break: break-all; }
</style>
