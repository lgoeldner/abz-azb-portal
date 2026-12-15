package portal

import (
	"context"
	"log/slog"
	"math"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
)

func analyticsDays(r *http.Request) (int, error) {
	query := r.URL.Query()
	switch query.Get("days") {
	case "":
		if !query.Has("days") {
			return 30, nil
		}
	case "7":
		return 7, nil
	case "30":
		return 30, nil
	case "90":
		return 90, nil
	}
	return 0, bad("Wähle 7, 30 oder 90 Tage.")
}

func (a *App) analytics(w http.ResponseWriter, r *http.Request) error {
	if current(r).Role != "admin" {
		return forbidden()
	}
	days, err := analyticsDays(r)
	if err != nil {
		return err
	}
	ctx := r.Context()
	tx, err := a.DB.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var out Analytics
	if err := tx.QueryRow(ctx, "SELECT started_at FROM analytics_tracking WHERE singleton").Scan(&out.TrackingStartedAt); err != nil {
		return err
	}
	out.TrackingStartedAt = out.TrackingStartedAt.UTC()

	rows, err := tx.Query(ctx, `
		SELECT u.id::text,u.name,u.status,u.created_at,s.first_sign_in_at,s.last_sign_in_at,COALESCE(e.sign_ins,0)
		FROM users u
		LEFT JOIN analytics_sign_in_summary s ON s.user_id=u.id
		LEFT JOIN (
			SELECT user_id,count(*) AS sign_ins FROM analytics_sign_ins
			WHERE signed_in_at>=portal_analytics_day_start($1-1) AND signed_in_at<portal_analytics_day_start(-1)
			GROUP BY user_id
		) e ON e.user_id=u.id
		WHERE u.status<>'deleted'
		ORDER BY u.name,u.id`, days)
	if err != nil {
		return err
	}
	out.People, err = pgx.CollectRows(rows, pgx.RowToStructByPos[AnalyticsPerson])
	if err != nil {
		return err
	}
	for i := range out.People {
		person := &out.People[i]
		person.CreatedAt = person.CreatedAt.UTC()
		if person.FirstSignInAt != nil {
			*person.FirstSignInAt = person.FirstSignInAt.UTC()
		}
		if person.LastSignInAt != nil {
			*person.LastSignInAt = person.LastSignInAt.UTC()
		}
	}

	rows, err = tx.Query(ctx, `
		SELECT to_char(d.day,'YYYY-MM-DD'),COALESCE(e.sign_ins,0),COALESCE(e.people,0)
		FROM (
			SELECT (now() AT TIME ZONE 'Europe/Berlin')::date-offset_days AS day
			FROM generate_series(0,$1-1) offset_days
		) d
		LEFT JOIN (
			SELECT (signed_in_at AT TIME ZONE 'Europe/Berlin')::date AS day,count(*) AS sign_ins,count(DISTINCT user_id) AS people
			FROM analytics_sign_ins
			WHERE signed_in_at>=portal_analytics_day_start($1-1) AND signed_in_at<portal_analytics_day_start(-1)
			GROUP BY day
		) e USING (day)
		ORDER BY d.day`, days)
	if err != nil {
		return err
	}
	out.Daily, err = pgx.CollectRows(rows, pgx.RowToStructByPos[AnalyticsDay])
	if err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	jsonOut(w, http.StatusOK, out)
	return nil
}

