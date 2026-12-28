-- Private texts have a separate lifecycle from the person's own Steckbrief.
CREATE TABLE steckbrief_suggestions (
 id uuid PRIMARY KEY,
 category_id uuid NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
 target_id uuid NOT NULL REFERENCES users(id),
 author_id uuid NOT NULL REFERENCES users(id),
 question text NOT NULL CHECK (question IN ('spitzname','drei_worte','erkennungszeichen','talent','spruch','pausenort','gruppenarbeit','superlativ','erinnerung','dank','in_zehn_jahren','vermissen','wunsch')),
 body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 1000),
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','referred','approved','declined')),
 version integer NOT NULL DEFAULT 1 CHECK (version > 0),
 idempotency_key uuid NOT NULL,
 request_hash text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (target_id <> author_id),
 UNIQUE (author_id,idempotency_key,question)
);
CREATE INDEX steckbrief_suggestions_category ON steckbrief_suggestions(category_id,created_at,id);
CREATE INDEX steckbrief_suggestions_target ON steckbrief_suggestions(target_id);

-- Lock both identities so an in-flight write cannot recreate texts after erasure.
-- Existing suggestions can still be reviewed after their author is disabled.
CREATE FUNCTION portal_guard_steckbrief_suggestion() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE person record; author_found boolean := false; target_found boolean := false;
BEGIN
 FOR person IN SELECT id,status,erased_at FROM users WHERE id IN (NEW.author_id,NEW.target_id) ORDER BY id FOR SHARE LOOP
  IF person.status='deleted' OR person.erased_at IS NOT NULL THEN
   RAISE EXCEPTION 'deleted user cannot own suggestions' USING ERRCODE='23514';
  END IF;
  IF person.id=NEW.author_id THEN
   author_found := true;
   IF TG_OP='INSERT' AND person.status<>'active' THEN
    RAISE EXCEPTION 'suggestion author must be active' USING ERRCODE='23514';
   END IF;
  END IF;
  IF person.id=NEW.target_id THEN target_found := true; END IF;
 END LOOP;
 IF NOT author_found OR NOT target_found THEN
  RAISE EXCEPTION 'unknown suggestion user' USING ERRCODE='23503';
 END IF;
 PERFORM 1 FROM categories WHERE id=NEW.category_id AND kind='steckbrief' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'suggestions require Steckbrief' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER steckbrief_suggestions_guard BEFORE INSERT OR UPDATE ON steckbrief_suggestions
 FOR EACH ROW EXECUTE FUNCTION portal_guard_steckbrief_suggestion();
