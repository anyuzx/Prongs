const assert = require('node:assert/strict');
const test = require('node:test');
const typeset = require('../src/utilities/transform/typeset');

test('typesets the caption and keeps SVG text and connectors intact', () => {
  const transform = typeset({ only: '.b-text', disable: ['hyphenate'] });
  const input = '<section class="b-text"><figure>'
    + '<svg viewBox="0 0 200 60"><text x="10" y="20">3D Structure</text>'
    + '<path d="M 20 40 L 180 40"></path></svg>'
    + '<figcaption>A 3D polymer structure</figcaption></figure></section>';
  const output = transform(input, 'index.html');

  const svg = output.match(/<svg\b[^>]*>.*?<\/svg>/)?.[0];
  assert.ok(svg);
  assert.match(svg, /<text\b[^>]*>3D Structure<\/text>/);
  assert.match(svg, /<path d="M 20 40 L 180 40"/);
  assert.doesNotMatch(svg, /<span\b/);
  assert.match(output, /<figcaption>A <span class="small-caps">3D<\/span> polymer structure<\/figcaption>/);
});
