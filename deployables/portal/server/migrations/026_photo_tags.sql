-- Optional Stichwort per photo batch (a submission in a photo collection), also kept in revision history.
-- Additive: existing rows get the empty tag ("Ohne Stichwort").
ALTER TABLE submissions ADD COLUMN tag text NOT NULL DEFAULT '' CHECK (char_length(tag) <= 60);
ALTER TABLE revisions ADD COLUMN tag text NOT NULL DEFAULT '' CHECK (char_length(tag) <= 60);
