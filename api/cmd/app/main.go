package main

import (
	"log"
	"net/http"

	"api/internal/config"
	"api/internal/handler"
	"api/internal/middleware"
	"api/internal/model"

	"github.com/labstack/echo/v4"
	echoMiddleware "github.com/labstack/echo/v4/middleware"
)

func main() {
	// Load configuration
	cfg := config.Load()

	// Initialize database
	db, err := model.InitDB(cfg)
	if err != nil {
		log.Fatalf("Failed to initialize database: %v", err)
	}
	defer model.CloseDB()

	// Initialize authentication
	if err := handler.InitAuth(cfg.Paths.UserAuthConfPath, cfg.Paths.UserAuthDataPath); err != nil {
		log.Fatalf("Failed to initialize auth: %v", err)
	}

	// Initialize API spec
	if err := handler.InitAPISpec(); err != nil {
		log.Fatalf("Failed to initialize API spec: %v", err)
	}

	// Initialize menu
	if err := handler.InitMenu(cfg.Paths.MenuConfDataPath); err != nil {
		log.Fatalf("Failed to initialize menu: %v", err)
	}

	// Create Echo instance
	e := echo.New()

	// Global middleware
	e.Use(echoMiddleware.Logger())
	e.Use(echoMiddleware.Recover())
	e.Use(middleware.CORSMiddleware())
	e.Use(echoMiddleware.BodyDump(func(c echo.Context, reqBody, resBody []byte) {
		// Optional: log request/response bodies
	}))

	// Readiness endpoint (no auth required). 503 when the database is gone.
	e.Any("/readyz", handler.NewReadyzHandler(handler.PingDatabase))

	// Create handlers
	authHandler := handler.NewAuthHandler(db)
	diskHandler := handler.NewDiskHandler()
	menuHandler := handler.NewMenuHandler()
	healthHandler := handler.NewHealthHandler()
	workspaceHandler := handler.NewWorkspaceHandler()

	// API routes
	apiPath := "/api"

	// Auth routes (no auth middleware for login)
	auth := e.Group(apiPath + "/auth")
	auth.POST("/login", authHandler.Login)
	auth.POST("/validate", authHandler.Validate, middleware.AuthMiddleware(db))
	auth.POST("/logout", authHandler.Logout, middleware.AuthMiddleware(db))
	auth.POST("/userinfo", authHandler.Userinfo, middleware.AuthMiddleware(db))

	// Refresh token route (uses refresh token middleware)
	auth.POST("/refresh", authHandler.LoginRefresh, middleware.RefreshTokenMiddleware())

	// API routes (with auth middleware)
	api := e.Group(apiPath, middleware.AuthMiddleware(db))

	// Whether the linked services are answering. Behind the auth middleware: it
	// reports which services exist and where their specifications come from, which
	// is not for anyone who has not signed in.
	api.POST("/health/subsystems", healthHandler.Subsystems)

	// Disk endpoints
	api.POST("/disklookup", diskHandler.DiskLookup)
	api.POST("/availabledisktypebyproviderregion", diskHandler.AvailableDiskTypeByProviderRegion)

	// Menu endpoint
	api.POST("/getmenutree", menuHandler.GetMenuTree)

	// Tabular import (CSV / Excel) — parsing only. Validation stays in the console
	// so the interactive form and the import path share one set of rules.
	api.POST("/parsetabularimport", handler.ParseTabularImport)

	// Tabular export — builds a file from the selected connections in the same
	// layout the importer reads, so the column contract lives in one place.
	api.POST("/exporttabularconnections", handler.ExportTabularConnections)

	// Project management endpoints
	api.POST("/createproject", workspaceHandler.CreateProject)
	api.POST("/getprojectlist", workspaceHandler.GetProjectList)
	api.POST("/getprojectbyid", workspaceHandler.GetProjectById)
	api.POST("/updateprojectbyid", workspaceHandler.UpdateProjectById)
	api.POST("/deleteprojectbyid", workspaceHandler.DeleteProjectById)

	// Workspace endpoints
	api.POST("/getwpmappinglistbyworkspaceid", workspaceHandler.GetWPmappingListByWorkspaceId)
	api.POST("/getworkspaceuserrolemappinglistbyuserid", workspaceHandler.GetWorkspaceUserRoleMappingListByUserId)

	// API Test endpoints
	// Track workload deletion status — kept on the server, not the browser, so it can be resumed from anywhere.
	deleteRequestHandler := handler.NewDeleteRequestHandler(db)
	api.POST("/listdeleterequests", deleteRequestHandler.ListDeleteRequests)
	api.POST("/savedeleterequest", deleteRequestHandler.SaveDeleteRequest)
	api.POST("/updatedeleterequeststatus", deleteRequestHandler.UpdateDeleteRequestStatus)
	api.POST("/removedeleterequest", deleteRequestHandler.RemoveDeleteRequest)

	notificationHandler := handler.NewNotificationHandler(db)
	api.POST("/listnotifications", notificationHandler.ListNotifications)
	api.POST("/addnotification", notificationHandler.AddNotification)
	api.POST("/readnotification", notificationHandler.ReadNotification)
	api.POST("/readallnotifications", notificationHandler.ReadAllNotifications)

	trackedJobHandler := handler.NewTrackedJobHandler(db)
	api.POST("/listtrackedjobs", trackedJobHandler.ListTrackedJobs)
	api.POST("/savetrackedjob", trackedJobHandler.SaveTrackedJob)
	api.POST("/removetrackedjob", trackedJobHandler.RemoveTrackedJob)

	api.POST("/test", handler.ApiTestController)

	// API list endpoint (no auth required)
	e.GET(apiPath+"/list", handler.GetApiListController)

	// Generic API routing
	api.POST("/:operationId", handler.AnyController)
	api.POST("/:subsystemName/:operationId", handler.SubsystemAnyController)

	// Start server
	addr := cfg.GetServerAddr()
	log.Printf("Starting server on %s", addr)
	if err := e.Start(addr); err != nil && err != http.ErrServerClosed {
		log.Fatalf("Failed to start server: %v", err)
	}
}
