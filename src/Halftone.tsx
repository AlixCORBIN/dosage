import { useEffect, useRef } from 'react'
import { AXES, CENTERS, INKS, RADIUS, SIZE, css, ratesAt, type Axis } from './model'

const ANGLE: Record<Axis, number> = { micro: 0, macro: 15, meso: 75 }
const CELL = 9

/** La trame du schéma : la taille des points est le taux à cet endroit. */
export function Halftone() {
  const ref = useRef<HTMLCanvasElement>(null)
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
      ctx.globalCompositeOperation = 'multiply'
      for (const { id } of AXES) {
        const [cx, cy] = CENTERS[id]
        const a = (ANGLE[id] * Math.PI) / 180
        const [cos, sin] = [Math.cos(a), Math.sin(a)]
        ctx.save()
        ctx.beginPath()
        ctx.arc(cx, cy, RADIUS, 0, 7)
        ctx.clip()
        // Un seul tracé par encre, pour que deux points voisins ne se multiplient pas entre eux.
        ctx.beginPath()
        const n = Math.ceil(RADIUS / CELL) + 1
        for (let i = -n; i <= n; i++)
          for (let j = -n; j <= n; j++) {
            const x = cx + (i * cos - j * sin) * CELL
            const y = cy + (i * sin + j * cos) * CELL
            const rate = ratesAt([x, y])[id]
            if (!rate) continue
            const r = CELL * 0.74 * Math.sqrt(rate / 100)
            ctx.moveTo(x + r, y)
            ctx.arc(x, y, r, 0, 7)
          }
        ctx.fillStyle = css(INKS[id])
        ctx.fill()
        ctx.restore()
        ctx.beginPath()
        ctx.arc(cx, cy, RADIUS - 1.5, 0, 7)
        ctx.lineWidth = 3
        ctx.strokeStyle = css(INKS[id])
        ctx.stroke()
      }
    }
    const ro = new ResizeObserver(draw)
    ro.observe(canvas)
    return () => ro.disconnect()
  }, [])
  return <canvas ref={ref} aria-hidden="true" />
}
