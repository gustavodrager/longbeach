type LogoProps = { compact?: boolean; tagline?: string; showTagline?: boolean }

/** Official brand files (marketing/marca); copy them unchanged, never redraw. */
export function Logo({ compact = false, tagline = 'Gestão da arena', showTagline = true }: LogoProps) {
  return <div className={`brand${compact ? ' brand-compact' : ''}`} aria-label="Long Beach Arena">
    <img className={compact ? 'brand-mark' : 'brand-logo'} src={compact ? '/prototype-assets/logo-symbol.svg' : '/prototype-assets/logo-horizontal.svg'} alt="Long Beach Arena" />
    {!compact && showTagline && <span className="brand-system">{tagline}</span>}
  </div>
}
