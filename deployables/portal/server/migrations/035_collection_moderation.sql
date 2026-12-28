-- Editorial work can be offered independently of collection intake/lifecycle.
ALTER TABLE categories ADD COLUMN needs_moderation boolean NOT NULL DEFAULT false;
ALTER TABLE categories ADD CONSTRAINT categories_contribution_moderation_check
 CHECK (NOT needs_moderation OR kind IN ('idea','quote','memory','photo','steckbrief'));
