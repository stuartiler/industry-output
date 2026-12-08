/* industry_output.js
   Interactive treemap and map of U.S. economic production by industry,
   built with D3.js v7 and Leaflet.

   Everything between the BEGIN CORE and END CORE markers does not depend
   on the page: it is reused as-is by the React version of this
   visualization on ilerconsulting.com. It expects the globals `d3` and
   `L` (Leaflet) to exist when create_industry_output() is called. The
   functions before that are pure and are covered by the tests in
   industry_output.test.js. */

/* BEGIN CORE */

// The geography and industry that represent "everything"
const national_geography = "United States";
const root_industry = "universal";

// The two-digit industry grouping that is the highest-producing one in
// most states; when showing each state's "specialty" it is skipped
const dominant_industry = "52,53";

const map_center = [37.8, -98];

// The space between the map and its legend (this matches the CSS)
const legend_margin = 10;

/* Colors for the industry groupings. Groupings that share a NAICS
   leading digit share a color family. */
const industry_colors = {
  "11": "#b2e061",         // Agriculture, forestry, fishing and hunting
  "21": "#aaa",            // Mining, quarrying, and oil and gas extraction
  "22": "#aaa",            // Utilities
  "23": "#7eb0d5",         // Construction
  "31-33": "#8bd3c7",      // Manufacturing
  "42": "#bd7ebe",         // Wholesale trade
  "44-45": "#bd7ebe",      // Retail trade
  "48-49": "#bd7ebe",      // Transportation and warehousing
  "51": "#ffb55a",         // Information
  "52,53": "#ffb55a",      // Finance, insurance, real estate, rental, and leasing
  "54,55,56": "#ffee65",   // Professional and business services
  "61,62": "#beb9db",      // Educational services, health care, and social assistance
  "71,72": "#fd7f6f",      // Arts, entertainment, recreation, accommodation, and food services
  "81": "#777",            // Other services (except government and government enterprises)
  "92": "#fdcce5",         // Government and government enterprises
  [root_industry]: "black"
};

/* Short names for the industry groupings, used in the map legend */
const industry_short_names = {
  "11": "Agriculture, forestry, fishing & hunting",
  "21": "Mining & oil and gas extraction",
  "22": "Utilities",
  "23": "Construction",
  "31-33": "Manufacturing",
  "42": "Wholesale trade",
  "44-45": "Retail trade",
  "48-49": "Transportation & warehousing",
  "51": "Information",
  "52,53": "Finance, insurance & real estate",
  "54,55,56": "Professional & business services",
  "61,62": "Education, health care & social assistance",
  "71,72": "Arts, entertainment, accommodation & food",
  "81": "Other services",
  "92": "Government"
};

/* Sizes for the treemap and map given the window width (and, for
   phone-sized windows, the width of the container they sit in). Wide
   windows put the map and treemap side by side; narrower windows stack
   them and size them relative to the window. */
function chart_layout(window_width, use_map, container_width = window_width * 0.9) {
  const wide = window_width >= 1300;
  const compact = window_width < 700;
  const width = compact ? Math.max(280, Math.min(container_width, window_width - 20))
                        : window_width * 0.8;
  return {
    wide: wide,
    compact: compact,
    svg_width: wide ? (use_map ? 600 : 1000) : width,
    svg_height: compact ? 720 : 580,
    map_width: wide ? 375 : width,
    map_height: wide ? 380 : (compact ? 250 : 400),
    map_zoom: wide ? 3 : 3.8 - (1300 - window_width) * 0.0012,
    padding: compact ? 6 : 10
  };
}

/* The numbers shown in the treemap labels */
function format_dollars(value) {
  return "$" + Math.round(+value).toLocaleString("en-US");
}

function treemap_label(row) {
  return row.industry_desc + " " + format_dollars(row.value) + " (" + row.percent + "%)";
}

/* Return the data to use for one geography (the country or a state):
   its rows plus the row that is the root of the treemap */
function rows_for_geography(rows, geography) {
  return rows.filter(d => d.geography === geography || d.industry === root_industry);
}

/* For each geography, return the code of its highest-producing
   two-digit industry grouping (first) and the code of its highest
   producer excluding finance, insurance, real estate, rental, and
   leasing (second). Those values are stored on that geography's
   two-digit rows. */
