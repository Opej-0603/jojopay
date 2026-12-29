-- Buyer registration no longer requires store-owner approval.
-- Activate existing pending buyer accounts.
-- Suspended accounts remain suspended.

UPDATE users
SET jp_access = 'active'
WHERE role = 'buyer'
  AND jp_access = 'pending';