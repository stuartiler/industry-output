/* Tests for the pure functions in industry_output.js and a few sanity
   checks of the data files. Run with: node --test */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const {legend_items, state_names, treemap_hint, treemap_aria_label,
       industry_short_names, chart_layout, format_dollars, treemap_label, rows_for_geography,
       top_industries, state_industry, treemap_rows, wrap_label,
       safe_id, industry_colors} = require("./industry_output.js");

/* A small CSV parser that handles quoted fields, enough for the data file */
function parse_csv(text) {
  const lines = text.trim().split(/\r?\n/);
  const split = line => {
    const fields = [];
    let field = "";
    let quoted = false;
    for(const ch of line) {
      if(ch === '"') quoted = !quoted;
      else if(ch === "," && !quoted) { fields.push(field); field = ""; }
      else field += ch;
    }
    fields.push(field);
    return fields;
  };
  const header = split(lines[0]);
  return lines.slice(1).map(l => Object.fromEntries(split(l).map((v, i) => [header[i], v])));
}

const rows = parse_csv(fs.readFileSync(path.join(__dirname, "production_data.csv"), "utf8"));

test("chart_layout: wide windows put the map beside the treemap", () => {
  assert.deepStrictEqual(chart_layout(1500, true),
    {wide: true, compact: false, svg_width: 600, svg_height: 580, map_width: 375, map_height: 380,
     map_zoom: 3, padding: 10});
  assert.strictEqual(chart_layout(1500, false).svg_width, 1000);
});

test("chart_layout: medium windows stack the charts and scale to the window", () => {
  const l = chart_layout(1000, true);
  assert.strictEqual(l.wide, false);
  assert.strictEqual(l.compact, false);
  assert.strictEqual(l.svg_width, 800);
  assert.strictEqual(l.map_width, 800);
  assert.strictEqual(l.map_height, 400);
  assert.ok(Math.abs(l.map_zoom - (3.8 - 300 * 0.0012)) < 1e-9);
  // Exactly 1300px counts as wide
  assert.strictEqual(chart_layout(1300, true).map_height, 380);
});

test("chart_layout: phone-sized windows use the container width and a taller treemap", () => {
  const l = chart_layout(375, true, 337);
  assert.strictEqual(l.compact, true);
  assert.strictEqual(l.svg_width, 337);
  assert.strictEqual(l.map_width, 337);
  assert.ok(l.svg_height > chart_layout(1000, true).svg_height);
  assert.ok(l.padding < chart_layout(1000, true).padding);
  // Never wider than the window or narrower than 280
  assert.strictEqual(chart_layout(375, true, 900).svg_width, 355);
  assert.strictEqual(chart_layout(300, true, 100).svg_width, 280);
  // Without a container width it assumes 90% of the window
  assert.strictEqual(chart_layout(400, false).svg_width, 360);
});

test("labels and dollar formatting", () => {
  assert.strictEqual(format_dollars("62098.0"), "$62,098");
  assert.strictEqual(format_dollars("0"), "$0");
  assert.strictEqual(treemap_label({industry_desc: "Utilities", value: "445000.0", percent: "1.6"}),
                     "Utilities $445,000 (1.6%)");
});

test("safe_id removes characters that are awkward in element ids", () => {
  assert.strictEqual(safe_id("52,53"), "52_53");
  assert.strictEqual(safe_id("3364-3466,3369"), "3364_3466_3369");
});

test("wrap_label breaks lines by width, after hyphens, and before the value", () => {
  const measure = s => s.length * 10;
  const lines = wrap_label("Real estate and rental $5,000 (2.0%)", 140, measure);
  assert.deepStrictEqual(lines, [
    {text: "Real estate", is_value: false},
    {text: "and rental", is_value: false},
    {text: "$5,000 (2.0%)", is_value: true}
  ]);
  // A single long word is never split, and hyphens allow a break
  assert.deepStrictEqual(wrap_label("Supercalifragilistic $1 (1%)", 80, measure).map(l => l.text),
                         ["Supercalifragilistic", "$1 (1%)"]);
  assert.deepStrictEqual(wrap_label("Self-employed workers $1 (1%)", 100, measure).map(l => l.text),
                         ["Self-", "employed", "workers", "$1 (1%)"]);
  // The value can itself wrap, and stays flagged as a value
  const narrow = wrap_label("Mining $123,456 (10.0%)", 80, measure);
  assert.deepStrictEqual(narrow.map(l => l.is_value), [false, true, true]);
});

