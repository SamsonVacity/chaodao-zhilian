export interface VisNode {
  id: string | number
  label?: string
  title?: string
  color?: string | { background?: string; border?: string }
  size?: number
  shape?: string
  font?: { size?: number; color?: string }
  borderWidth?: number
  [key: string]: any
}

export interface VisEdge {
  id?: string | number
  from: string | number
  to: string | number
  label?: string
  title?: string
  color?: string | { color?: string; opacity?: number }
  width?: number
  arrows?: string | { to?: boolean | { enabled?: boolean } }
  font?: { size?: number; align?: string; color?: string }
}

export interface EChartsNode {
  id: string
  name: string
  symbolSize?: number
  symbol?: string
  itemStyle?: { color?: string; borderColor?: string; borderWidth?: number }
  label?: { show?: boolean; fontSize?: number; color?: string }
  category?: number
  tooltip?: { formatter?: string }
  [key: string]: any
}

export interface EChartsLink {
  source: string
  target: string
  label?: { show?: boolean; formatter?: string; fontSize?: number }
  lineStyle?: { color?: string; width?: number; opacity?: number }
  symbol?: string | [string, string]
}

export interface EChartsGraphData {
  nodes: EChartsNode[]
  links: EChartsLink[]
}

export function convertNode(visNode: VisNode): EChartsNode {
  const node: EChartsNode = { id: String(visNode.id), name: visNode.label || String(visNode.id) }

  if (visNode.size != null) node.symbolSize = visNode.size

  if (visNode.shape) {
    const shapeMap: Record<string, string> = {
      box: 'rect', circle: 'circle', ellipse: 'circle', database: 'rect',
      diamond: 'diamond', dot: 'circle', square: 'rect',
      triangle: 'triangle', triangleDown: 'triangle', star: 'pin',
    }
    node.symbol = shapeMap[visNode.shape] || 'circle'
  }

  if (visNode.color) {
    node.itemStyle = node.itemStyle || {}
    if (typeof visNode.color === 'string') {
      node.itemStyle.color = visNode.color
    } else {
      if (visNode.color.background) node.itemStyle.color = visNode.color.background
      if (visNode.color.border) node.itemStyle.borderColor = visNode.color.border
    }
  }

  if (visNode.borderWidth != null) {
    node.itemStyle = node.itemStyle || {}
    node.itemStyle.borderWidth = visNode.borderWidth
  }

  if (visNode.font) {
    node.label = node.label || { show: true }
    if (visNode.font.size != null) node.label.fontSize = visNode.font.size
    if (visNode.font.color) node.label.color = visNode.font.color
  }

  if (visNode.title) {
    node.tooltip = { formatter: visNode.title }
  }

  const standardKeys = ['id', 'label', 'title', 'color', 'size', 'shape', 'font', 'borderWidth', 'margin']
  for (const key in visNode) {
    if (!standardKeys.includes(key) && visNode[key] !== undefined) {
      ;(node as any)[key] = visNode[key]
    }
  }

  return node
}

export function convertEdge(visEdge: VisEdge): EChartsLink {
  const link: EChartsLink = { source: String(visEdge.from), target: String(visEdge.to) }

  if (visEdge.label) {
    link.label = { show: true, formatter: visEdge.label }
    if (visEdge.font?.size != null) link.label.fontSize = visEdge.font.size
  }

  if (visEdge.color) {
    link.lineStyle = link.lineStyle || {}
    if (typeof visEdge.color === 'string') {
      link.lineStyle.color = visEdge.color
    } else if (visEdge.color.color) {
      link.lineStyle.color = visEdge.color.color
      if (visEdge.color.opacity != null) link.lineStyle.opacity = visEdge.color.opacity
    }
  }

  if (visEdge.width != null) {
    link.lineStyle = link.lineStyle || {}
    link.lineStyle.width = visEdge.width
  }

  if (visEdge.arrows) {
    if (visEdge.arrows === 'to' || visEdge.arrows === 'from') {
      link.symbol = visEdge.arrows === 'to' ? ['none', 'arrow'] : ['arrow', 'none']
    } else if (typeof visEdge.arrows === 'object' && visEdge.arrows.to) {
      link.symbol = ['none', 'arrow']
    }
  }

  if (visEdge.title && !link.label) {
    link.label = { show: false, formatter: visEdge.title }
  }

  return link
}

export function convertGraph(visNodes: VisNode[], visEdges: VisEdge[]): EChartsGraphData {
  return {
    nodes: visNodes.map(convertNode),
    links: visEdges.map(convertEdge),
  }
}
