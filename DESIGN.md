# Takeover Radar design system

The site is a working tool first: a merger-arbitrage monitor that a recruiter or analyst can read in one screen and then play with. One drawing carries the whole page, the **deal rail**. The look is a markets page printed on warm paper: serif headlines, sober sans-serif numbers, two data colours.

## The deal rail

Each pending deal is a horizontal line from the **break price** to the **offer**:

- Thin claret ring: the break price, where the shares would probably trade if the deal failed. Thin so that it never outweighs the price.
- Solid blue dot: today's price.
- Blue segment from the dot to the offer: the spread still to be earned.
- Ink vertical tick: the offer.

The odds chart reuses the marks: one row per deal, a blue dot for the chance priced in by the market and a grey ring for the risk model, sorted by the gap. The same rail appears on the board (one shared scale), in the deal panel (larger, labelled, and redrawn live by the what-if sliders) and in the favicon. On first load the rails draw once; under reduced motion they appear complete.

## Colour

| Role | Value |
|---|---|
| Paper (ground, masthead, footer) | `#e8e2d8` |
| Panel (board, drawer) | `#f4efe6` |
| Tint / rule | `#e3dbce` / `#d3c9ba` |
| Ink / muted / faint | `#1d1a17` / `#5f5850` / `#a39a8c` |
| Data: market (price, spread travelled, gains) | `#1f5fa8` |
| Data: downside (break price, losses, negative returns) | `#a3243f` |
| Model values (risk-model ring) | `#8a8174` |

The blue and claret pair passed the palette validator on the paper ground (colour-blind separation and contrast). The paper is deliberately not the salmon used by the Financial Times. Gulf capital is not a colour: it is an outlined ink tag ("Gulf") on the board and in the panel, and a bold name in the odds chart.

There is one surface: no coloured band behind the headline. Depth comes from a faint warm shadow under the board only.

## Type

- Headlines and section titles: Source Serif 4 (variable, optical sizes), weight 600.
- Interface, labels and numbers: Schibsted Grotesk for headings inside panels and figures, Public Sans for body and tables, tabular figures everywhere.
- All three are self-hosted under SIL OFL, with their licences in `site/fonts`.

## Interaction

Every interactive part answers a question a reader actually has:

- **Time scrubber** above the board: drag back through the last six months, or press Replay, and the rails rebuild from each deal's daily history (`px`, `fb`, `o`). Deals not yet announced on that date are listed under the table.
- **What-if sliders** in each deal panel: your own completion chance and break price; the panel shows expected return to the close, per year, half-Kelly size and the break-even chance.
- **Book builder** in the simulation section: tick deals in or out and a 6,000-path Monte Carlo (one-factor Gaussian copula, the same model as the Python run, seeded so it is repeatable) reruns in the browser.
- **Linked highlight**: pointing at or focusing a deal lights it up on the board, the odds chart, the book and the reaction table at once.
- **News**: each panel lists recent deal headlines (headline, outlet, date, link only) and marks their dates on the spread chart; a "This week in the deals" strip sits under the board. Source: Yahoo Finance (the same source as the prices), refreshed daily and kept across runs, credited in the footer.

Motion is reserved for the first draw of the rails, the drawer, and Replay. Everything respects `prefers-reduced-motion`.

## Layout

Masthead, then the headline and a one-line byline, then the board, then the week strip, odds, simulation, reactions, screener, investors and method. Sections are 7/5 two-column grids above 960px and stack below it. On phones the board keeps the deal, the rail and the yearly return; the sliders stack under their labels.
