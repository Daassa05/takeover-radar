# Takeover Radar design system

The site is a working tool first: a merger-arbitrage monitor that a recruiter or analyst can read in one screen. One drawing carries the whole page, the **deal rail**.

## The deal rail

Each pending deal is a horizontal line from the **break price** to the **offer**:

- Hollow grey ring: the break price, where the shares would probably trade if the deal failed. Grey because it is a model, not a market price.
- Solid blue dot: today's price.
- Blue segment from the dot to the offer: the spread still to be earned.
- Dark vertical tick: the offer.

The odds chart reuses the same marks: one row per deal, a blue dot for the chance priced in by the market and a grey ring for the risk model, sorted by the gap.

The same drawing is used on the deal board (all rails share one scale, so they can be compared), in each deal's detail panel (larger, with labels) and in the favicon. On first load the rails draw once from the break price to the offer, staggered by row; under reduced motion they appear complete.

## Colour

| Role | Light | Dark |
|---|---|---|
| Shell (masthead, opening band, footer): the bottle green of share-certificate ink | `#0f3b2e` | `#0c2a21` |
| Text on shell | `#eef5f0`, muted `#b4cbbf` | `#e6f0ea`, muted `#9fb8ab` |
| Ground | `#eef2ef` | `#101714` |
| Panel (tables, drawer) | `#ffffff` | `#17201c` |
| Ink / muted / faint | `#13201a` / `#52625a` / `#87958e` | `#e5ece8` / `#a2b1a9` / `#74837b` |
| Rule / tint | `#d6ded8` / `#e4ece6` | `#2a3631` / `#1e2a25` |
| Data: market price | `#257de0` | `#338ced` |
| Data: Gulf capital | `#f47230` | `#e76624` |
| Data: modelled values, losses | `#7c8a83` | `#8d9b94` |

The two data colours pass the colour-blindness check (worst adjacent ΔE 26.6). Orange always means Gulf capital, so losses use grey, never orange.

## Type

- Headings and key figures: **Schibsted Grotesk** (variable, self-hosted, OFL).
- Body and tables: **Public Sans** (variable, self-hosted, OFL).
- All numbers use tabular figures.
- Scale: h1 clamp(34px, 4.2vw, 56px), section h2 clamp(28px, 3vw, 38px), figure titles 17px, body 16px, table 15px, notes 14px.

## Layout

- Max width 1240px, 32px side padding (18px on phones).
- The opening is a green band with the headline in one sentence; the deal board overlaps the band's lower edge, so the instrument is in the first screen.
- Sections: 104px above each heading. Figures sit directly on the ground under a 1.5px ink rule; only tables and the drawer get a white panel.
- No stat tiles, no card grids, no eyebrow labels, no section numbers.

## Motion

- Easing: `cubic-bezier(0.23, 1, 0.32, 1)` for interface feedback, `cubic-bezier(0.32, 0.72, 0, 1)` for the drawer.
- Row hover 120ms, buttons press to 0.97 scale, drawer 380ms, rails draw once in 700ms.
- Everything rests under `prefers-reduced-motion`.

## Sources

Built with the guidance of five design skills: Impeccable (Operate-mode rules, craft floor), UI/UX Pro Max (accessibility and interaction checklist), Vercel Web Interface Guidelines (final audit), Emil Kowalski's design engineering (easing and timing) and Taste Skill (anti-template rules).
