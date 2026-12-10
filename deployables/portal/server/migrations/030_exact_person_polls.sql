ALTER TABLE categories ADD COLUMN exact_choices boolean NOT NULL DEFAULT false;
ALTER TABLE categories ADD CONSTRAINT categories_exact_choices_check CHECK(NOT exact_choices OR (kind='person' AND NOT duo));
