# TripSplit Design System

## Brand Palette
Aligned with GDG IIT Patna x Hack2Skill identity:

| Token | Light Mode | Dark Mode | Usage |
|---|---|---|---|
| `--primary` | `#12106B` | `#6366F1` | Primary brand actions, active navigation, headers |
| `--accent` | `#FF8A2B` | `#FF8A2B` | Highlighted CTAs, FAB (+ Add Expense), brand accent |
| `--background` | `#F8FAFC` | `#090B16` | Page canvas |
| `--card` | `#FFFFFF` | `#11162B` | Elevated surfaces (`rounded-xl`) |
| `--foreground` | `#0F172A` | `#F1F5F9` | Primary body copy |
| `--muted-foreground` | `#64748B` | `#94A3B8` | Secondary labels, captions |
| `--success` | `#16A34A` | `#22C55E` | Positive balances (owed to you), paid markers |
| `--destructive` | `#DC2626` | `#EF4444` | Negative balances (you owe), destructive actions |
| `--warning` | `#D97706` | `#F59E0B` | Planned / pending items, merge conflict alerts |
| `--border` | `#E2E8F0` | `rgba(255,255,255,0.1)` | Card dividers and inputs |

## Typography
- **Font family:** `Inter` via `next/font/google`, exposed as `--font-inter` / `--font-sans`.
- **Tabular numbers:** Financial amounts use `tabular-nums` so currency columns align cleanly.

## Spacing, Radius & Touch Targets
- **Grid:** 8px base spacing scale (`p-2`, `p-4`, `p-6`, `gap-2`, `gap-4`).
- **Radius:** `--radius: 0.75rem` (`rounded-xl` cards, `rounded-lg` inputs, `rounded-full` chips/FAB).
- **Mobile-first:** Designed from `360px` upward with bottom tab navigation on mobile (`md:hidden`) and a persistent left sidebar on desktop (`md:flex`).
- **Touch targets:** Interactive buttons and nav items maintain a minimum `44px` height/width (`min-h-11`).

## Accessibility & Motion
- Visible focus rings via `outline-ring/50`.
- `@media (prefers-reduced-motion: reduce)` disables transitions and animations.
- Print stylesheet (`.no-print`) hides navigation chrome when printing the end-of-trip settlement report.