function top_industries(rows) {
  const tops = new Map();
  rows.forEach(d => {
    if(d.parent === root_industry && !tops.has(d.geography)) {
      tops.set(d.geography, {first: d.first, second: d.second});
    }
  });
  return tops;
}

/* The industry whose color a state is drawn with */
function state_industry(tops, state, use_first) {
  const t = tops.get(state);
  if(!t) {
    return null;
  }
  return use_first ? t.first : (t.first === dominant_industry ? t.second : t.first);
}

/* Return the rows to hand to the treemap. When zoomed into an industry
   grouping, the sub-industries become the top level (they are copies;
   the original rows are not changed). */
function treemap_rows(rows, zoomed_industry) {
  if(!zoomed_industry) {
    return rows;
  }
  const zoomed = rows.filter(d => d.parent === zoomed_industry)
                     .map(d => ({...d, parent: root_industry}));
  zoomed.push(rows.find(d => d.industry === root_industry));
  return zoomed;
}

/* Break a label into lines no longer than max_width, where
   measure(text) gives the width of a piece of text. Words are also
   broken after hyphens. The dollar value always starts a new line,
   and lines from then on are flagged with is_value so they can be
   styled differently. Returns [{text, is_value}, ...]. */
function wrap_label(label, max_width, measure) {
  const words = [];
  label.split(/\s+/).forEach(w => {
    const pieces = w.split("-");
    for(let i = 0; i < pieces.length - 1; i++) {
      words.push(pieces[i] + "-");
    }
    words.push(pieces[pieces.length - 1] + " ");
  });

  const lines = [];
  let line = "";
  let words_in_line = 0;
  let reached_value = false;
  let line_is_value = false;

  words.forEach(word => {
    const candidate = line + word;
    const starts_value = word.charAt(0) === "$";
    words_in_line++;
    if(starts_value || (words_in_line > 1 && measure(candidate.trim()) > max_width)) {
      // Finish the current line and start a new one with this word
      if(words_in_line > 1 || line !== "") {
        lines.push({text: line.trim(), is_value: line_is_value});
      }
      if(starts_value) {
        reached_value = true;
      }
      line = word;
      words_in_line = 1;
      line_is_value = reached_value;
    } else {
      line = candidate;
    }
  });
  lines.push({text: line.trim(), is_value: line_is_value});
  return lines;
}

/* The hint shown under the treemap's title */
function treemap_hint(zoomed, compact) {
  if(zoomed) {
    return compact ? "Tap to zoom out" : "Click anywhere to zoom out";
  }
  return compact ? "Tap a bold group to zoom in" : "Click a bold group to zoom in";
}

/* What a screen reader announces for a treemap group */
function treemap_aria_label(row, has_children, zoomed) {
  const action = zoomed ? " Press Enter to zoom out."
                        : (has_children ? " Press Enter to see its sub-industries." : "");
  return treemap_label(row) + "." + action;
}

/* The names of the states in the outlines, in alphabetical order */
function state_names(outlines) {
  return outlines.features.map(f => f.properties.NAME).sort();
}

/* The industries that color at least one state on the map, with the
   number of states each one colors, largest first */
function legend_items(tops, use_first) {
  const counts = new Map();
  tops.forEach((t, geography) => {
    if(geography !== national_geography) {
      const code = state_industry(tops, geography, use_first);
      counts.set(code, (counts.get(code) || 0) + 1);
    }
  });
  return [...counts].map(([code, count]) => ({code, count}))
                    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
}

/* Turn an industry code like "52,53" into something safe to use in
   an element id */
function safe_id(text) {
  return String(text).replace(/[^A-Za-z0-9]/g, "_");
}


/* Create the treemap in `svg` (a d3 selection of an svg element) and,
   if `use_map` is true, the map in `map_div` (a DOM element) with its
   legend in `legend_div`. `rows` are the parsed rows of
   production_data.csv and `outlines` are the GeoJSON state outlines. Set
   `use_first` to color states by their highest-producing industry rather
   than their specialty. `id_prefix` keeps element ids unique when there
   are several charts on a page. Returns an object with a destroy()
   function. */
