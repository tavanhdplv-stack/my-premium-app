import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getFallbackReceiptThumbDataUrl,
  isValidFetchedImageResponse,
} from '../app/lib/receiptExport.ts';

describe('Receipt PNG export image resilience', () => {
  it('rejects non-2xx responses and JSON/HTML error payloads returned as image fetches', () => {
    // Supabase 402 Exceeded Quota returns status 402 with application/json
    assert.equal(isValidFetchedImageResponse(false, 402, 'application/json;charset=UTF-8'), false);
    assert.equal(isValidFetchedImageResponse(false, 404, 'text/plain'), false);
    assert.equal(isValidFetchedImageResponse(true, 200, 'application/json'), false);
    assert.equal(isValidFetchedImageResponse(true, 200, 'text/html; charset=utf-8'), false);

    assert.equal(isValidFetchedImageResponse(true, 200, 'image/webp'), true);
    assert.equal(isValidFetchedImageResponse(true, 200, 'image/jpeg'), true);
    assert.equal(isValidFetchedImageResponse(true, 200, 'image/png'), true);
  });

  it('provides a valid raster PNG fallback data URL outside browser DOM', () => {
    const url = getFallbackReceiptThumbDataUrl();
    assert.equal(url.startsWith('data:image/png;base64,'), true);
  });
});
