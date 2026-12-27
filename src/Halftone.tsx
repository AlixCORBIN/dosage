import { useEffect, useRef } from 'react'
import { AXES, CENTERS, PALETTES, RADIUS, SIZE, css, inkOf, ratesAt, type Axis } from './model'
import { useTheme } from './theme'

const ANGLE: Record<Axis, number> = { micro: 0, macro: 15, meso: 75 }
const CELL = 9

/** La trame du schéma : la taille des points est le taux à cet endroit. */
export function Halftone() {
  const ref = useRef<HTMLCanvasElement>(null)
  const theme = useTheme()
  useEffect(() => {
    const canvas = ref.current!
    let width = 0
    const draw = () => {
      const w = Math.round(canvas.clientWidth * Math.min(2, devicePixelRatio))
      if (!w || w === width) return
      width = w
      canvas.width = w
      canvas.height = Math.round((w * SIZE[1]) / SIZE[0])
      const ctx = canvas.getContext('2d')!
      ctx.scale(w / SIZE[0], w / SIZE[0])
      // Un tracé par encre : ses points et son contour.
      const plates = AXES.map(({ id }) => {
        const [cx, cy] = CENTERS[id]
        const a = (ANGLE[id] * Math.PI) / 180
        const [cos, sin] = [Math.cos(a), Math.sin(a)]
        const dots = new Path2D()
        const n = Math.ceil(RADIUS / CELL) + 1
        for (let i = -n; i <= n; i++)
          for (let j = -n; j <= n; j++) {
            const x = cx + (i * cos - j * sin) * CELL
            const y = cy + (i * sin + j * cos) * CELL
            const rate = ratesAt([x, y])[id]
            if (!rate) continue
            const r = CELL * 0.74 * Math.sqrt(rate / 100)
            dots.moveTo(x + r, y)
            dots.arc(x, y, r, 0, 7)
          }
        const circle = new Path2D()
        circle.arc(cx, cy, RADIUS, 0, 7)
        return { id, dots, circle }
      })
      // D'abord chaque encre seule, puis les superpositions par-dessus, de deux à trois encres.
      for (const k of [1, 2, 4, 3, 5, 6, 7]) {
        const used = plates.filter((_, i) => k & (1 << i))
        ctx.save()
        for (const p of used) ctx.clip(p.circle)
        for (const p of used.slice(1)) ctx.clip(p.dots)
        ctx.fillStyle = css(PALETTES[theme][k])
        ctx.fill(used[0].dots)
        ctx.restore()
      }
      ctx.lineWidth = 3
      for (const { id } of AXES) {
        ctx.beginPath()
        ctx.arc(CENTERS[id][0], CENTERS[id][1], RADIUS - 1.5, 0, 7)
        ctx.strokeStyle = css(inkOf(id, theme))
        ctx.stroke()
      }
    }
    const ro = new ResizeObserver(draw)
    ro.observe(canvas)
    return () => ro.disconnect()
  }, [theme])
  return <canvas ref={ref} aria-hidden="true" />
}
