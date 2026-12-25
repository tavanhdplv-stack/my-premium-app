-- Add instant session revocation timestamps to shop_accounts and staff_accounts in preorder-core D1
ALTER TABLE shop_accounts ADD COLUMN token_revoked_after TEXT;
ALTER TABLE staff_accounts ADD COLUMN token_revoked_after TEXT;
