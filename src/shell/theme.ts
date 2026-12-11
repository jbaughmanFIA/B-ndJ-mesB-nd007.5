import { useEffect } from 'react'
import type { UISchema } from '../schema/ui'

/** Applies the UI schema to CSS custom properties on the root. */
export function useTheme(ui: UISchema) {
  useEffect(() => {
    const r = document.documentElement
    const t = ui.theme
    r.dataset.mode = t.mode
    r.dataset.contrast = t.contrast
    r.dataset.density = ui.density
    r.dataset.motion = t.motion
    r.style.setProperty('--hue', String(t.accentHue))
    r.style.setProperty('--text-scale', String(t.textScale))
    r.style.setProperty('--radius', t.radius === 'sharp' ? '4px' : t.radius === 'round' ? '24px' : '12px')
  }, [ui])
}