function create_industry_output({svg, map_div, legend_div, rows, outlines, use_map, use_first, id_prefix}) {

  const margin = {right: 10, bottom: 10, left: 10};
  const tops = top_industries(rows);

  let layout;
  let map = null;
  let geojson = null;
  const state_layers = new Map();
  let info = null;
  let state_select = null;

  // The current state of the interaction
  let geography = national_geography;
  let zoomed_industry = null;

  const treemap_area = svg.append("g");

  const industry_label = svg.append("text")
    .attr("class", "treemap_title")
    .attr("transform", "translate(15,25)");

  const hint_label = svg.append("text")
    .attr("class", "treemap_hint");

  svg.attr("role", "group")
     .attr("aria-label", "Treemap of GDP by industry");

  function reset_map_view() {
    map.setView(map_center, layout.map_zoom);
  }

  function fit_to_state(name) {
    map.fitBounds(state_layers.get(name).getBounds(), {padding: [20, 20]});
  }

  /* Focus on a state (or the whole country if name is null) */
  function set_geography(name) {
    if(name === null || name === national_geography) {
      geography = national_geography;
      reset_map_view();
    } else {
      geography = name;
      fit_to_state(name);
    }
    info.update(geography === national_geography ? null : geography);
    zoomed_industry = null;
    draw_treemap(true);
  }

  /* Clicking a state focuses on it, and clicking it again goes back to
     the whole country */
  function select_geography(name) {
    set_geography(name === geography ? null : name);
  }

  function highlight_industry(code) {
    state_layers.forEach((layer, name) => {
      layer.setStyle(state_industry(tops, name, use_first) === code
        ? {weight: 3, color: "#555", fillOpacity: 1}
        : {fillOpacity: 0.2});
    });
  }

  function clear_highlight() {
    state_layers.forEach(layer => geojson.resetStyle(layer));
  }

  function create_legend() {
    legend_div.replaceChildren();
    const title = document.createElement("div");
    title.className = "legend_title";
    title.textContent = use_first ? "Highest-producing industry" : "State specialty";
    legend_div.appendChild(title);

    legend_items(tops, use_first).forEach(item => {
      const entry = document.createElement("span");
      entry.className = "legend_item";
      entry.tabIndex = 0;
      const swatch = document.createElement("span");
      swatch.className = "legend_swatch";
      swatch.style.backgroundColor = industry_colors[item.code];
      entry.append(swatch, industry_short_names[item.code] + " (" + item.count + ")");
      entry.addEventListener("mouseenter", () => highlight_industry(item.code));
      entry.addEventListener("focus", () => highlight_industry(item.code));
      entry.addEventListener("mouseleave", clear_highlight);
      entry.addEventListener("blur", clear_highlight);
      legend_div.appendChild(entry);
    });
  }

  function create_map() {
    map = L.map(map_div, {
      zoomControl: false,
      boxZoom: false,
      doubleClickZoom: false,
      dragging: false,
      keyboard: false,
      scrollWheelZoom: false,
      touchZoom: false,
      zoomSnap: 0.1,
      attributionControl: false
    }).setView(map_center, layout.map_zoom);

    function style(feature) {
      return {
        fillColor: industry_colors[state_industry(tops, feature.properties.NAME, use_first)],
        weight: 2,
        opacity: 1,
        color: "#eee",
        fillOpacity: 1
      };
    }

    geojson = L.geoJson(outlines, {
      style: style,
      interactive: true,
      smoothFactor: 0,
      onEachFeature: (feature, layer) => {
        const name = feature.properties.NAME;
        state_layers.set(name, layer);
        layer.bindTooltip(name, {sticky: true});
        layer.on({
          mouseover: e => {
            e.target.setStyle({weight: 2, color: "#555", fillOpacity: 0.8});
            e.target.bringToFront();
          },
          mouseout: e => geojson.resetStyle(e.target),
          click: e => select_geography(name)
        });
      }
    }).addTo(map);

    // The control that says which state is in focus and lets a state be
    // chosen from a list (useful with a keyboard or for small states)
    info = L.control();
    info.onAdd = function() {
      this._div = L.DomUtil.create("div", "info");
      L.DomEvent.disableClickPropagation(this._div);

      const title = document.createElement("label");
      title.textContent = "State Focus";
      state_select = document.createElement("select");
      state_select.id = id_prefix + "_state_select";
      title.htmlFor = state_select.id;
      state_select.add(new Option("[Select a state]", ""));
      state_names(outlines).forEach(name => state_select.add(new Option(name, name)));
      state_select.addEventListener("change", () => set_geography(state_select.value || null));
      this._div.append(title, state_select);
      return this._div;
    };
    info.update = function(state) {
      state_select.value = state || "";
    };
    info.addTo(map);

    map_div.setAttribute("role", "region");
    map_div.setAttribute("aria-label", use_first
      ? "Map of the states colored by their highest-producing industry"
      : "Map of the states colored by their specialty");
  }

  /* Draw the title (wrapped onto up to a few lines if it is long) and
     the hint under it. Returns the height of the header. */
  function draw_header() {
    const title = zoomed_industry
      ? rows.find(d => d.industry === zoomed_industry).industry_desc
      : "All Industries";

    industry_label.text(null);
    const probe = industry_label.append("tspan");
    const lines = wrap_label(title, layout.svg_width - 30, s => {
      probe.text(s);
      return probe.node().getComputedTextLength();
    });
    industry_label.text(null);
    lines.forEach((line, i) => {
      industry_label.append("tspan").attr("x", 0).attr("y", i * 17).text(line.text);
    });

    hint_label
      .attr("transform", "translate(15," + (25 + lines.length * 17) + ")")
      .text(treemap_hint(zoomed_industry !== null, layout.compact));

    return 25 + lines.length * 17 + 15;
  }

  /* Replace the text of each treemap label with tspan elements that
     break it into lines */
  function wrap(text) {
    text.each(function(d) {
      const label = d3.select(this);
      const x = label.attr("x");
      const y = label.attr("y");
      const max_width = d.x1 - d.x0 - 10;

      // Measure text using a temporary tspan with the label's own styling
      label.text(null);
      const probe = label.append("tspan");
      const lines = wrap_label(treemap_label(d.data), max_width, s => {
        probe.text(s);
        return probe.node().getComputedTextLength();
      });
      label.text(null);

      lines.forEach((line, i) => {
        label.append("tspan")
          .attr("class", line.is_value ? "treemap_value" : null)
          .attr("x", x)
          .attr("y", y)
          .attr("dy", (i * 1.05 + 0.35 + (line.is_value ? 0.7 : 0)) + "em")
          .text(line.text);
      });
    });
  }

  /* Zoom into a group, or back out */
  function activate(d) {
    zoomed_industry = (!zoomed_industry && d.children !== undefined) ? d.data.industry : null;
    draw_treemap(true, true);
  }

  function draw_treemap(animate, restore_focus) {
    const t = svg.transition().duration(animate ? 550 : 0);

    const top = draw_header();
    const width = layout.svg_width - margin.left - margin.right;
    const height = layout.svg_height - top - margin.bottom;
    treemap_area.attr("transform", "translate(" + margin.left + "," + top + ")");

    const data = treemap_rows(rows_for_geography(rows, geography), zoomed_industry);

    const root = d3.stratify()
      .id(d => d.industry)
      .parentId(d => d.parent)(data);

    // Only rows that are not the parent of another row have their own value
    const parents = new Set(data.map(d => d.parent));
    root.sum(d => parents.has(d.industry) ? 0 : +d.value)
        .sort((a, b) => b.value - a.value);

    d3.treemap()
      .size([width, height])
      .paddingInner(layout.padding)
      .paddingOuter(0)
      .round(true)(root);

    const fill = d => zoomed_industry ? industry_colors[zoomed_industry] : industry_colors[d.data.industry];
    const rect_id = d => id_prefix + "_rect_" + safe_id(d.data.industry);
    const clip_id = d => id_prefix + "_clip_" + safe_id(d.data.industry);
    const aria = d => treemap_aria_label(d.data, d.children !== undefined, zoomed_industry !== null);
    const weight = d => d.children !== undefined ? "bold" : "normal";

    treemap_area.selectAll("g.treemap_group")
      .data(root.children, d => d.data.industry)
      .join(
        enter => {
          const leaf = enter.append("g")
            .attr("class", "treemap_group")
            .attr("transform", d => `translate(${d.x0},${d.y0})`)
            .attr("opacity", 0)
            .attr("tabindex", 0)
            .attr("role", "button")
            .attr("aria-label", aria)
            .on("click", (e, d) => activate(d))
            .on("keydown", (e, d) => {
              if(e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                activate(d);
              }
            });

          leaf.append("title").text(d => treemap_label(d.data));

          leaf.append("rect")
            .attr("id", rect_id)
            .attr("class", "treemap_rect")
            .attr("width", d => d.x1 - d.x0)
            .attr("height", d => d.y1 - d.y0)
            .attr("fill", fill)
            .attr("rx", 5)
            .attr("ry", 5);

          leaf.append("clipPath")
            .attr("id", clip_id)
            .append("use")
              .attr("href", d => "#" + rect_id(d));

          leaf.append("text")
            .attr("class", "treemap_label")
            .attr("aria-hidden", "true")
            .attr("clip-path", d => "url(#" + clip_id(d) + ")")
            .attr("x", 7)
            .attr("y", 17)
            .style("font-weight", weight)
            .text(d => treemap_label(d.data))
            .call(wrap);

          return leaf;
        },
        update => {
          update.attr("aria-label", aria);
          update.select("title").text(d => treemap_label(d.data));

          update.transition(t)
            .attr("transform", d => `translate(${d.x0},${d.y0})`);

          update.select("rect")
            .attr("fill", fill)
            .transition(t)
              .attr("width", d => d.x1 - d.x0)
              .attr("height", d => d.y1 - d.y0);

          update.select("text")
            .style("font-weight", weight)
            .text(d => treemap_label(d.data))
            .call(wrap);

          return update;
        },
        exit => exit.remove()
      )
      .transition(t)
        .attr("opacity", 1);

    // After zooming with the keyboard, put the focus back in the treemap
    if(restore_focus) {
      const first = treemap_area.select("g.treemap_group").node();
      if(first) {
        first.focus({preventScroll: true});
      }
    }
  }

  /* Size the elements for the current window width and redraw. The
     current state focus and treemap zoom are kept. */
  function resize() {
    const container = svg.node().parentNode;
    layout = chart_layout(window.innerWidth, use_map, container.clientWidth || undefined);
    svg.attr("width", layout.svg_width).attr("height", layout.svg_height);

    if(use_map) {
      map_div.style.width = layout.map_width + "px";
      legend_div.style.width = layout.map_width + "px";
      if(legend_div.childElementCount === 0) {
        create_legend();
      }

      /* On wide screens the map and its legend together are as tall as the
         treemap; otherwise the map has a fixed height */
      const legend_space = legend_div.offsetHeight + legend_margin;
      map_div.style.height = (layout.wide ? layout.svg_height - legend_space : layout.map_height) + "px";
      if(map === null) {
        create_map();
      } else {
        map.invalidateSize();
        if(geography === national_geography) {
          reset_map_view();
        } else {
          fit_to_state(geography);
        }
      }
    }
    draw_treemap(false);
  }

  window.addEventListener("resize", resize);
  resize();

  return {
    destroy: function() {
      window.removeEventListener("resize", resize);
      if(map) {
        map.remove();
        map = null;
      }
      if(legend_div) {
        legend_div.replaceChildren();
      }
      svg.selectAll("*").remove();
    }
  };
}

