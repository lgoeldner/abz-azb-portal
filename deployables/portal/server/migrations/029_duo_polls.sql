ALTER TABLE categories ADD COLUMN duo boolean NOT NULL DEFAULT false;
ALTER TABLE categories ADD CONSTRAINT categories_duo_check CHECK(NOT duo OR (kind='person' AND max_choices=2));