test("data file: structure", () => {
  const geographies = new Set(rows.filter(d => d.geography).map(d => d.geography));
  assert.strictEqual(geographies.size, 52);   // 50 states, D.C., and the United States
  assert.ok(geographies.has("United States"));
  assert.strictEqual(rows.filter(d => d.industry === "universal").length, 1);
  // Every two-digit grouping has a color
  rows.filter(d => d.parent === "universal" && d.geography).forEach(d => {
    assert.ok(industry_colors[d.industry], "no color for " + d.industry);
  });
  // Every row's parent exists as an industry in the same geography (or is the root)
  const us_industries = new Set(rows.filter(d => d.geography === "United States").map(d => d.industry));
  rows.filter(d => d.geography === "United States" && d.parent !== "universal")
      .forEach(d => assert.ok(us_industries.has(d.parent)));
});

test("rows_for_geography keeps the geography's rows plus the root", () => {
  const wy = rows_for_geography(rows, "Wyoming");
  assert.ok(wy.every(d => d.geography === "Wyoming" || d.industry === "universal"));
  assert.strictEqual(wy.filter(d => d.industry === "universal").length, 1);
  assert.ok(wy.length > 15);
});

test("top_industries and state_industry follow the data", () => {
  const tops = top_industries(rows);
  assert.strictEqual(tops.size, 52);
  // Most states are led by finance/real estate, so their specialty is the second industry
  assert.strictEqual(state_industry(tops, "California", true), "52,53");
  assert.notStrictEqual(state_industry(tops, "California", false), "52,53");
  // Wyoming and North Dakota are led by mining; Indiana by manufacturing
  assert.strictEqual(state_industry(tops, "Wyoming", true), "21");
  assert.strictEqual(state_industry(tops, "Wyoming", false), "21");
  assert.strictEqual(state_industry(tops, "Indiana", false), "31-33");
  assert.strictEqual(state_industry(tops, "Nowhere", true), null);
});

test("treemap_rows zooms into one grouping without changing the data", () => {
  const us = rows_for_geography(rows, "United States");
  const before = JSON.stringify(us);
  assert.strictEqual(treemap_rows(us, null), us);
  const zoomed = treemap_rows(us, "31-33");
  assert.ok(zoomed.length > 5);
  assert.ok(zoomed.slice(0, -1).every(d => d.parent === "universal"));
  assert.strictEqual(zoomed[zoomed.length - 1].industry, "universal");
  assert.strictEqual(JSON.stringify(us), before);
});

test("the state outlines match the states in the data", () => {
  const outlines = JSON.parse(fs.readFileSync(path.join(__dirname, "states_outlines.json"), "utf8"));
  const names = outlines.features.map(f => f.properties.NAME);
  const tops = top_industries(rows);
  assert.strictEqual(names.length, 51);
  names.forEach(n => assert.ok(tops.has(n), n + " is missing from the data"));
});

test("state colors in the data are consistent with the old scale order", () => {
  // The colors used to be assigned by position in the sorted list of codes
  const sorted = [...new Set(rows.filter(d => d.geography === "United States" && d.parent === "universal")
                                 .map(d => d.industry))].sort();
  const old_order = ["#b2e061", "#aaa", "#aaa", "#7eb0d5", "#8bd3c7", "#bd7ebe", "#bd7ebe", "#bd7ebe",
                     "#ffb55a", "#ffb55a", "#ffee65", "#beb9db", "#fd7f6f", "#777", "#fdcce5"];
  sorted.forEach((code, i) => assert.strictEqual(industry_colors[code], old_order[i], code));
});

test("treemap_hint and treemap_aria_label", () => {
  assert.strictEqual(treemap_hint(false, false), "Click a bold group to zoom in");
  assert.strictEqual(treemap_hint(true, true), "Tap to zoom out");
  const row = {industry_desc: "Utilities", value: "445000", percent: "1.6"};
  assert.strictEqual(treemap_aria_label(row, true, false),
                     "Utilities $445,000 (1.6%). Press Enter to see its sub-industries.");
  assert.strictEqual(treemap_aria_label(row, false, false), "Utilities $445,000 (1.6%).");
  assert.strictEqual(treemap_aria_label(row, false, true), "Utilities $445,000 (1.6%). Press Enter to zoom out.");
});

test("legend_items counts the states each industry colors", () => {
  const tops = top_industries(rows);
  const first = legend_items(tops, true);
  assert.deepStrictEqual(first.map(i => i.code), ["52,53", "92", "21", "31-33"]);
  assert.deepStrictEqual(first.map(i => i.count), [41, 6, 2, 2]);
  const second = legend_items(tops, false);
  assert.strictEqual(second.reduce((n, i) => n + i.count, 0), 51);
  assert.ok(second.every(i => industry_colors[i.code] && industry_short_names[i.code]));
  assert.ok(!second.some(i => i.code === "52,53"));
});

test("state_names lists the states alphabetically", () => {
  const outlines = JSON.parse(fs.readFileSync(path.join(__dirname, "states_outlines.json"), "utf8"));
  const names = state_names(outlines);
  assert.strictEqual(names.length, 51);
  assert.strictEqual(names[0], "Alabama");
  assert.ok(names.includes("District of Columbia"));
});
