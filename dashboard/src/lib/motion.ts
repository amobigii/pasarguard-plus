import { useSyncExternalStore } from 'react'
import type { Transition, Variants } from 'motion/react'

/** Shared easing + spring presets so every animation in the panel feels the same. */
export const EASE_OUT = [0.22, 1, 0.36, 1] as const
export const SPRING: Transition = { type: 'spring', stiffness: 420, damping: 34, mass: 0.8 }
export const SPRING_SOFT: Transition = { type: 'spring', stiffness: 260, damping: 28, mass: 0.9 }

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE_OUT } },
}

export const scaleIn: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  show: { opacity: 1, scale: 1, transition: SPRING_SOFT },
}

export const listContainer: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05, delayChildren: 0.04 } },
}

/* ---------------- animation preference (on / off) ---------------- */

const KEY = 'panel-motion'
type Pref = 'on' | 'off'
const listeners = new Set<() => void>()

function osPrefersReduced(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function read(): Pref {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'on' || v === 'off') return v
  } catch {
    /* storage unavailable */
  }
  return osPrefersReduced() ? 'off' : 'on'
}

export function applyMotionAttribute(pref: Pref = read()) {
  if (typeof document !== 'undefined') document.documentElement.dataset.motion = pref
}

export function setMotionPreference(pref: Pref) {
  try {
    localStorage.setItem(KEY, pref)
  } catch {
    /* ignore */
  }
  applyMotionAttribute(pref)
  listeners.forEach(l => l())
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

/** true when animations are enabled (user choice first, OS "reduce motion" as the default). */
export function useMotionEnabled(): boolean {
  return useSyncExternalStore(subscribe, () => read() === 'on', () => true)
}
