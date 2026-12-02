package handler

// Readiness of the console's own API server.
//
// The answer used to be a constant "OK", so the container stayed healthy even
// when the database behind logins and job tracking had gone away, and the first
// sign was a login that never came back.
//
// Only what the server itself depends on is checked. The API specification,
// the menu and the user settings are loaded at startup and the process exits if
// any of them fails, so a running server always has them; they are reported for
// completeness. The database is the one thing that can disappear while the
// server runs, so it is pinged on every call.
//
// The linked services are deliberately left out. The console has to open when
// one of them is down — that is exactly when people come to it to find out
// what is wrong — and the Service Status screen already reports each of them.
// Failing readiness on their account would mark the console unhealthy and stop
// containers that wait for it.

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"api/internal/model"

	"github.com/labstack/echo/v4"
)

// How long the database is given to answer. A database that takes longer than
// this cannot serve a login either.
const readyzDBTimeout = 2 * time.Second

// ReadyzDependency is the state of one thing the server needs.
type ReadyzDependency struct {
	Reachable bool   `json:"reachable"`
	LastCheck string `json:"lastCheck"`
	Error     string `json:"error,omitempty"`
}

// ReadyzResponse follows pattern B of the shared readiness contract: ready says
// whether requests can be served, initialized whether startup loading is done,
// and dependencies carries the state of each one so a failure names its cause.
type ReadyzResponse struct {
	Ready        bool                        `json:"ready"`
	Initialized  bool                        `json:"initialized"`
	Message      string                      `json:"message"`
	Dependencies map[string]ReadyzDependency `json:"dependencies"`
}

// DBPinger checks that the database answers.
type DBPinger func(ctx context.Context) error

// PingDatabase pings the database the server was started with.
func PingDatabase(ctx context.Context) error {
	db := model.GetDB()
	if db == nil {
		return fmt.Errorf("database is not initialized")
	}
	sqlDB, err := db.DB()
	if err != nil {
		return err
	}
	return sqlDB.PingContext(ctx)
}

// NewReadyzHandler returns the readiness handler. The pinger is passed in so a
// test can stand in for the database.
func NewReadyzHandler(ping DBPinger) echo.HandlerFunc {
	return func(c echo.Context) error {
		now := time.Now().UTC().Format(time.RFC3339)

		ctx, cancel := context.WithTimeout(c.Request().Context(), readyzDBTimeout)
		defer cancel()

		database := ReadyzDependency{Reachable: true, LastCheck: now}
		if err := ping(ctx); err != nil {
			database = ReadyzDependency{Reachable: false, LastCheck: now, Error: err.Error()}
		}

		// Loaded at startup; a running server always has them.
		loaded := ReadyzDependency{Reachable: true, LastCheck: now}

		resp := ReadyzResponse{
			Ready:       database.Reachable,
			Initialized: true,
			Dependencies: map[string]ReadyzDependency{
				"database": database,
				"apiSpec":  loaded,
				"menu":     loaded,
			},
		}
		if !resp.Ready {
			resp.Message = "database is not reachable"
			return c.JSON(http.StatusServiceUnavailable, resp)
		}
		resp.Message = "ready"
		return c.JSON(http.StatusOK, resp)
	}
}
