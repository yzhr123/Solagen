import { useEffect, useRef } from 'react'

export const LENS_FILTER_ID = 'apple-glass-lens'

/**
 * Generates a circular displacement map for lens refraction and injects
 * it into an inline SVG filter referenced via `backdrop-filter: url(#apple-glass-lens)`.
 *
 * The displacement map simulates spherical glass refraction:
 * - Center: no displacement (light passes straight through)
 * - Edges: inward displacement (light bends toward normal, creating magnification)
 *
 * Must be rendered once in the component tree (typically near the orb).
 */
export function AppleLensFilter() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const SIZE = 256 // fixed resolution — scales via objectBoundingBox
    canvas.width = SIZE
    canvas.height = SIZE

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const cx = SIZE / 2
    const cy = SIZE / 2
    const radius = SIZE / 2

    const imageData = ctx.createImageData(SIZE, SIZE)
    const data = imageData.data

    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const idx = (y * SIZE + x) * 4

        const dx = x - cx
        const dy = y - cy
        const dist = Math.sqrt(dx * dx + dy * dy) / radius // 0 at center, 1 at edge

        if (dist >= 1) {
          // Outside lens: neutral (no displacement)
          data[idx] = 128      // R
          data[idx + 1] = 128  // G
          data[idx + 2] = 128  // B
          data[idx + 3] = 255  // A
          continue
        }

        // Spherical profile: smooth outward displacement (magnifying effect)
        // Uses cosine curve for natural spherical lens profile
        const t = 1 - Math.cos(dist * Math.PI / 2)
        // Displacement vector: points outward (away from center)
        // R channel: X displacement (128 = neutral)
        // G channel: Y displacement (128 = neutral)
        const normX = dist > 0.001 ? dx / (dist * radius) : 0
        const normY = dist > 0.001 ? dy / (dist * radius) : 0

        // Scale displacement: stronger at edges, 0 at center
        const displacement = t * 30 // max ~30px magnitude on 256px map

        // OUTWARD displacement → magnifying effect
        // R < 128 at left edge → source is further left → content stretches outward
        const rVal = 128 + normX * displacement
        const gVal = 128 + normY * displacement

        data[idx] = Math.max(0, Math.min(255, Math.round(rVal)))
        data[idx + 1] = Math.max(0, Math.min(255, Math.round(gVal)))
        data[idx + 2] = 0
        data[idx + 3] = 255
      }
    }

    ctx.putImageData(imageData, 0, 0)

    const dataUrl = canvas.toDataURL()

    // Update the SVG filter's feImage href
    const feImageEl = document.querySelector(`#${LENS_FILTER_ID} feImage`) as SVGImageElement | null
    if (feImageEl) {
      feImageEl.setAttributeNS('http://www.w3.org/1999/xlink', 'href', dataUrl)
    }
  }, [])

  return (
    <>
      {/* Hidden canvas for displacement map generation */}
      <canvas ref={canvasRef} style={{ display: 'none' }} />

      {/* SVG filter referenced via backdrop-filter: url(#apple-glass-lens) */}
      <svg
        width="0"
        height="0"
        style={{ position: 'fixed', top: 0, left: 0, pointerEvents: 'none' }}
      >
        <defs>
          <filter
            id={LENS_FILTER_ID}
            filterUnits="objectBoundingBox"
            colorInterpolationFilters="sRGB"
            x="0"
            y="0"
            width="1"
            height="1"
          >
            <feImage
              id={`${LENS_FILTER_ID}-map`}
              result="displacement-map"
              width="1"
              height="1"
              preserveAspectRatio="xMidYMid meet"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="displacement-map"
              scale="0.5"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </defs>
      </svg>
    </>
  )
}
