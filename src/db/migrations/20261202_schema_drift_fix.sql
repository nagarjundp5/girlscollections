-- Additive, idempotent schema drift fix (2026-12-02)
-- No drops, no type changes.

-- 1. addresses
ALTER TABLE addresses ADD COLUMN IF NOT EXISTS landmark text;

-- 2. user_carts
ALTER TABLE user_carts ADD COLUMN IF NOT EXISTS total integer NOT NULL DEFAULT 0;
ALTER TABLE user_carts ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';
ALTER TABLE user_carts ADD COLUMN IF NOT EXISTS reminder_sent_at timestamp with time zone;
ALTER TABLE user_carts ADD COLUMN IF NOT EXISTS reminder_count integer NOT NULL DEFAULT 0;

-- 3. notification_logs
ALTER TABLE notification_logs ADD COLUMN IF NOT EXISTS clicked_count integer NOT NULL DEFAULT 0;

-- 4. push_subscriptions
ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS user_id text;
ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS topic_orders boolean NOT NULL DEFAULT true;
ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS topic_offers boolean NOT NULL DEFAULT true;
ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS user_agent text;

-- 5. Missing indexes from src/db/schema.ts
CREATE INDEX IF NOT EXISTS orders_user_id_idx ON orders (user_id);
CREATE INDEX IF NOT EXISTS orders_status_idx ON orders (status);
CREATE INDEX IF NOT EXISTS orders_order_status_idx ON orders (order_status);
CREATE INDEX IF NOT EXISTS user_carts_status_idx ON user_carts (status);
