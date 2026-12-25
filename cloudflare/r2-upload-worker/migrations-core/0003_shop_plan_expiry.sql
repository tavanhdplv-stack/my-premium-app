-- Add per-shop subscription expiry timestamp to shop_accounts in preorder-core D1
ALTER TABLE shop_accounts ADD COLUMN plan_expires_at TEXT;
