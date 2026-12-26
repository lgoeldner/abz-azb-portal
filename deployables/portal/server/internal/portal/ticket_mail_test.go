package portal

import (
	"context"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestTicketMails(t *testing.T) {
	pool, m := mailTestService(t, false)
	ctx := context.Background()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	count := func(sql string) (n int) {
		t.Helper()
		if err := pool.QueryRow(ctx, sql).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	exec(`DELETE FROM ticket_assignees`)
	exec(`UPDATE users SET role='manager',status='active' WHERE id=$1`, MiaID)
	berlin, err := time.LoadLocation("Europe/Berlin")
	if err != nil {
		t.Fatal(err)
	}
	// Fixed afternoon tomorrow, so rows inserted "now" are past the batching delay.
	y, mo, d := time.Now().In(berlin).Date()
	start := time.Date(y, mo, d+1, 16, 0, 0, 0, berlin)
	ticket := func() string {
		t.Helper()
		id := ID()
		exec(`INSERT INTO tickets(id,type,title,body,area_id,created_by,size,goal,status) SELECT $1,'aufgabe','<b>Titel</b>','',id,$2,'S','Ziel','in_progress' FROM areas LIMIT 1`, id, MiaID)
		return id
	}
	assign := func(id string, stage int) {
		exec(`INSERT INTO ticket_assignees(ticket_id,user_id,mail_stage) VALUES($1,$2,$3)`, id, MiaID, stage)
	}
	sweep := func(at time.Time, want int) {
		t.Helper()
		var wg sync.WaitGroup
		for range 2 { // concurrent sweeps must not duplicate
			wg.Add(1)
			go func() {
				defer wg.Done()
				if _, err := m.sweepTicketMails(ctx, at); err != nil {
					t.Error(err)
				}
			}()
		}
		wg.Wait()
		if got := count(`SELECT count(*) FROM mail_messages`); got != want {
			t.Fatalf("at %s: %d mails, want %d", at, got, want)
		}
	}

	assign(ticket(), 0)
	assign(ticket(), 0)
	assign(ticket(), 1) // self-assigned: follow-ups only
	assign(ticket(), 3) // predates the feature
	sweep(time.Now(), 0)

	if err := m.ensurePolicy(ctx); err != nil {
		t.Fatal(err)
	}
	exec(`UPDATE mail_policy SET paused=true`)
	sweep(start, 0)
	exec(`UPDATE mail_policy SET paused=false`)
	if n := count(`SELECT count(*) FROM ticket_assignees WHERE mail_stage=0`); n != 2 {
		t.Fatalf("paused sweep consumed assignments: %d due", n)
	}
	sweep(start, 1)
	sweep(start.Add(time.Hour), 1)
	sweep(start.AddDate(0, 0, 8), 2)
	sweep(start.AddDate(0, 0, 9), 2)
	sweep(start.AddDate(0, 0, 15), 3)
	sweep(start.AddDate(0, 0, 40), 3)

	// Opted out or finished work advances silently, so nothing arrives later.
	done, open := ticket(), ticket()
	assign(done, 0)
	exec(`UPDATE tickets SET status='done' WHERE id=$1`, done)
	exec(`UPDATE users SET email_reminders_enabled=false WHERE id=$1`, MiaID)
	assign(open, 0)
	sweep(start, 3)
	exec(`UPDATE users SET email_reminders_enabled=true WHERE id=$1`, MiaID)
	exec(`UPDATE tickets SET status='in_progress' WHERE id=$1`, done)
	sweep(start.Add(time.Hour), 3)

	// Editing the assignee set keeps existing rows.
	exec(`UPDATE ticket_assignees SET mail_stage=2 WHERE ticket_id=$1`, open)
	if err := setAssignees(ctx, pool, open, MiaID, []string{MiaID}, []string{MiaID}); err != nil {
		t.Fatal(err)
	}
	if n := count(`SELECT count(*) FROM ticket_assignees WHERE mail_stage=2`); n != 1 {
		t.Fatal("reassigning reset the mail stage")
	}

	page := mailHTML("T", "i", "", "b", "https://x.test", "f")
	if strings.Count(page, mailFontBase) != 3 || !strings.Contains(page, mailLogoSrc) {
		t.Fatal("template placeholders missing")
	}
}
