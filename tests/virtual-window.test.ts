import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPrefixOffsets,
  computeVirtualWindow,
  estimateOrderRowHeight,
} from '../app/lib/virtualWindow.ts';

describe('Variable-height windowed virtual list engine', () => {
  it('renders small lists (<= minItemsToVirtualize) directly without spacers', () => {
    const offsets = buildPrefixOffsets(Array.from({ length: 25 }, () => 200));
    const win = computeVirtualWindow({
      offsets,
      scrollOffset: 0,
      viewportHeight: 800,
      minItemsToVirtualize: 40,
    });
    assert.equal(win.virtualized, false);
    assert.equal(win.startIndex, 0);
    assert.equal(win.endIndex, 25);
    assert.equal(win.topSpacerPx, 0);
    assert.equal(win.bottomSpacerPx, 0);
  });

  it('bounds mounted DOM items cleanly and preserves exact total height for 20,000 orders', () => {
    const heights = Array.from({ length: 20_000 }, (_, i) => (i % 3 === 0 ? 280 : 210));
    const offsets = buildPrefixOffsets(heights);
    const totalHeight = offsets[offsets.length - 1];

    const win = computeVirtualWindow({
      offsets,
      scrollOffset: 1_000_000,
      viewportHeight: 900,
      overscan: 5,
    });

    assert.equal(win.virtualized, true);
    const renderedCount = win.endIndex - win.startIndex;
    assert.ok(renderedCount > 0 && renderedCount <= 25, `expected bounded DOM window, got ${renderedCount}`);
    const renderedHeight = offsets[win.endIndex] - offsets[win.startIndex];
    assert.equal(win.topSpacerPx + renderedHeight + win.bottomSpacerPx, totalHeight);
  });

  it('estimates taller heights for multi-item orders with deposits', () => {
    const single = estimateOrderRowHeight({ items: [{ name: 'A' }], deposit: 0 }, 'mobile');
    const multi = estimateOrderRowHeight({ items: [{}, {}, {}, {}], deposit: 50000 }, 'mobile');
    assert.ok(multi > single);
  });
});
