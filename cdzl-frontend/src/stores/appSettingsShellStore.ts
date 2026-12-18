import { defineStore } from 'pinia'
import { ref } from 'vue'

export const useAppSettingsShellStore = defineStore('appSettingsShell', () => {
  const visible = ref(false)
  const activeSectionId = ref('appearance')
  return { visible, activeSectionId }
})
