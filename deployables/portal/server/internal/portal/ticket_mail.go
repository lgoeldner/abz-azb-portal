package portal

// Ticket mail: one stacked mail per person for new assignments, then one follow-up
// after 7 and after 14 days. State lives in ticket_assignees.mail_stage (033).
// It shares the reminder budget, pause switch, opt-out and suppression.

import (
	"context"
	"errors"
	"fmt"
	"html"
	"log/slog"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	ticketMailDelay = 15 * time.Minute // collects assignments made in one sitting
	ticketMailHour  = 15               // Berlin; follow-ups wait for the afternoon
	ticketMailRows  = 10
)

// ticketMailUserSQL is the eligibility of the person, applied to users u.
const ticketMailUserSQL = `u.admitted AND u.login_enabled AND u.role IN ('manager','admin') AND u.email_reminders_enabled
 AND btrim(coalesce(u.login_email,''))<>''
 AND NOT EXISTS (SELECT 1 FROM mail_messages m JOIN mail_destinations d ON d.message_id=m.id
   WHERE m.user_id=u.id AND lower(d.recipient_snapshot)=lower(u.login_email)
     AND (m.status IN ('bounced','suppressed') OR EXISTS
       (SELECT 1 FROM mail_delivery_events e WHERE e.message_id=m.id AND e.status IN ('bounced','suppressed'))))`

type ticketMailRow struct {
	userID, name, email, ticketID, title, area, status string
	eligible                                           bool
	stage, target                                      int
	assignedAt                                         time.Time
}

// RunTicketMails sweeps every minute until the context ends.
func (m *MailService) RunTicketMails(ctx context.Context) {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	var notBefore time.Time // ponytail: provider backoff in memory; a restart just retries once early
	for {
		select {
		case <-ctx.Done():
			return
		case now := <-ticker.C:
			if now.Before(notBefore) {
				continue
			}
			retry, err := m.sweepTicketMails(ctx, now)
			if err != nil && ctx.Err() == nil {
				slog.Warn("ticket mail sweep failed", "error", err)
			}
			notBefore = now.Add(retry)
		}
	}
}

// sweepTicketMails sends what is due at now. It returns how long the provider asked to wait.
func (m *MailService) sweepTicketMails(ctx context.Context, now time.Time) (time.Duration, error) {
	berlin, err := time.LoadLocation("Europe/Berlin")
	if err != nil {
		return 0, err
	}
	now = now.In(berlin)
	// Calendar days, so a follow-up does not depend on the time of day of the assignment.
	day := func(t time.Time) time.Time {
		y, mo, d := t.In(berlin).Date()
		return time.Date(y, mo, d, 0, 0, 0, 0, time.UTC)
	}
	rows, err := m.db.Query(ctx, `SELECT u.id::text,u.name,coalesce(u.login_email,''),(`+ticketMailUserSQL+`),
 t.id::text,t.title,a.name,t.status,ta.mail_stage,ta.assigned_at
 FROM ticket_assignees ta JOIN users u ON u.id=ta.user_id JOIN tickets t ON t.id=ta.ticket_id JOIN areas a ON a.id=t.area_id
 WHERE ta.mail_stage<3 ORDER BY u.id,ta.assigned_at,t.id`)
	if err != nil {
		return 0, err
	}
	all, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (r ticketMailRow, err error) {
		err = row.Scan(&r.userID, &r.name, &r.email, &r.eligible, &r.ticketID, &r.title, &r.area, &r.status, &r.stage, &r.assignedAt)
		return r, err
	})
	if err != nil {
		return 0, err
	}
	people := map[string][]ticketMailRow{}
	for _, r := range all {
		switch age := int(day(now).Sub(day(r.assignedAt)).Hours() / 24); {
		case age >= 14:
			r.target = 3
		case age >= 7:
			r.target = 2
		default:
			r.target = 1
		}
		people[r.userID] = append(people[r.userID], r)
	}
	for userID, assigned := range people {
		var mail, silent []ticketMailRow
		trigger := false
		for _, r := range assigned {
			settled := now.Sub(r.assignedAt) >= ticketMailDelay
			if r.stage >= r.target {
				continue
			}
			wanted := r.status == "todo" || r.status == "in_progress" || r.stage == 0 && r.status == "review"
			switch {
			case wanted && r.eligible:
				mail = append(mail, r)
				trigger = trigger || r.stage == 0 && settled || r.stage > 0 && now.Hour() >= ticketMailHour
			case r.stage > 0 || settled:
				silent = append(silent, r) // handled without mail, so nothing piles up for later
			}
		}
		if len(silent) > 0 {
			if err := pgx.BeginFunc(ctx, m.db, func(tx pgx.Tx) error { _, err := moveTicketStages(ctx, tx, silent, false); return err }); err != nil {
				return 0, err
			}
		}
		if !trigger {
			continue
		}
		err := m.sendTicketMail(ctx, userID, mail)
		var failure *mailSendFailure
		switch {
		case err == nil:
		case !errors.As(err, &failure):
			return 0, err
		case failure.code == "paused" || failure.code == "quota_exhausted":
			return 0, nil // the claim rolled back; everything stays due
		case !failure.uncertain && (failure.code == "rate_limited" || failure.code == "provider_unavailable"):
			if err := pgx.BeginFunc(ctx, m.db, func(tx pgx.Tx) error { _, err := moveTicketStages(ctx, tx, mail, true); return err }); err != nil {
				return 0, err
			}
			return max(failure.retry, 10*time.Minute), nil
		}
	}
	return 0, nil
}

