/**
 * Cast Store — PlotPilot cast/character management state
 * Manages characters, relations, and cast dashboard
 */
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

export interface CastCharacter {
  id: string
  novelId: string
  name: string
  aliases: string[]
  role: 'protagonist' | 'antagonist' | 'supporting' | 'minor' | 'cameo'
  gender: string
  age?: string
  description: string
  personality: string[]
  goals: string[]
  backstory?: string
  chapterIntroduced?: number
  status: 'active' | 'inactive' | 'deceased' | 'unknown'
  avatar?: string
  tags: string[]
  createdAt?: string
  updatedAt?: string
}

export interface CastRelation {
  id: string
  novelId: string
  sourceId: string
  targetId: string
  type: RelationType
  label: string
  description?: string
  strength: number  // 0-1
  chapterEstablished?: number
  isActive: boolean
}

export type RelationType =
  | 'family' | 'friend' | 'enemy' | 'lover'
  | 'mentor' | 'colleague' | 'rival' | 'ally'
  | 'neutral' | 'other'

export interface CastStats {
  totalCharacters: number
  activeCharacters: number
  byRole: Record<string, number>
  totalRelations: number
  relationDensity: number
}

export const RELATION_TYPE_OPTIONS: { label: string; value: RelationType }[] = [
  { label: '家人', value: 'family' },
  { label: '朋友', value: 'friend' },
  { label: '敌人', value: 'enemy' },
  { label: '恋人', value: 'lover' },
  { label: '导师', value: 'mentor' },
  { label: '同事', value: 'colleague' },
  { label: '竞争对手', value: 'rival' },
  { label: '盟友', value: 'ally' },
  { label: '中立', value: 'neutral' },
  { label: '其他', value: 'other' },
]

export const ROLE_OPTIONS: { label: string; value: CastCharacter['role'] }[] = [
  { label: '主角', value: 'protagonist' },
  { label: '反派', value: 'antagonist' },
  { label: '配角', value: 'supporting' },
  { label: '次要角色', value: 'minor' },
  { label: '客串', value: 'cameo' },
]

export const CHARACTER_STATUS_OPTIONS: { label: string; value: CastCharacter['status'] }[] = [
  { label: '活跃', value: 'active' },
  { label: '非活跃', value: 'inactive' },
  { label: '已故', value: 'deceased' },
  { label: '未知', value: 'unknown' },
]

export const useCastStore = defineStore('plot-cast', () => {
  const characters = ref<CastCharacter[]>([])
  const relations = ref<CastRelation[]>([])
  const loading = ref(false)
  const selectedCharacterId = ref<string | null>(null)

  const selectedCharacter = computed(() =>
    characters.value.find(c => c.id === selectedCharacterId.value) || null
  )

  const characterRelations = computed(() => {
    if (!selectedCharacterId.value) return []
    return relations.value.filter(
      r => r.sourceId === selectedCharacterId.value || r.targetId === selectedCharacterId.value
    )
  })

  const charactersByRole = computed(() => {
    const map: Record<string, CastCharacter[]> = {}
    characters.value.forEach(c => {
      if (!map[c.role]) map[c.role] = []
      map[c.role].push(c)
    })
    return map
  })

  const protagonists = computed(() =>
    characters.value.filter(c => c.role === 'protagonist')
  )

  const castStats = computed<CastStats>(() => ({
    totalCharacters: characters.value.length,
    activeCharacters: characters.value.filter(c => c.status === 'active').length,
    byRole: {
      protagonist: characters.value.filter(c => c.role === 'protagonist').length,
      antagonist: characters.value.filter(c => c.role === 'antagonist').length,
      supporting: characters.value.filter(c => c.role === 'supporting').length,
      minor: characters.value.filter(c => c.role === 'minor').length,
      cameo: characters.value.filter(c => c.role === 'cameo').length,
    },
    totalRelations: relations.value.length,
    relationDensity: characters.value.length > 1
      ? relations.value.length / (characters.value.length * (characters.value.length - 1) / 2)
      : 0,
  }))

  function setCharacters(data: CastCharacter[]) {
    characters.value = data
  }

  function addCharacter(c: CastCharacter) {
    characters.value.push(c)
  }

  function updateCharacter(id: string, updates: Partial<CastCharacter>) {
    const c = characters.value.find(c => c.id === id)
    if (c) Object.assign(c, updates)
  }

  function removeCharacter(id: string) {
    characters.value = characters.value.filter(c => c.id !== id)
    relations.value = relations.value.filter(
      r => r.sourceId !== id && r.targetId !== id
    )
    if (selectedCharacterId.value === id) selectedCharacterId.value = null
  }

  function setRelations(data: CastRelation[]) {
    relations.value = data
  }

  function addRelation(r: CastRelation) {
    relations.value.push(r)
  }

  function removeRelation(id: string) {
    relations.value = relations.value.filter(r => r.id !== id)
  }

  function selectCharacter(id: string | null) {
    selectedCharacterId.value = id
  }

  function reset() {
    characters.value = []
    relations.value = []
    selectedCharacterId.value = null
  }

  return {
    characters, relations, loading, selectedCharacterId,
    selectedCharacter, characterRelations, charactersByRole,
    protagonists, castStats,
    setCharacters, addCharacter, updateCharacter, removeCharacter,
    setRelations, addRelation, removeRelation,
    selectCharacter, reset,
  }
})
