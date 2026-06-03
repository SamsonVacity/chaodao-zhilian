import { defineStore } from 'pinia';
import { ref, computed } from 'vue';

export const useCloudweaveStore = defineStore('cloudweave', () => {
  const projects = ref<any[]>([]);
  const currentProject = ref<any>(null);
  const outline = ref<any>(null);
  const chapters = ref<any[]>([]);
  const characters = ref<any[]>([]);
  const issues = ref<any[]>([]);

  const projectId = computed(() => currentProject.value?.id || '');

  function setProjects(list: any[]) { projects.value = list; }
  function setCurrentProject(p: any) { currentProject.value = p; }
  function setOutline(o: any) { outline.value = o; }
  function setChapters(list: any[]) { chapters.value = list; }
  function setCharacters(list: any[]) { characters.value = list; }
  function setIssues(list: any[]) { issues.value = list; }

  // 缓存：30 秒内不重复请求
  const cache = new Map<string, { data: any; time: number }>();
  function getCached(key: string, ttl = 30000) {
    const entry = cache.get(key);
    if (entry && Date.now() - entry.time < ttl) return entry.data;
    return null;
  }
  function setCache(key: string, data: any) {
    cache.set(key, { data, time: Date.now() });
  }

  return {
    projects, currentProject, outline, chapters, characters, issues, projectId,
    setProjects, setCurrentProject, setOutline, setChapters, setCharacters, setIssues,
    getCached, setCache,
  };
});
