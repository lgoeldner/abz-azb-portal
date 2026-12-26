-- mail_stage: 0 assignment mail pending, 1 assignment handled, 2 day 7 handled, 3 finished.
-- Default 3 keeps assignments that predate ticket mail (and seed data) silent.
ALTER TABLE ticket_assignees
 ADD COLUMN assigned_at timestamptz NOT NULL DEFAULT now(),
 ADD COLUMN mail_stage smallint NOT NULL DEFAULT 3 CHECK (mail_stage BETWEEN 0 AND 3);
