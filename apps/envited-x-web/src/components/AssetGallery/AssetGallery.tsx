import { cn } from '@envited-x-data-space/design-system'
import { useState } from 'react'

import { AssetVisual } from '../AssetVisual'

interface AssetGalleryProps {
  /** Public preview image URLs (may be empty — falls back to the seeded gradient). */
  images: string[]
  seed: string
  assetType: string | null
}

/**
 * Hero gallery for the asset detail page: first public preview image large,
 * thumbnails when there are several. Images that fail to load (e.g. listings
 * uploaded before public-artifact extraction existed) drop out gracefully.
 */
export const AssetGallery = ({ images, seed, assetType }: AssetGalleryProps) => {
  const [activeSrc, setActiveSrc] = useState<string | null>(null)
  const [failed, setFailed] = useState<string[]>([])

  const usable = images.filter(src => !failed.includes(src))
  if (usable.length === 0) {
    return <AssetVisual seed={seed} assetType={assetType} className="aspect-[16/10] w-full rounded-xl" />
  }
  const current = activeSrc && usable.includes(activeSrc) ? activeSrc : usable[0]
  const markFailed = (src: string) => setFailed(prev => (prev.includes(src) ? prev : [...prev, src]))

  return (
    <div className="space-y-3">
      <img
        src={current}
        alt="Asset preview"
        className="aspect-[16/10] w-full rounded-xl border border-slate-200 bg-slate-50 object-cover"
        onError={() => markFailed(current)}
      />
      {usable.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {usable.map(src => (
            <button
              key={src}
              type="button"
              onClick={() => setActiveSrc(src)}
              className={cn(
                'h-16 w-24 shrink-0 overflow-hidden rounded-lg border',
                src === current
                  ? 'border-brand-600 ring-1 ring-brand-600'
                  : 'border-slate-200 opacity-75 hover:opacity-100',
              )}
            >
              <img src={src} alt="" className="h-full w-full object-cover" onError={() => markFailed(src)} />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
