package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/labstack/echo/v4"
)

func callReadyz(t *testing.T, ping DBPinger) (int, ReadyzResponse) {
	t.Helper()
	e := echo.New()
	req := httptest.NewRequest(http.MethodGet, "/readyz", nil)
	rec := httptest.NewRecorder()
	if err := NewReadyzHandler(ping)(e.NewContext(req, rec)); err != nil {
		t.Fatalf("handler returned error: %v", err)
	}
	var body ReadyzResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("body is not JSON: %v (%s)", err, rec.Body.String())
	}
	return rec.Code, body
}

func TestReadyzReadyWhenDatabaseAnswers(t *testing.T) {
	code, body := callReadyz(t, func(context.Context) error { return nil })

	if code != http.StatusOK {
		t.Fatalf("status = %d, want 200", code)
	}
	if !body.Ready || !body.Initialized {
		t.Fatalf("ready=%v initialized=%v, want both true", body.Ready, body.Initialized)
	}
	for _, name := range []string{"database", "apiSpec", "menu"} {
		dep, ok := body.Dependencies[name]
		if !ok {
			t.Fatalf("dependency %q missing: %+v", name, body.Dependencies)
		}
		if !dep.Reachable || dep.LastCheck == "" {
			t.Fatalf("dependency %q = %+v, want reachable with lastCheck", name, dep)
		}
	}
}

func TestReadyzNotReadyWhenDatabaseFails(t *testing.T) {
	code, body := callReadyz(t, func(context.Context) error {
		return errors.New("connection refused")
	})

	if code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want 503", code)
	}
	if body.Ready {
		t.Fatal("ready = true, want false")
	}
	db := body.Dependencies["database"]
	if db.Reachable || db.Error != "connection refused" {
		t.Fatalf("database = %+v, want unreachable with the ping error", db)
	}
}

func TestReadyzGivesUpOnSlowDatabase(t *testing.T) {
	code, body := callReadyz(t, func(ctx context.Context) error {
		<-ctx.Done()
		return ctx.Err()
	})

	if code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want 503", code)
	}
	if body.Dependencies["database"].Error == "" {
		t.Fatal("database error is empty, want the deadline error")
	}
}
