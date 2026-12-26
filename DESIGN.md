# Linen — Design System (Editorial Stationery)

Linen is a calm, tactile daily rhythm, chores, brain-dump, and household lists PWA. Its visual language draws from warm cotton paper, bespoke stationery, and quiet lifestyle publications rather than generic productivity dashboards.

## Anti-AI-Slop Guardrails
- No purple, indigo, or cyan gradients.
- No dark glassmorphism blur blobs or neon drop shadows.
- No sparkle icons, hustle slogans, or confetti spam.
- No 4-card KPI stat grids above the fold.
- No harsh red overdue guilt counters; chores use gentle freshness language (`Fresh · 5d left`, `Due tomorrow`, `Ready for a refresh`).
- No native browser `alert`, `confirm`, or `prompt` dialogs (use `SheetModal` and `ConfirmModal`).

## Palette

| Token | Daylight (Default) | Evening Candlelight (`[data-theme="dark"]`) |
| --- | --- | --- |
| `--bg-page` | `#FAF7F2` | `#171413` |
| `--bg-surface` | `#FFFFFF` | `#211D1B` |
| `--bg-tint` | `#F3EDE4` | `#2B2623` |
| `--bg-hover` | `#EAE2D6` | `#36302C` |
| `--ink` | `#26211E` | `#F5EFE8` |
| `--ink-soft` | `#635852` | `#B9AEA5` |
| `--ink-muted` | `#94877F` | `#887D75` |
| `--hairline` | `rgba(38, 33, 30, 0.08)` | `rgba(245, 239, 232, 0.09)` |
| `--border-med` | `rgba(38, 33, 30, 0.15)` | `rgba(245, 239, 232, 0.17)` |
| `--accent` (Fig) | `#8C4A5E` | `#D0849A` |
| `--sage` | `#4E7462` | `#7CA892` |
| `--honey` | `#B67D3B` | `#D9A462` |
| `--clay` | `#B85A4D` | `#D98175` |
| `--chambray` | `#4F728A` | `#7FA4BD` |

## Typography
- **Display & Headings:** `Fraunces` (soft variable serif, optical sizing, weights `400;500;600` + italic) for wordmark, greetings, view headers, and timer numerals.
- **UI & Body:** `DM Sans` (weights `400;500;600;700`) for tasks, controls, chips, and lists.

## Layout & Navigation
- **Desktop (`> 840px`):** Centered editorial canvas (`max-width: 960px`) with a sticky frosted top masthead (`Linen` mark left, pill nav center, owner scope + focus pill + `+` capture + theme/settings right).
- **Mobile (`<= 840px`):** Minimal top header with safe-area status-bar guard, floating frosted bottom pill tab bar (`Today`, `Chores`, `Dump`, `Lists`), and a thumb-reachable fig `+` quick capture button.
