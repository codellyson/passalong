-- A plan set by hand may be one the customer pays for by invoice, outside the payment provider. It
-- still ends on its date like one given free (migrations/0026_gifts.sql), but it is money, so it is
-- listed and counted as a subscription and the customer isn't told it was a gift.
ALTER TABLE plan_grant ADD COLUMN invoiced INTEGER NOT NULL DEFAULT 0;

-- The same about the plan they are on, or were last on, by hand. It says nothing once
-- `subscription_id` is set: from then the provider's subscription is the plan.
ALTER TABLE account ADD COLUMN plan_invoiced INTEGER NOT NULL DEFAULT 0;
ALTER TABLE team ADD COLUMN plan_invoiced INTEGER NOT NULL DEFAULT 0;
