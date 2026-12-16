# Badem design system: "İznik"

The interface should feel like a well-made object from Istanbul, not a generated web app: warm paper,
ink, and the red and blues of İznik tiles. The city is the star; the interface steps back.

## Principles

1. **The city first.** At rest the screen shows two small clusters (place chip top-left, tools top-right)
   and at most two bottom actions. Everything else lives in sheets that open on demand.
2. **One accent.** İznik tile red marks the single main action on screen (Play as Badem, the shutter,
   the active state). Tile blue is for links and selection, turquoise for success and discoveries.
   Everything else is paper and ink.
3. **Paper, not glass.** Surfaces are warm cream (never pure white) with ink-navy text. A light frosted
   blur only where a surface floats over the moving city.
4. **Real icons.** One outline set (Tabler, 2 px stroke), one size per context (20 px in buttons,
   16 px inline). No emoji in the interface chrome. Where Tabler has no icon for something only Badem
   does, draw one in its exact style (24 px grid, 2 px round stroke) in `src/ui/icons/`: so far,
   sitting, meowing and napping.
5. **Type with a voice.** Fraunces only for the wordmark, place names and titles; the system font for
   everything else. Two weights (regular 400, semibold 600), sentence case, no all-caps labels except
   tiny eyebrows.
6. **Say less.** Verbs on buttons ("Play as Badem", "Back to map"), no exclamation marks, no "please",
   no stats on the main screen. Controls are taught once, then get out of the way.
7. **Touch first.** 44 px minimum targets, safe-area insets, bottom sheets on phones and side sheets
   on desktop, nothing important under the thumb-reach edges.
8. **Calm motion.** 180 ms for controls, 280 ms for sheets, one easing curve. Nothing bounces for show.

## Tokens (src/ui/tokens.css)

| Token | Value | Use |
|---|---|---|
| `--paper` | #F4EEE2 | panels, chips, sheets |
| `--paper-raised` | #FBF7EF | cards and rows on paper |
| `--ink` | #1B2733 | text, icons |
| `--ink-2` | #4A5563 | secondary text |
| `--ink-3` | #7A8290 | captions, hints |
| `--line` | rgba(27,39,51,.12) | hairlines |
| `--tile-red` | #C2412D | the one main action |
| `--tile-blue` | #1E4F91 | links, selection, focus |
| `--turquoise` | #2B8C8A | success, discoveries |
| `--gold` | #C99A3B | small highlights (photo spots) |
| `--night` | #131C26 | album and photo backdrops |

Radii 8 / 14 / 20 / pill. Spacing on a 4 px grid. One shadow (`--shadow`) for floating things.
