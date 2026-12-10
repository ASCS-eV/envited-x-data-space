/** Display helpers shared by the browse + detail pages. */

const ASSET_TYPE_LABELS: Record<string, string> = {
  HdMap: 'HD Map',
  EnvironmentModel: 'Environment Model',
  OsiTrace: 'OSI Trace',
  Scenario: 'Scenario',
  SurfaceModel: 'Surface Model',
}

/** 'HdMap' → 'HD Map'; unknown types get camelCase split ('SensorData' → 'Sensor Data'). */
export const assetTypeLabel = (type: string): string =>
  ASSET_TYPE_LABELS[type] ?? type.replace(/([a-z0-9])([A-Z])/g, '$1 $2')

/** 'hdmap:hasQuantity' → 'Quantity'; 'numberTrafficLights' → 'Number Traffic Lights'. */
export const humanizeLdKey = (key: string): string => {
  const local = key.includes(':') ? key.slice(key.indexOf(':') + 1) : key
  const spaced = local
    .replace(/^has(?=[A-Z])/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

export const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 'B'
  for (const next of units) {
    if (value < 1024) break
    value /= 1024
    unit = next
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${unit}`
}

/** 'abcdef0123…456789' style middle truncation for hashes. */
export const truncateMiddle = (value: string, head = 10, tail = 6): string =>
  value.length <= head + tail + 1 ? value : `${value.slice(0, head)}…${value.slice(-tail)}`

export const formatDate = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
