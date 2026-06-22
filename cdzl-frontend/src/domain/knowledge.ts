/** Knowledge entity type options for select dropdowns */
export const KNOWLEDGE_ENTITY_TYPE_OPTIONS = [
  { label: '人物', value: 'character' },
  { label: '地点', value: 'location' },
] as const

/** Location type options */
export const LOCATION_TYPE_OPTIONS = [
  { label: '城市', value: 'city' },
  { label: '区域', value: 'region' },
  { label: '建筑', value: 'building' },
  { label: '势力', value: 'faction' },
  { label: '领域', value: 'realm' },
] as const

/** Get importance options based on entity type */
export const getKnowledgeImportanceOptions = (entityType?: string | null) => {
  if (entityType === 'character') {
    return [
      { label: '主角', value: 'primary' },
      { label: '重要配角', value: 'secondary' },
      { label: '次要人物', value: 'minor' },
    ]
  }
  if (entityType === 'location') {
    return [
      { label: '核心地点', value: 'core' },
      { label: '重要地点', value: 'important' },
      { label: '一般地点', value: 'normal' },
    ]
  }
  return []
}
