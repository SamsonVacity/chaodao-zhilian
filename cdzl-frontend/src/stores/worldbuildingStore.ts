/**
 * Worldbuilding Store — PlotPilot worldbuilding state management
 * Manages world settings, timelines, and lore consistency
 */
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

export interface WorldSetting {
  id: string
  novelId: string
  category: string
  key: string
  value: string
  description?: string
  chapterIntroduced?: number
  isCanon: boolean
  createdAt?: string
  updatedAt?: string
}

export interface TimelineEvent {
  id: string
  novelId: string
  title: string
  description: string
  timestamp: string  // in-story time
  chapter: number
  category: 'historical' | 'current' | 'future' | 'flashback'
  relatedCharacters: string[]
  relatedLocations: string[]
  createdAt?: string
}

export interface LocationDetail {
  id: string
  novelId: string
  name: string
  type: string
  description: string
  parentId?: string
  chapterIntroduced?: number
  significance: string
  state: Record<string, any>
  createdAt?: string
  updatedAt?: string
}

export interface WorldStats {
  totalSettings: number
  totalTimelineEvents: number
  totalLocations: number
  totalCharacters: number
  totalFactions: number
}

export const useWorldbuildingStore = defineStore('plot-worldbuilding', () => {
  const settings = ref<WorldSetting[]>([])
  const timelineEvents = ref<TimelineEvent[]>([])
  const locations = ref<LocationDetail[]>([])
  const novelId = ref<string>('')

  const settingsByCategory = computed(() => {
    const map: Record<string, WorldSetting[]> = {}
    settings.value.forEach(s => {
      if (!map[s.category]) map[s.category] = []
      map[s.category].push(s)
    })
    return map
  })

  const timelineByChapter = computed(() => {
    return [...timelineEvents.value].sort((a, b) =>
      a.chapter - b.chapter || a.timestamp.localeCompare(b.timestamp)
    )
  })

  const canonicalSettings = computed(() =>
    settings.value.filter(s => s.isCanon)
  )

  const locationTree = computed(() => {
    const roots = locations.value.filter(l => !l.parentId)
    return roots.map(root => buildLocationNode(root, locations.value))
  })

  const worldStats = computed<WorldStats>(() => ({
    totalSettings: settings.value.length,
    totalTimelineEvents: timelineEvents.value.length,
    totalLocations: locations.value.length,
    totalCharacters: 0,
    totalFactions: 0,
  }))

  function setNovelId(id: string) {
    novelId.value = id
  }

  function setSettings(data: WorldSetting[]) {
    settings.value = data
  }

  function addSetting(s: WorldSetting) {
    settings.value.push(s)
  }

  function updateSetting(id: string, updates: Partial<WorldSetting>) {
    const s = settings.value.find(s => s.id === id)
    if (s) Object.assign(s, updates)
  }

  function removeSetting(id: string) {
    settings.value = settings.value.filter(s => s.id !== id)
  }

  function setTimelineEvents(data: TimelineEvent[]) {
    timelineEvents.value = data
  }

  function addTimelineEvent(e: TimelineEvent) {
    timelineEvents.value.push(e)
  }

  function setLocations(data: LocationDetail[]) {
    locations.value = data
  }

  function reset() {
    settings.value = []
    timelineEvents.value = []
    locations.value = []
    novelId.value = ''
  }

  return {
    settings, timelineEvents, locations, novelId,
    settingsByCategory, timelineByChapter, canonicalSettings,
    locationTree, worldStats,
    setNovelId, setSettings, addSetting, updateSetting, removeSetting,
    setTimelineEvents, addTimelineEvent,
    setLocations, reset,
  }
})

function buildLocationNode(
  loc: LocationDetail,
  all: LocationDetail[]
): { id: string; name: string; type: string; children: any[] } {
  const children = all
    .filter(l => l.parentId === loc.id)
    .map(child => buildLocationNode(child, all))
  return {
    id: loc.id,
    name: loc.name,
    type: loc.type,
    children,
  }
}
