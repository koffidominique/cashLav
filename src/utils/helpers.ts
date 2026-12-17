export const formatInventoryQty = (qty: number, unit: string) => {
  if (qty === 0) return '0'
  const formatted = Math.abs(qty).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })
  return `${formatted} ${unit}`
}

export const isWorkspaceSnapshot = (obj: any): obj is { activeStationId: string; stations: any[]; cashSessions: any[]; plan: any } => {
  return obj && typeof obj === 'object' && 'activeStationId' in obj && 'stations' in obj
}

export const getDefaultStation = (stations: any[], defaultStation: string): string => {
  if (!defaultStation || !stations?.length) return ''
  const found = stations.find((s: any) => s.id === defaultStation)
  return found ? found.name : defaultStation
}