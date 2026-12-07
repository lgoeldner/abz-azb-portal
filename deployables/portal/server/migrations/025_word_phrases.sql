ALTER TABLE categories ADD COLUMN allow_phrases boolean NOT NULL DEFAULT false;
ALTER TABLE categories ADD CONSTRAINT categories_allow_phrases_check CHECK(kind='words' OR NOT allow_phrases);
