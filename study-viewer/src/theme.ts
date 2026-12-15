import colors from 'tailwindcss/colors.js'

/**
 * Centralized design tokens for the Circuit frontend.
 *
 * This is the single source of truth for shared style values (colors,
 * typography, spacing, radii and layout widths). The same tokens are consumed
 * by Tailwind (see `tailwind.config.ts`, exposing semantic utility classes such
 * as `bg-primary` or `text-text-secondary`) and can be imported directly inside
 * components for inline/SVG styling (d3, recharts, canvas) where Tailwind
 * classes are not available.
 *
 * Slate is the primary palette. Tokens reference Tailwind's default palette so
 * the existing design is standardized rather than redesigned.
 */

/**
 * Raw Tailwind palette subset used by SVG/canvas components that need concrete
 * hex values instead of utility classes.
 */
export const palette = {
  white: colors.white,
  black: colors.black,
  slate: colors.slate,
  blue: colors.blue,
  red: colors.red,
  amber: colors.amber,
  emerald: colors.emerald,
}

/**
 * Semantic color tokens. Prefer these over hard-coded colors inside components.
 */
export const themeColors = {
  // Primary UI elements
  primary: colors.slate[400],
  primaryHover: colors.slate[600],
  primaryForeground: colors.white,
  // Secondary UI elements
  secondary: colors.slate[100],
  secondaryHover: colors.slate[300],
  secondaryForeground: colors.slate[600],
  // Surfaces / backgrounds
  background: colors.slate[50],
  surface: colors.white,
  // Text
  textPrimary: colors.slate[400],
  textSecondary: colors.slate[600],
  textMuted: colors.slate[400],
  // Borders
  border: colors.slate[100],
  borderStrong: colors.slate[200],
  // Interaction states
  hover: colors.slate[100],
  // "selected"/"active" emphasis uses the slate primary palette so the UI
  // reads as a single slate-based theme rather than a blue accent.
  selected: colors.slate[400],
  selectedStrong: colors.slate[600],
  selectedSoft: colors.slate[200],
  disabled: colors.slate[300],
  // Accent (links / highlights). Slate is the primary palette.
  accent: colors.slate[200],
  accentHover: colors.slate[400],
  // Status
  warning: colors.amber[500],
  error: colors.red[600],
  success: colors.emerald[600],
}

/**
 * Categorical colors for feature types used by data visualizations (treemap,
 * scatter). These encode data categories rather than UI chrome, but are kept
 * here so all color values live in one place.
 */
export const featureColors = {
  embedding: colors.slate[500],
  transcoder: colors.slate[500],
  logit: colors.amber[600],
  output: colors.amber[600],
  default: colors.stone[500],
}

/** Spacing scale for padding and margins. */
export const spacing = {
  xs: '4px',
  sm: '8px',
  md: '12px',
  lg: '16px',
  xl: '24px',
  xxl: '32px',
}

/** Corner radius scale. */
export const radii = {
  sm: '4px',
  md: '6px',
  lg: '8px',
  xl: '12px',
  full: '9999px',
}

/** Border width tokens. */
export const borders = {
  thin: '1px',
  thick: '2px',
}

/** Shared font families. */
export const fontFamily = {
  sans:
    "'Geist Variable', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', " +
    "Roboto, Helvetica, Arial, sans-serif",
  mono:
    "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, " +
    "'Liberation Mono', 'Courier New', monospace",
}

/** Font size scale. */
export const fontSize = {
  caption: '0.75rem',
  label: '0.8125rem',
  body: '0.875rem',
  subsection: '1rem',
  section: '1.125rem',
  title: '1.5rem',
  display: '3rem',
}

/** Font weight scale. */
export const fontWeight = {
  normal: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
}

/** Line height scale. */
export const lineHeight = {
  tight: 1.1,
  snug: 1.4,
  normal: 1.5,
}

/**
 * Styles for common text types. Intended for inline `style` usage where a
 * Tailwind class is not convenient.
 */
export const typography = {
  fontFamily,
  pageTitle: {
    fontSize: fontSize.display,
    fontWeight: fontWeight.bold,
    lineHeight: lineHeight.tight,
  },
  sectionTitle: {
    fontSize: fontSize.section,
    fontWeight: fontWeight.semibold,
    lineHeight: lineHeight.snug,
  },
  subsectionTitle: {
    fontSize: fontSize.subsection,
    fontWeight: fontWeight.semibold,
    lineHeight: lineHeight.snug,
  },
  body: {
    fontSize: fontSize.body,
    fontWeight: fontWeight.normal,
    lineHeight: lineHeight.normal,
  },
  caption: {
    fontSize: fontSize.caption,
    fontWeight: fontWeight.normal,
    lineHeight: lineHeight.snug,
  },
  label: {
    fontSize: fontSize.label,
    fontWeight: fontWeight.medium,
    lineHeight: lineHeight.snug,
  },
}

/** Common layout widths. */
export const layout = {
  sidebarWidth: '18rem',
  panelWidth: '24rem',
  contentMaxWidth: '42rem',
}

export const theme = {
  colors: themeColors,
  palette,
  spacing,
  radii,
  borders,
  fontFamily,
  fontSize,
  fontWeight,
  lineHeight,
  typography,
  layout,
}

export default theme
