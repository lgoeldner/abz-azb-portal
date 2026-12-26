package main

import (
	"abizeitbetrug/server/internal/portal"
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	databaseReadyTimeout = 60 * time.Second
	databasePingTimeout  = 2 * time.Second
	databaseRetryDelay   = 500 * time.Millisecond
)

func main() {
	if e := run(); e != nil {
		slog.Error("portal stopped", "error", e)
		os.Exit(1)
	}
}

func waitForDatabase(ctx context.Context, ping func(context.Context) error, timeout, pingTimeout, retryDelay time.Duration) error {
	readyCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	ticker := time.NewTicker(retryDelay)
	defer ticker.Stop()

	for readyCtx.Err() == nil {
		pingCtx, pingCancel := context.WithTimeout(readyCtx, pingTimeout)
		err := ping(pingCtx)
		pingCancel()
		if err == nil && readyCtx.Err() == nil {
			return nil
		}
		select {
		case <-readyCtx.Done():
		case <-ticker.C:
		}
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	return errors.New("database readiness timed out")
}

func run() error {
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	command := "serve"
	if len(os.Args) > 1 {
		command = os.Args[1]
	}
	c, e := portal.LoadConfigForCommand(command)
	if e != nil {
		return e
	}
	pool, e := pgxpool.New(ctx, c.DatabaseURL)
	if e != nil {
		return errors.New("invalid database configuration")
	}
	defer pool.Close()
	if e = waitForDatabase(ctx, pool.Ping, databaseReadyTimeout, databasePingTimeout, databaseRetryDelay); e != nil {
		return e
	}
	switch command {
	case "migrate":
		return portal.Migrate(ctx, pool)
	case "seed":
		if e = portal.SeedWithIssuer(ctx, pool, c.Env, c.Issuer); e != nil {
			return e
		}
		if os.Getenv("SEED_PREVIEW") == "true" {
			return portal.SeedPreview(ctx, pool, portal.NewBlobStore(c), c.Env)
		}
		return nil
	case "users":
		// Invites are best effort: a roster import must keep working without mail credentials.
		var mailer *portal.MailService
		if mc, err := portal.LoadMailConfig(c.Env); err != nil {
			slog.Warn("invite emails disabled: mail is not configured")
		} else {
			mc.PublicURL = c.PublicURL
			mailer = portal.NewMailService(pool, mc)
		}
		return portal.RunUserCommand(ctx, pool, mailer, os.Args[2:], os.Stdout)
	case "erase":
		return portal.RunEraseCommand(ctx, pool, c, os.Args[2:], os.Stdout)
	case "reminders":
		return portal.RunReminderCommand(ctx, pool, c.Mail, os.Args[2:], os.Stdout)
	case "serve":
	default:
		return errors.New("usage: portal [serve|migrate|seed|users|reminders|erase]")
	}
	app, e := portal.New(ctx, c, pool)
	if e != nil {
		return e
	}
	go app.RunAnalyticsRetention(ctx)
	if c.ProjectManagement && app.Mail != nil {
		go app.Mail.RunTicketMails(ctx)
	}
	server := &http.Server{Addr: c.Addr, Handler: app, ReadHeaderTimeout: 10 * time.Second, ReadTimeout: 60 * time.Second, WriteTimeout: 120 * time.Second, IdleTimeout: 90 * time.Second, MaxHeaderBytes: 1 << 20}
	done := make(chan error, 1)
	go func() {
		slog.Info("portal listening", "addr", c.Addr, "environment", c.Env)
		done <- server.ListenAndServe()
	}()
	select {
	case e := <-done:
		if errors.Is(e, http.ErrServerClosed) {
			return nil
		}
		return e
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		return server.Shutdown(shutdown)
	}
}
