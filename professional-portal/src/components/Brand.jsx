import { Sun, Moon } from 'lucide-react'
import { useLogo, useTheme } from '../lib/theme'

/** The CounselA wordmark in the colour that suits the current theme. */
export function BrandLogo({ className = 'h-9 w-auto' }) {
  return <img src={useLogo()} alt="CounselA" width="520" height="154" className={className} />
}

/** Sun/moon button that switches light and dark, the same switch as on the website. */
export function ThemeToggle({ className = '' }) {
  const { isLight, toggleTheme } = useTheme()
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isLight ? 'Switch to dark theme' : 'Switch to light theme'}
      title={isLight ? 'Dark theme' : 'Light theme'}
      className={`p-2 rounded-xl text-text-secondary hover:text-text-primary hover:bg-surface-light transition-colors ${className}`}
    >
      {isLight ? <Moon size={18} /> : <Sun size={18} />}
    </button>
  )
}
