import QRCode from 'qrcode'
import { useEffect, useState } from 'react'

// Renders a QR code as inline SVG (crisp on a projector and when printed).
export function QrCode({ value, className, dark = '#0b1022', light = '#ffffff' }: {
  value: string
  className?: string
  dark?: string
  light?: string
}) {
  const [svg, setSvg] = useState('')
  useEffect(() => {
    let cancelled = false
    QRCode.toString(value, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark, light } })
      .then((s) => { if (!cancelled) setSvg(s) })
      .catch(() => { if (!cancelled) setSvg('') })
    return () => { cancelled = true }
  }, [value, dark, light])

  return (
    <div
      className={`[&>svg]:block [&>svg]:h-full [&>svg]:w-full ${className ?? ''}`}
      role="img"
      aria-label={`QR code for ${value}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}
