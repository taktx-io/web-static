// Figures (stage plan, phase 1): validation refuses what the stage could not show truthfully,
// rendering draws every value from the spec and nothing else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFigure, renderSvg, figureHtml, summary, dataRows } from '../../site/lib/figures.mjs';

const source = { label: 'report', href: '/flow/documentation/x' };
const diagram = () => ({
  id: 'd1', title: 'Two boxes', caption: 'A test.', source,
  nodes: [
    { id: 'a', col: 0, row: 0, kicker: 'IN', title: 'Clients' },
    { id: 'b', col: 1, row: 0, kicker: 'BUS', title: 'Kafka', accent: true },
  ],
  edges: [{ from: 'a', to: 'b', label: 'commands' }],
});
const chart = () => ({
  id: 'c1', type: 'bar', title: 'Throughput', caption: 'Measured.', source, max: 2000, ticks: [0, 1000, 2000],
  bars: [{ label: 'one node', value: 850, display: '~850 PI/s' }, { label: 'two nodes', value: 1700, display: '~1,700 PI/s' }],
});

test('valid diagram and chart pass', () => {
  assert.deepEqual(checkFigure('diagram', diagram()), []);
  assert.deepEqual(checkFigure('chart', chart()), []);
});

test('a figure without caption or source, or with a bad source, is refused', () => {
  const d = diagram(); delete d.caption; delete d.source;
  const p = checkFigure('diagram', d);
  assert.ok(p.some((x) => /caption/.test(x)) && p.some((x) => /source/.test(x)));
  assert.ok(checkFigure('chart', { ...chart(), source: { label: 'x', href: 'http://evil.example' } }).some((x) => /href/.test(x)));
  assert.ok(checkFigure('chart', { ...chart(), id: 'Bad Id' }).some((x) => /id/.test(x)));
  assert.ok(checkFigure('table', chart()).some((x) => /unknown/.test(x)));
});

test('diagram rules: positions, neighbours, unknown fields, lengths', () => {
  const clash = diagram(); clash.nodes[1].col = 0;
  assert.ok(checkFigure('diagram', clash).length);
  const far = diagram(); far.nodes[1].row = 2;
  assert.ok(checkFigure('diagram', far).length, 'edges join neighbours only');
  const extra = diagram(); extra.nodes[0].colour = 'red';
  assert.ok(checkFigure('diagram', extra).length, 'unknown node field');
  const long = diagram(); long.nodes[0].title = 'x'.repeat(35);
  assert.ok(checkFigure('diagram', long).length, 'title too long');
  const dangling = diagram(); dangling.edges[0].to = 'nope';
  assert.ok(checkFigure('diagram', dangling).length, 'edge to an unknown node');
});

test('chart rules: positive max, complete bars, ticks within range', () => {
  assert.ok(checkFigure('chart', { ...chart(), max: 0 }).length);
  assert.ok(checkFigure('chart', { ...chart(), ticks: [0, 3000] }).length);
  const c = chart(); delete c.bars[0].display;
  assert.ok(checkFigure('chart', c).length);
  assert.ok(checkFigure('chart', { ...chart(), type: 'pie' }).length);
});

test('the diagram SVG carries every node and edge from the spec', () => {
  const svg = renderSvg('diagram', diagram()).svg;
  assert.ok(svg.length > 0);
  assert.match(svg, /data-node="a"/); assert.match(svg, /data-node="b"/);
  assert.match(svg, /Clients/); assert.match(svg, /Kafka/); assert.match(svg, /commands/);
  assert.match(svg, /data-edge=/);
});

test('the chart SVG draws bars in proportion and formats ticks per language', () => {
  const svg = renderSvg('chart', chart()).svg;
  assert.equal((svg.match(/data-bar=/g) ?? []).length, 2);
  assert.match(svg, /~1,700 PI\/s/);
  const big = { ...chart(), max: 150000, ticks: [0, 50000, 150000] };
  assert.match(renderSvg('chart', big, 'en').svg, /50,000/);
  assert.match(renderSvg('chart', big, 'nl').svg, /50\.000/);
});

test('figure HTML: caption, source link, accessible name and a data table', () => {
  const html = figureHtml('chart', chart(), { dataLabel: 'Data', sourceLabel: 'Source', lang: 'en' });
  assert.match(html, /<figure class="stage-fig fig-chart" id="fig-c1" data-figure="chart:c1"/);
  assert.match(html, /role="img"/);
  assert.match(html, /<figcaption>[\s\S]*Measured\.[\s\S]*Source: <a href="\/flow\/documentation\/x">report<\/a>/);
  assert.match(html, /<details class="fig-data">[\s\S]*<table[^>]*>[\s\S]*one node[\s\S]*~850 PI\/s/);
  assert.ok(summary('chart', chart()).length > 0);
  assert.equal(dataRows('chart', chart()).length, 3, 'header plus two bars');
  assert.ok(dataRows('diagram', diagram()).length >= 2);
});

test('text from the spec is escaped', () => {
  const d = diagram(); d.nodes[0].title = '<script>';
  assert.doesNotMatch(renderSvg('diagram', d).svg, /<script>/);
});
