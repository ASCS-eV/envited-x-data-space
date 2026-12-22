import { cn } from '@envited-x-data-space/design-system'

import { assetTypeLabel } from '../../common/format'

interface AssetVisualProps {
  /** Stable seed (listing id) — same asset always renders the same visual. */
  seed: string
  assetType: string | null
  className?: string
}

/**
 * Fallback cover for listings without a public preview image: a deterministic
 * gradient derived from the listing id — recognizable per asset, coherent as a set.
 */
const GRADIENTS: Array<[string, string]> = [
  ['#798bb3', '#3a4765'], // periwinkle → deep slate
  ['#5a6f9f', '#7ea0a8'], // steel blue → dusty teal
  ['#848ab7', '#4d5a89'], // lavender blue → indigo
  ['#6b87a8', '#3d5068'], // air force → charcoal blue
  ['#93a1c4', '#5a6f9f'], // powder → steel
  ['#7d92b0', '#565f86'], // fog blue → dusk
]

const hashSeed = (seed: string): number => {
  let hash = 5381
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 33 + seed.charCodeAt(i)) >>> 0
  return hash
}

/** Subtle isometric grid, echoing the map/simulation domain. */
const GRID_SVG = `<svg xmlns='http://www.w3.org/2000/svg' width='48' height='48'><path d='M0 12h48M0 36h48M12 0v48M36 0v48' stroke='white' stroke-opacity='0.12' stroke-width='1'/></svg>`
const GRID_URL = `url("data:image/svg+xml,${encodeURIComponent(GRID_SVG)}")`

export const AssetVisual = ({ seed, assetType, className }: AssetVisualProps) => {
  const hash = hashSeed(seed)
  const [from, to] = GRADIENTS[hash % GRADIENTS.length]
  const angle = 115 + (hash % 60) // 115–174° — varied but always downhill
  return (
    <div
      className={cn('relative flex items-center justify-center overflow-hidden', className)}
      style={{ background: `linear-gradient(${angle}deg, ${from}, ${to})` }}
    >
      <div className="absolute inset-0" style={{ backgroundImage: GRID_URL }} />
      {assetType ? (
        <span className="relative select-none text-2xl font-semibold tracking-wide text-white/60">
          {assetTypeLabel(assetType)}
        </span>
      ) : (
        <span className="relative select-none text-2xl font-semibold tracking-wide text-white/40">Asset</span>
      )}
    </div>
  )
}
