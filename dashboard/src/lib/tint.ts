import { useSyncExternalStore } from 'react'

export const TINTS = ['aurora', 'sunset', 'ocean', 'forest', 'rose'] as const
export type Tint = (typeof TINTS)[number]
/** Swatch gradients used by the picker (same hues as the CSS in index.css). */
export const TINT_SWATCH: Record<Tint, string> = {
  aurora: 'linear-gradient(135deg, #5b8cff, #b36bff 55%, #38d9f5)',
  sunset: 'linear-gradient(135deg, #ff8a3d, #ff4d8d 55%, #ffd24a)',
  ocean: 'linear-gradient(135deg, #1fa2ff, #12d8fa 55%, #3b6cf6)',
  forest: 'linear-gradient(135deg, #22c55e, #14b8a6 55%, #a3e635)',
  rose: 'linear-gradient(135deg, #fb7185, #e879f9 55%, #fda4af)',
}

const KEY = 'panel-tint'
const listeners = new Set<() => void>()
const read = (): Tint => {
  try {
    const v = localStorage.getItem(KEY) as Tint | null
    if (v && (TINTS as readonly string[]).includes(v)) return v
  } catch {
    /* storage unavailable */
  }
  return 'aurora'
}
export const applyTint = (t: Tint = read()) => {
  if (typeof document !== 'undefined') document.documentElement.dataset.tint = t
}
export const setTint = (t: Tint) => {
  try {
    localStorage.setItem(KEY, t)
  } catch {
    /* ignore */
  }
  applyTint(t)
  listeners.forEach(l => l())
}
const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => listeners.delete(cb)
}
export const useTint = (): Tint => useSyncExternalStore(subscribe, read, () => 'aurora' as Tint)