/* END CORE */


/* Draw every chart on the page. Each element with the class
   industry_output contains an svg (for the treemap) and, if its
   data-map attribute is "first" or "second", a div for the map; "first"
   colors states by their top industry and "second" by their specialty. */
if(typeof document !== "undefined" && typeof d3 !== "undefined") {
  Promise.all([d3.csv("production_data.csv"), d3.json("states_outlines.json")])
    .then(([rows, outlines]) => {
      document.querySelectorAll(".industry_output").forEach((container, i) => {
        const map_type = container.dataset.map;
        create_industry_output({
          svg: d3.select(container).select("svg.svg_treemap"),
          map_div: container.querySelector(".leaflet_map"),
          legend_div: container.querySelector(".map_legend"),
          rows: rows,
          outlines: outlines,
          use_map: map_type === "first" || map_type === "second",
          use_first: map_type === "first",
          id_prefix: "chart" + i
        });
      });
    })
    .catch(error => {
      document.body.append("The data could not be loaded: " + error.message);
    });
}

if(typeof module !== "undefined") {
  module.exports = {industry_short_names, treemap_hint, treemap_aria_label, state_names,
                    legend_items, chart_layout, format_dollars, treemap_label, rows_for_geography,
                    top_industries, state_industry, treemap_rows, wrap_label,
                    safe_id, industry_colors};
}
