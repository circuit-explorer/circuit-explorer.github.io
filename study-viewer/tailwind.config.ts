import type { Config } from 'tailwindcss'
import {
  themeColors,
  palette,
  spacing,
  radii,
  borders,
  fontFamily,
  fontSize,
  layout,
} from './src/theme'

/**
 * Tailwind is configured from the centralized design tokens in `src/theme.ts`,
 * so semantic utility classes (e.g. `bg-primary`, `text-text-secondary`,
 * `border-border`, `p-md`) stay in sync with the shared theme.
 */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: ['class'],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: themeColors.primary,
          hover: themeColors.primaryHover,
          foreground: themeColors.primaryForeground,
        },
        secondary: {
          DEFAULT: themeColors.secondary,
          hover: themeColors.secondaryHover,
          foreground: themeColors.secondaryForeground,
        },
        accent: {
          ...palette.slate,
          DEFAULT: themeColors.accent,
          hover: themeColors.accentHover,
        },
        background: themeColors.background,
        surface: themeColors.surface,
        'text-primary': themeColors.textPrimary,
        'text-secondary': themeColors.textSecondary,
        'text-muted': themeColors.textMuted,
        border: themeColors.border,
        'border-strong': themeColors.borderStrong,
        hover: themeColors.hover,
        selected: themeColors.selected,
        'selected-strong': themeColors.selectedStrong,
        'selected-soft': themeColors.selectedSoft,
        disabled: themeColors.disabled,
        warning: themeColors.warning,
        error: themeColors.error,
        success: themeColors.success,
      },
      fontFamily: {
        sans: fontFamily.sans,
        mono: fontFamily.mono,
      },
      fontSize: {
        caption: fontSize.caption,
        label: fontSize.label,
        body: fontSize.body,
        subsection: fontSize.subsection,
        section: fontSize.section,
        title: fontSize.title,
        display: fontSize.display,
      },
      spacing: {
        xs: spacing.xs,
        sm: spacing.sm,
        md: spacing.md,
        lg: spacing.lg,
        xl: spacing.xl,
        xxl: spacing.xxl,
      },
      borderRadius: {
        sm: radii.sm,
        md: radii.md,
        lg: radii.lg,
        xl: radii.xl,
      },
      borderWidth: {
        thin: borders.thin,
        thick: borders.thick,
      },
      maxWidth: {
        content: layout.contentMaxWidth,
        panel: layout.panelWidth,
        sidebar: layout.sidebarWidth,
      },
      width: {
        panel: layout.panelWidth,
        sidebar: layout.sidebarWidth,
      },
    },
  },
  plugins: [],
} satisfies Config
