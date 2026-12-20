// app/lib/virtualWindow.ts
// Zero-dependency O(log N) variable-height windowed virtual scrolling engine.
// Keeps DOM node count bounded (~16-24 rows) even when rendering 10,000-100,000 orders.

export interface VirtualWindowInput {
  /** Prefix-sum array of length N + 1 from buildPrefixOffsets(heights). */
  offsets: number[];
  /** Pixels scrolled past the top of the list container (clamped >= 0). */
  scrollOffset: number;
  /** Visible viewport height in pixels. */
  viewportHeight: number;
  /** Number of extra items to keep mounted above and below the viewport. */
  overscan?: number;
  /** Lists with <= this many items render directly without spacer overhead. */
  minItemsToVirtualize?: number;
}

export interface VirtualWindowResult {
  startIndex: number;
  endIndex: number; // exclusive
  topSpacerPx: number;
  bottomSpacerPx: number;
  totalHeight: number;
  virtualized: boolean;
}

export function buildPrefixOffsets(heights: number[]): number[] {
  const n = heights.length;
  const offsets = new Array<number>(n + 1);
  offsets[0] = 0;
  for (let i = 0; i < n; i++) {
    const h = Number.isFinite(heights[i]) && heights[i] > 0 ? heights[i] : 1;
    offsets[i + 1] = offsets[i] + h;
  }
  return offsets;
}

/** Binary search for the first item index whose bottom edge exceeds targetPx. */
function findStartIndex(offsets: number[], targetPx: number): number {
  const count = offsets.length - 1;
  if (count <= 0 || targetPx <= 0) return 0;
  let lo = 0;
  let hi = count - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (offsets[mid + 1] <= targetPx) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

export function computeVirtualWindow({
  offsets,
  scrollOffset,
  viewportHeight,
  overscan = 6,
  minItemsToVirtualize = 40,
}: VirtualWindowInput): VirtualWindowResult {
  const count = Math.max(0, offsets.length - 1);
  const totalHeight = count > 0 ? offsets[count] : 0;

  if (count === 0) {
    return {
      startIndex: 0,
      endIndex: 0,
      topSpacerPx: 0,
      bottomSpacerPx: 0,
      totalHeight: 0,
      virtualized: false,
    };
  }

  if (count <= minItemsToVirtualize || viewportHeight <= 0) {
    return {
      startIndex: 0,
      endIndex: count,
      topSpacerPx: 0,
      bottomSpacerPx: 0,
      totalHeight,
      virtualized: false,
    };
  }

  const safeScroll = Math.max(0, Math.min(scrollOffset, totalHeight));
  const rawStart = findStartIndex(offsets, safeScroll);
  const rawEnd = findStartIndex(offsets, safeScroll + viewportHeight) + 1;

  const startIndex = Math.max(0, rawStart - overscan);
  const endIndex = Math.min(count, rawEnd + overscan);

  const topSpacerPx = offsets[startIndex];
  const bottomSpacerPx = Math.max(0, totalHeight - offsets[endIndex]);

  return {
    startIndex,
    endIndex,
    topSpacerPx,
    bottomSpacerPx,
    totalHeight,
    virtualized: true,
  };
}

/**
 * Estimates an order card/row height (including gap/border-spacing) so virtual spacer heights
 * stay proportional for single-item vs multi-item bills without layout thrashing.
 */
export function estimateOrderRowHeight(
  order: { items?: unknown[]; deposit?: number; notes?: string } | null | undefined,
  mode: 'mobile' | 'desktop'
): number {
  const itemCount = Array.isArray(order?.items) ? Math.max(1, order.items.length) : 1;
  const extraItems = Math.min(itemCount - 1, 6);
  const hasDeposit = Number(order?.deposit || 0) > 0;

  if (mode === 'mobile') {
    return 205 + extraItems * 58 + (hasDeposit ? 26 : 0);
  }
  return 96 + extraItems * 28 + (hasDeposit ? 14 : 0);
}