// moveTicketStages advances rows from stage to target (or back with undo) and counts the rows that still matched.
func moveTicketStages(ctx context.Context, tx pgx.Tx, rows []ticketMailRow, undo bool) (int, error) {
	moved := 0
	for _, r := range rows {
		from, to := r.stage, r.target
		if undo {
			from, to = to, from
		}
		tag, err := tx.Exec(ctx, `UPDATE ticket_assignees SET mail_stage=$4 WHERE ticket_id=$1 AND user_id=$2 AND mail_stage=$3`, r.ticketID, r.userID, from, to)
		if err != nil {
			return 0, err
		}
		moved += int(tag.RowsAffected())
	}
	return moved, nil
}

func (m *MailService) sendTicketMail(ctx context.Context, userID string, rows []ticketMailRow) error {
	base := strings.TrimRight(m.config.PublicURL, "/")
	name, email := rows[0].name, rows[0].email
	var content, text strings.Builder
	fresh, listed := 0, 0
	for _, section := range []struct {
		heading string
		isNew   bool
	}{{"Neu für dich", true}, {"Noch offen", false}} {
		first := true
		for _, r := range rows {
			if (r.stage == 0) != section.isNew {
				continue
			}
			if section.isNew {
				fresh++
			}
			if listed == ticketMailRows {
				continue
			}
			listed++
			if first {
				first = false
				content.WriteString(`<p style="margin:0 0 4px;font-weight:700;` + mailSans + `">` + section.heading + `</p>`)
				text.WriteString("\n" + section.heading + "\n")
			}
			link := base + "/tickets/" + r.ticketID
			content.WriteString(`<p style="margin:0;padding:10px 0;border-top:1px solid #e4e0d6;` + mailSans + `"><a href="` + html.EscapeString(link) + `" style="color:#141413;font-weight:700;text-decoration:none;">` +
				html.EscapeString(r.title) + `</a><br><span style="color:#5c5750;font-size:13px;">` + html.EscapeString(r.area) + `</span></p>`)
			fmt.Fprintf(&text, "- %s (%s): %s\n", r.title, r.area, link)
		}
		if !first {
			content.WriteString(`<p style="margin:0 0 20px;"></p>`)
		}
	}
	if more := len(rows) - listed; more > 0 {
		fmt.Fprintf(&content, `<p style="margin:0 0 20px;color:#5c5750;">und %d weitere</p>`, more)
		fmt.Fprintf(&text, "und %d weitere\n", more)
	}
	count := func(n int, one, many string) string {
		if n == 1 {
			return "1 " + one
		}
		return fmt.Sprintf("%d %s", n, many)
	}
	subject := count(fresh, "neues Ticket", "neue Tickets") + " für dich"
	if fresh == 0 {
		subject = count(len(rows), "Ticket", "Tickets") + " noch offen"
	}
	intro := "Hallo " + name + ", hier ist dein Stand im Ticket-Board."
	footer := "Du erhältst diese Mail, weil dir Tickets zugewiesen sind. Unter Einstellungen im Portal kannst du Erinnerungen und Ticket-Mails abschalten."
	_, err := m.send(ctx, mailSendRequest{
		UserID: userID, Kind: "reminder", Recipient: email, Name: name, Subject: subject,
		Text: intro + "\n" + text.String() + "\n" + base + "/tickets\n\n" + footer,
		HTML: mailHTML(subject, html.EscapeString(intro), content.String(), "Zu den Tickets", base+"/tickets", footer),
		// Runs inside the quota transaction: the mail is reserved only if every listed row is still due.
		Claim: func(ctx context.Context, tx pgx.Tx) error {
			var ok bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM users u WHERE u.id=$1 AND lower(u.login_email)=lower($2) AND `+ticketMailUserSQL+`)`, userID, email).Scan(&ok); err != nil {
				return err
			}
			moved, err := moveTicketStages(ctx, tx, rows, false)
			if err != nil {
				return err
			}
			if !ok || moved != len(rows) {
				return &mailSendFailure{code: "cancelled"}
			}
			return nil
		},
	})
	return err
}
