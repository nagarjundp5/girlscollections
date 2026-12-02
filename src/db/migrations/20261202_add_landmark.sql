-- Add optional landmark column to addresses table (orders.shipping_address is jsonb and already supports landmark)
ALTER TABLE addresses ADD COLUMN IF NOT EXISTS landmark text;
