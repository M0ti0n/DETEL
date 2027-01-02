-- The number of the offer an order began as. What was nested while it was an offer carries that number in GNEZDO's job file, and belongs to the order.
ALTER TABLE ord ADD COLUMN offer_no text NOT NULL DEFAULT '';
