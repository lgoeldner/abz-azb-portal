-- Redesign: memory and idea collections are shown side by side as pills on one page, each with a short pill
-- label and a placeholder for its text field; photo collections keep a list of Stichwörter (kept by the
-- Redaktion) and every new photo batch carries one (from the list or the uploader's own). Additive: existing
-- collections get empty labels, existing photos and their history an empty Stichwort ("Ohne Stichwort").
ALTER TABLE categories
 ADD COLUMN short_name text NOT NULL DEFAULT '' CHECK(char_length(short_name)<=60),
 ADD COLUMN prompt text NOT NULL DEFAULT '' CHECK(char_length(prompt)<=300),
 ADD COLUMN photo_tags text[] NOT NULL DEFAULT '{}' CHECK(cardinality(photo_tags)<=50);
ALTER TABLE categories
 ADD CONSTRAINT categories_labels_kind CHECK(kind IN ('memory','idea') OR (short_name='' AND prompt='')),
 ADD CONSTRAINT categories_photo_tags_kind CHECK(kind='photo' OR cardinality(photo_tags)=0);
ALTER TABLE submissions ADD COLUMN tag text NOT NULL DEFAULT '' CHECK(char_length(tag)<=60);
ALTER TABLE revisions ADD COLUMN tag text NOT NULL DEFAULT '';