func (a *App) analyticsSignIns(w http.ResponseWriter, r *http.Request) error {
	if current(r).Role != "admin" {
		return forbidden()
	}
	query := r.URL.Query()
	id := query.Get("user_id")
	if !validID(id) {
		return bad("Ungültige Personen-ID.")
	}
	days, err := analyticsDays(r)
	if err != nil {
		return err
	}
	const pageSize = 20
	page := int64(1)
	if query.Has("page") {
		page, err = strconv.ParseInt(query.Get("page"), 10, 64)
		if err != nil || page < 1 || page-1 > math.MaxInt64/pageSize {
			return bad("Ungültige Seitennummer.")
		}
	}
	rows, err := a.DB.Query(r.Context(), `
		SELECT e.signed_in_at
		FROM users u
		LEFT JOIN LATERAL (
			SELECT id,signed_in_at FROM analytics_sign_ins
			WHERE user_id=u.id AND signed_in_at>=portal_analytics_day_start($2-1)
			  AND signed_in_at<portal_analytics_day_start(-1)
			ORDER BY signed_in_at DESC,id DESC
			LIMIT $3 OFFSET $4
		) e ON true
		WHERE u.id=$1 AND u.status<>'deleted'
		ORDER BY e.signed_in_at DESC,e.id DESC`, id, days, pageSize+1, (page-1)*pageSize)
	if err != nil {
		return err
	}
	timestamps, err := pgx.CollectRows(rows, pgx.RowTo[*time.Time])
	if err != nil {
		return err
	}
	if len(timestamps) == 0 {
		return missing()
	}
	out := AnalyticsSignIns{Timestamps: []time.Time{}, HasMore: len(timestamps) > pageSize}
	for _, instant := range timestamps[:min(len(timestamps), pageSize)] {
		if instant != nil {
			out.Timestamps = append(out.Timestamps, instant.UTC())
		}
	}
	jsonOut(w, http.StatusOK, out)
	return nil
}

func (a *App) analyticsParticipation(w http.ResponseWriter, r *http.Request) error {
	if current(r).Role != "admin" {
		return forbidden()
	}
	ctx := r.Context()
	tx, err := a.DB.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	const publishedPoll = `c.kind IN ('person','proposal','words') AND c.status<>'draft' AND c.opened_at IS NOT NULL
		AND NOT ($1::boolean AND c.kind='words') AND NOT ($2::boolean AND c.duo)`
	rows, err := tx.Query(ctx, `
		SELECT c.id::text,c.name,c.status,c.hidden,c.closes_at
		FROM categories c WHERE `+publishedPoll+` ORDER BY c.name,c.id`, a.Config.HideWordCloud, a.Config.HideDuo)
	if err != nil {
		return err
	}
	now := time.Now()
	polls, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (AnalyticsPoll, error) {
		var poll AnalyticsPoll
		var deadline *time.Time
		err := row.Scan(&poll.ID, &poll.Name, &poll.Status, &poll.Hidden, &deadline)
		poll.Status = pollStatusAt(poll.Status, deadline, now)
		return poll, err
	})
	if err != nil {
		return err
	}
	rows, err = tx.Query(ctx, `
		SELECT b.user_id::text,b.poll_id::text,max(b.created_at)
		FROM ballots b
		JOIN categories c ON c.id=b.poll_id
		JOIN users u ON u.id=b.user_id
		WHERE u.status<>'deleted' AND `+publishedPoll+`
		GROUP BY b.user_id,b.poll_id
		ORDER BY b.user_id,b.poll_id`, a.Config.HideWordCloud, a.Config.HideDuo)
	if err != nil {
		return err
	}
	votes, err := pgx.CollectRows(rows, pgx.RowToStructByPos[AnalyticsVote])
	if err != nil {
		return err
	}
	for i := range votes {
		votes[i].LastVotedAt = votes[i].LastVotedAt.UTC()
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	jsonOut(w, http.StatusOK, AnalyticsParticipation{Polls: polls, Votes: votes})
	return nil
}

func (a *App) pruneSignIns(ctx context.Context) error {
	_, err := a.DB.Exec(ctx, "DELETE FROM analytics_sign_ins WHERE signed_in_at<portal_analytics_day_start(89)")
	return err
}

// RunAnalyticsRetention removes expired sign-in details at server startup and daily.
func (a *App) RunAnalyticsRetention(ctx context.Context) {
	ticker := time.NewTicker(24 * time.Hour)
	defer ticker.Stop()
	for ctx.Err() == nil {
		sweepCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
		err := a.pruneSignIns(sweepCtx)
		cancel()
		if err != nil && ctx.Err() == nil {
			slog.Warn("could not prune expired sign-in details")
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
