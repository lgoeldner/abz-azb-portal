-- Redesign: a ticket is its timeline. Whoever writes a ticket gives it to one or more Redaktion members and
-- (by default) checks the result; the steps are created, submitted (optional note and text), approved,
-- changes (required text), finished (handed in without a check) and reopened (a Passt taken back). The
-- stage (work, check, done) follows from the last step. Areas are plain labels.
--
-- Existing tickets are converted: title, description, Bereich, writer and assignees stay; the old status
-- becomes the matching steps. Dropped with the old model: type, size, goal, page estimate, review rounds,
-- votes, comments, former assignees and the areas' default reviewers.

ALTER TABLE tickets
 ADD COLUMN review boolean NOT NULL DEFAULT true,
 ADD COLUMN due_date date;

CREATE TABLE ticket_steps (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 ticket_id uuid NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('created','submitted','approved','changes','finished','reopened')),
 actor_id uuid NOT NULL REFERENCES users(id),
 note text NOT NULL DEFAULT '' CHECK(char_length(note)<=10000),
 doc_title text NOT NULL DEFAULT '' CHECK(char_length(doc_title)<=200),
 doc_body text NOT NULL DEFAULT '' CHECK(char_length(doc_body)<=100000),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 -- Only a hand-in carries a text, and a text has a title; a request for changes says what to change.
 CONSTRAINT ticket_steps_doc CHECK((kind IN ('submitted','finished') OR (doc_title='' AND doc_body='')) AND (doc_body='' OR btrim(doc_title)<>'')),
 CONSTRAINT ticket_steps_changes_text CHECK(kind<>'changes' OR btrim(note)<>''),
 CONSTRAINT ticket_steps_quiet CHECK(kind NOT IN ('created','approved','reopened') OR note='')
);
CREATE INDEX ticket_steps_ticket_idx ON ticket_steps(ticket_id,created_at,id);
CREATE INDEX ticket_steps_actor_idx ON ticket_steps(actor_id);

-- Every ticket has someone to do it: tickets nobody had taken go to whoever wrote them.
INSERT INTO ticket_assignees(ticket_id,user_id)
 SELECT t.id,t.created_by FROM tickets t WHERE NOT EXISTS(SELECT 1 FROM ticket_assignees a WHERE a.ticket_id=t.id);

-- The writer checks unless the ticket is only for them.
UPDATE tickets t SET review=EXISTS(SELECT 1 FROM ticket_assignees a WHERE a.ticket_id=t.id AND a.user_id<>t.created_by);

-- created, with the ticket's own timestamp
INSERT INTO ticket_steps(ticket_id,kind,actor_id,created_at)
 SELECT id,'created',created_by,created_at FROM tickets;

-- The first assignee (by name) stands for "who handed it in".
CREATE TEMP TABLE ticket_026_doer AS
 SELECT DISTINCT ON (a.ticket_id) a.ticket_id,a.user_id
 FROM ticket_assignees a JOIN users u ON u.id=a.user_id
 ORDER BY a.ticket_id,u.name,a.user_id;
-- A binding approval in the current round: who approved it.
CREATE TEMP TABLE ticket_026_approval AS
 SELECT DISTINCT ON (r.ticket_id) r.ticket_id,r.user_id,r.updated_at
 FROM ticket_reviews r JOIN tickets t ON t.id=r.ticket_id AND r.round=t.round
 WHERE r.verdict='approve' AND r.binding
 ORDER BY r.ticket_id,r.updated_at DESC;

-- In review: handed in, waiting for the check (or finished, when there is nobody else to check it).
INSERT INTO ticket_steps(ticket_id,kind,actor_id,created_at)
 SELECT t.id,CASE WHEN t.review THEN 'submitted' ELSE 'finished' END,d.user_id,greatest(t.status_changed_at,t.created_at+interval '1 millisecond')
 FROM tickets t JOIN ticket_026_doer d ON d.ticket_id=t.id WHERE t.status='review';
-- Done with an approval: handed in, then approved by the approver.
INSERT INTO ticket_steps(ticket_id,kind,actor_id,created_at)
 SELECT t.id,'submitted',d.user_id,greatest(t.status_changed_at,t.created_at+interval '1 millisecond')
 FROM tickets t JOIN ticket_026_doer d ON d.ticket_id=t.id JOIN ticket_026_approval p ON p.ticket_id=t.id
 WHERE t.status='done' AND t.review;
INSERT INTO ticket_steps(ticket_id,kind,actor_id,created_at)
 SELECT t.id,'approved',p.user_id,greatest(p.updated_at,t.status_changed_at,t.created_at)+interval '2 milliseconds'
 FROM tickets t JOIN ticket_026_approval p ON p.ticket_id=t.id
 WHERE t.status='done' AND t.review;
-- Done otherwise: finished.
INSERT INTO ticket_steps(ticket_id,kind,actor_id,created_at)
 SELECT t.id,'finished',d.user_id,greatest(t.status_changed_at,t.created_at+interval '1 millisecond')
 FROM tickets t JOIN ticket_026_doer d ON d.ticket_id=t.id
 WHERE t.status='done' AND NOT (t.review AND EXISTS(SELECT 1 FROM ticket_026_approval p WHERE p.ticket_id=t.id));

DROP TABLE ticket_026_doer, ticket_026_approval;
DROP TABLE ticket_reviews;
DROP TABLE ticket_former_assignees;
DROP TABLE ticket_events;
DROP TABLE area_reviewers;
DROP INDEX tickets_status_idx;
ALTER TABLE tickets
 DROP COLUMN type,
 DROP COLUMN size,
 DROP COLUMN goal,
 DROP COLUMN est_pages,
 DROP COLUMN status,
 DROP COLUMN round,
 DROP COLUMN status_changed_at;
