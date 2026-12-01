# Where, Not Weather: Adult Mental Health Across U.S. States

An interactive data story on adult depression and frequent mental distress across U.S. states,
built with D3.js v7 (included in `lib/`, so the site needs no outside downloads).

Group 10 · Gianfranco Vivanco, Arnav Tiwari, Samuel Xiang

## Run it locally

The page loads its data with `fetch`, so opening `index.html` by double-clicking will not work.
Start a small web server in this folder instead:

    python3 -m http.server 8000

Then open http://localhost:8000.

## Publish on GitHub Pages

1. Push the contents of this folder (index.html at the top level) to a GitHub repository.
2. In the repository, go to Settings → Pages, choose "Deploy from a branch", pick `main` and `/ (root)`.
3. The site appears at `https://<your-username>.github.io/<repo-name>/` after a minute or two.

The `.nojekyll` file tells GitHub Pages to serve every file as-is.

## Files

    index.html          page structure and all written content
    css/style.css       layout, typography, colors
    js/common.js        data loading, formats, tooltip, CSV/PNG/SVG downloads
    js/story.js         the scrolling story (one D3 chart that changes between six views)
    js/explore.js       dashboard: tile map, state table, state panel, drill-down, tabs
    lib/d3.min.js       D3.js v7.9.0
    data/               processed data the site loads (built by prep/)
    prep/               Python scripts that build data/ from the Phase 2 outputs

## Rebuilding the data (and adding age-adjusted rates)

Put these files in `prep/inputs/`:

- `PLACES_tract_2025.csv` (CDC PLACES 2025, census tract, GIS-friendly format)
- Phase 2 outputs: `county_analysis.csv`, `round2_state_table.csv`, `r3_f1_correlations.csv`,
  `unmatched_counties.csv`, `cleaning_log.csv`
- Optional: `PLACES_county_2025.csv` (CDC PLACES 2025, county, GIS-friendly format). This adds
  age-adjusted rates; the site then defaults to them and enables the Age-adjusted toggle.

Then run:

    cd prep
    python3 load.py
    python3 prep.py

`prep.py` prints checks against the Phase 2 key numbers (78,815 tracts, NJ 15.4% to WV 30.8%,
53.6M / 41.1M adults, the five qualifying states, the rural-to-urban medians).
If you add the county file, re-read the story text in `index.html`: it quotes crude numbers.
