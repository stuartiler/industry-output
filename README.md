# U.S. Industry Output Visualization

This repository contains code for an interactive visualization of what the U.S. economy produces, built with [D3.js v7](https://d3js.org/) and [Leaflet](https://leafletjs.com/). A live version is available online at [ilerconsulting.com](https://ilerconsulting.com/industry_output/).

The visualization has two parts: a treemap of GDP by industry (click an industry group to see its sub-industries, and click anywhere to zoom back out), and a map of the states colored by their highest-producing industry or their "specialty" (the highest-producing industry other than finance, insurance, real estate, rental, and leasing). Clicking a state zooms the map to it and shows that state's treemap; clicking it again returns to the national view. Hovering over a state shows its name, and the legend under the map lists the colors in use (hover over a legend entry to highlight those states). A "State Focus" menu on the map offers a keyboard-accessible alternative to clicking, which also helps with small states. The treemap groups can be reached with the Tab key and zoomed with Enter or Space, and on phone-sized screens the charts switch to a more compact layout. The example page shows three charts: the national treemap alone, and the treemap with each of the two maps (coloring by highest-producing and second-highest-producing).

The files are:

* industry_output.html, industry_output.css, and industry_output.js: the visualization itself,
* production_data.csv: the data (GDP by industry for the United States and each state in 2023, in millions of current dollars), and
* states_outlines.json: the state outlines used by the map.

## Data

The data are from the U.S. Bureau of Economic Analysis' [regional GDP data](https://www.bea.gov/data/gdp/gdp-state). The file SAGDP2N__ALL_AREAS_1997_2023.csv is the BEA's download of GDP by state and industry (with its footnotes and field definitions in SAGDP2N__Footnotes.html and SAGDP2N__definition.xml). production_data.csv can be recreated by running

```
python import_production_data.py
```

from this folder (it needs pandas; see requirements.txt). The script keeps the 15 two-digit NAICS groupings and their sub-industries, converts the BEA's "(L)" (GDP of $50,000 or less) to 0, and calculates each industry's percentage within its parent group.

The state outlines are the U.S. Census Bureau's [2023 cartographic boundary files](https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html) (1:20,000,000 scale). Alaska and Hawaii were scaled and moved to sit below the contiguous states so that they fit on the map.

## Running the visualization

The page loads its data files with `d3`, so it has to be served over HTTP rather than opened directly from disk. From this folder, run:

```
python -m http.server 8000
```

and open [http://localhost:8000/industry_output.html](http://localhost:8000/industry_output.html).

## Code layout and tests

industry_output.js separates pure logic (the layout for different screen sizes, labels, which industry colors a state, the data shown when zoomed in, and line wrapping for the treemap labels) from the D3 and Leaflet rendering in `create_industry_output`. The section between the `BEGIN CORE` and `END CORE` markers does not depend on the page and is reused as-is by the React version on [ilerconsulting.com](https://ilerconsulting.com/industry_output/); the matching `BEGIN CHART STYLES` / `END CHART STYLES` section of the CSS is shared the same way.

The pure functions and sanity checks of the data files are covered by unit tests, which use Node's built-in test runner:

```
node --test
```
