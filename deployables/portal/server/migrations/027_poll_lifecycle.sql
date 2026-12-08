ALTER TABLE categories ADD COLUMN hidden boolean NOT NULL DEFAULT false;

UPDATE categories
SET status = 'closed', hidden = true, version = version + 1
WHERE kind IN ('person','proposal','words')
  AND status = 'draft' AND opened_at IS NOT NULL;

ALTER TABLE categories ADD CONSTRAINT categories_hidden_published_poll_check
CHECK (NOT hidden OR (kind IN ('person','proposal','words') AND status <> 'draft'));
