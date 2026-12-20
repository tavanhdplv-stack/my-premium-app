import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getItemImageUrl,
  isCorsImageHost,
  isLegacyQuotaLockedImageUrl,
  withImageRetryParam,
} from '../app/lib/uploadImage.ts';

describe('Image URL resolution & legacy quota detection', () => {
  it('resolves item images across image_url, imageUrl, image and single-item order fallback', () => {
    assert.equal(
      getItemImageUrl({ image_url: ' https://pub-1888cf4e11cb486781c3f90e3a3f38a3.r2.dev/a.webp ' }),
      'https://pub-1888cf4e11cb486781c3f90e3a3f38a3.r2.dev/a.webp'
    );
    assert.equal(getItemImageUrl({ imageUrl: 'https://example.com/b.jpg' }), 'https://example.com/b.jpg');
    assert.equal(getItemImageUrl({ image: 'https://example.com/c.jpg' }), 'https://example.com/c.jpg');
    assert.equal(getItemImageUrl({ image_url: 'null' }, 'https://example.com/order.jpg', true), 'https://example.com/order.jpg');
    assert.equal(getItemImageUrl({}, 'https://example.com/order.jpg', false), '');
    // Prefer newly uploaded canonical imageUrl over stale legacy image_url
    assert.equal(
      getItemImageUrl({
        imageUrl: 'https://pub-1888cf4e11cb486781c3f90e3a3f38a3.r2.dev/2026/12/new.webp',
        image_url: 'https://frxgqrhaqjywdlowhdac.supabase.co/storage/v1/object/public/images/old.jpg',
      }),
      'https://pub-1888cf4e11cb486781c3f90e3a3f38a3.r2.dev/2026/12/new.webp'
    );
  });

  it('flags only legacy quota-locked Supabase storage URLs and keeps R2/data URLs clean', () => {
    assert.equal(
      isLegacyQuotaLockedImageUrl('https://frxgqrhaqjywdlowhdac.supabase.co/storage/v1/object/public/images/x.jpg'),
      true
    );
    assert.equal(
      isLegacyQuotaLockedImageUrl('https://pub-1888cf4e11cb486781c3f90e3a3f38a3.r2.dev/2026/12/x.webp'),
      false
    );
    assert.equal(isLegacyQuotaLockedImageUrl('data:image/jpeg;base64,/9j/4AAQ'), false);
  });

  it('enables CORS mode consistently for R2 and storage hosts without corrupting external CDN URLs', () => {
    assert.equal(isCorsImageHost('https://pub-1888cf4e11cb486781c3f90e3a3f38a3.r2.dev/2026/12/a.webp'), true);
    assert.equal(isCorsImageHost('https://frxgqrhaqjywdlowhdac.supabase.co/storage/v1/object/public/images/a.jpg'), true);
    assert.equal(isCorsImageHost('https://scontent.fvte2-1.fna.fbcdn.net/photo.jpg'), false);
    assert.equal(isCorsImageHost('data:image/png;base64,abc'), false);
  });

  it('adds retry query parameters only on http(s) URLs so data URLs stay valid', () => {
    assert.equal(withImageRetryParam('https://example.com/a.jpg', 2), 'https://example.com/a.jpg?retry=2');
    assert.equal(withImageRetryParam('https://example.com/a.jpg?v=1', 2), 'https://example.com/a.jpg?v=1&retry=2');
    assert.equal(withImageRetryParam('data:image/png;base64,abc', 2), 'data:image/png;base64,abc');
    assert.equal(withImageRetryParam('blob:https://app.test/123', 1), 'blob:https://app.test/123');
  });
});
