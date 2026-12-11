package routes

import (
	"fanuc-backend/config"
	"fanuc-backend/controllers"
	"fanuc-backend/handlers"
	"fanuc-backend/middleware"
	"fanuc-backend/services"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
)

func SetupRoutes(r *gin.Engine) {
	// Initialize services
	db := config.GetDB()
	companyProfileService := services.NewCompanyProfileService(db)

	// Initialize controllers
	authController := &controllers.AuthController{}
	productController := &controllers.ProductController{}
	categoryController := &controllers.CategoryController{}
	orderController := &controllers.OrderController{}
	userController := &controllers.UserController{}
	bannerController := &controllers.BannerController{}
	purchaseLinkController := &controllers.PurchaseLinkController{}
	homepageContentController := &controllers.HomepageContentController{}
	companyProfileController := controllers.NewCompanyProfileController(companyProfileService)
	dashboardController := controllers.NewDashboardController()
	contactHandler := handlers.NewContactHandler(db)
	couponController := &controllers.CouponController{}
	customerController := &controllers.CustomerController{}
	emailController := &controllers.EmailController{}
	resendWebhookController := &controllers.ResendWebhookController{}
	ticketController := &controllers.TicketController{}
	mediaController := &controllers.MediaController{}
	watermarkController := &controllers.WatermarkController{}
	shippingRateController := &controllers.ShippingRateController{}
	merchantFeedController := &controllers.MerchantFeedController{}
	backupController := &controllers.BackupController{}
	cacheController := &controllers.CacheController{}
	hotlinkController := &controllers.HotlinkController{}
	payPalController := &controllers.PayPalController{}
	socialLinksController := &controllers.SocialLinksController{}
	analyticsController := &controllers.AnalyticsController{}
	newsController := &controllers.NewsController{}
	productOptimizationController := &controllers.ProductOptimizationController{}
	datasheetController := &controllers.DatasheetController{}
	indexNowController := &controllers.IndexNowController{}
	ebayImportDraftController := &controllers.EbayImportDraftController{}
	aiAgentController := &controllers.AIAgentController{}
	reviewController := &controllers.ReviewController{}
	homepageDraftController := &controllers.HomepageDraftController{}
	turnstileController := &controllers.TurnstileController{}
	googleLoginSettingsController := &controllers.GoogleLoginSettingsController{}
	botShieldController := &controllers.BotShieldController{}
	// Resume durable product catalog imports after a backend restart.
	services.StartProductCatalogImportDaemon(db)

	// Health check endpoint
	r.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{
			"status":  "ok",
			"message": "FANUC Backend API is running",
		})
	})

	// API v1 routes
	v1 := r.Group("/api/v1")
	{
		// Public routes (no authentication required)
		public := v1.Group("/public")
		{
			// Categories (public read access) - cached
			public.GET("/categories", middleware.CachePublicGET(middleware.CacheTTLCategories(), "cache:public:categories:"), categoryController.GetCategories)
			public.GET("/categories/path/*path", middleware.CachePublicGET(middleware.CacheTTLCategories(), "cache:public:categories:"), categoryController.GetCategoryByPath)

			public.GET("/categories/:id", middleware.CachePublicGET(middleware.CacheTTLCategories(), "cache:public:categories:"), categoryController.GetCategory)
			public.GET("/categories/:id/trail", middleware.CachePublicGET(middleware.CacheTTLCategories(), "cache:public:categories:"), categoryController.GetCategoryTrail)
			public.GET("/categories/slug/:slug", middleware.CachePublicGET(middleware.CacheTTLCategories(), "cache:public:categories:"), categoryController.GetCategoryBySlug)

			// Products (public read access) - cached
			public.GET("/products", middleware.CachePublicGET(middleware.CacheTTLProducts(), "cache:public:products:"), productController.GetProducts)
			// Key prefix sits under "cache:public:products:" so product mutations clear it too.
			public.GET("/products/sitemap", middleware.CachePublicGET(middleware.CacheTTLSitemap(), "cache:public:products:sitemap:"), productController.GetProductSitemapEntries)
			public.GET("/products/default-image", watermarkController.DefaultProductImage)
			public.GET("/products/default-image/:sku", watermarkController.DefaultProductImage)
			// Image validators may probe generated media with HEAD before GET.
			public.HEAD("/products/default-image", watermarkController.DefaultProductImage)
			public.HEAD("/products/default-image/:sku", watermarkController.DefaultProductImage)

			// Shipping (public)
			public.GET("/shipping/countries", middleware.CachePublicGET(middleware.CacheTTLShipping(), "cache:public:shipping_countries:"), shippingRateController.PublicCountries)
			public.GET("/shipping/quote", middleware.CachePublicGET(180*time.Second, "cache:public:shipping_quote:"), shippingRateController.PublicQuote)
			public.GET("/shipping/free-countries", middleware.CachePublicGET(middleware.CacheTTLShipping(), "cache:public:shipping_countries:"), shippingRateController.PublicFreeShippingCountries)
			public.GET("/shipping/merchant-quotes", middleware.CachePublicGET(middleware.CacheTTLShipping(), "cache:public:shipping_countries:"), merchantFeedController.GetMerchantShippingQuotes)
			public.GET("/merchant/feed.xml", merchantFeedController.GetMerchantFeedXML)

			// Product detail endpoints are also cached (same TTL as product list)
			public.GET("/products/:id", middleware.CachePublicGET(middleware.CacheTTLProducts(), "cache:public:product:"), productController.GetProduct)
			public.GET("/products/sku", middleware.CachePublicGETWithNotFound(middleware.CacheTTLProducts(), 60*time.Second, "cache:public:product_sku_query:"), productController.GetProductBySKUQuery) // query param: sku=...
			public.GET("/products/sku/:sku", middleware.CachePublicGETWithNotFound(middleware.CacheTTLProducts(), 60*time.Second, "cache:public:product_sku:"), productController.GetProductBySKU)       // legacy: path param

			// Banners (public read access) - cached
			public.GET("/banners", middleware.CachePublicGET(middleware.CacheTTLHomepage(), "cache:public:banners:"), bannerController.GetPublicBanners)

			// Homepage Content (public read access) - cached
			public.GET("/homepage-content", middleware.CachePublicGET(middleware.CacheTTLHomepage(), "cache:public:homepage:"), homepageContentController.GetHomepageContents)

			public.GET("/homepage-content/section/:section_key", middleware.CachePublicGET(middleware.CacheTTLHomepage(), "cache:public:homepage:"), homepageContentController.GetHomepageContentBySection)

			// Company Profile (public read access) - cached
			public.GET("/company-profile", middleware.CachePublicGET(middleware.CacheTTLHomepage(), "cache:public:company_profile:"), companyProfileController.GetCompanyProfile)
			public.GET("/analytics/config", middleware.CachePublicGET(middleware.CacheTTLHomepage(), "cache:public:analytics:"), analyticsController.GetTrackingCode)
			public.POST("/analytics/collect", middleware.IPRateLimit("analytics_collect", 1200, time.Hour), analyticsController.Collect)

			// Pure-code Anti-Bot Shield (internal inspect, PoW verify, honeypot trap)
			public.POST("/shield/inspect", botShieldController.Inspect)
			public.GET("/shield/hotlist", botShieldController.Hotlist)
			public.GET("/shield/badge", botShieldController.ServeBadge)
			public.POST("/shield/pow/verify", middleware.IPRateLimit("shield_pow_verify", 40, 5*time.Minute), botShieldController.VerifyPoW)
			public.GET("/shield/honeypot", botShieldController.Honeypot)
			public.POST("/shield/honeypot", botShieldController.Honeypot)

			// Contact form submission (public access, rate limited)
			public.POST("/contact", middleware.IPRateLimit("public_contact", 8, 10*time.Minute), contactHandler.SubmitContact)

			// Coupon validation (public access, anti-enumeration rate limit)
			public.POST("/coupons/validate", middleware.IPRateLimit("coupon_validate", 25, 5*time.Minute), couponController.ValidateCoupon)

			// Public store configuration (cached in Redis)
			public.GET("/paypal/config", middleware.CachePublicGET(300*time.Second, "cache:public:config:"), payPalController.GetPublicConfig)
			public.GET("/turnstile/config", middleware.CachePublicGET(300*time.Second, "cache:public:config:"), turnstileController.GetPublicConfig)
			public.GET("/social-links", middleware.CachePublicGET(300*time.Second, "cache:public:config:"), socialLinksController.GetPublicConfig)

			// Email (public config cached, send-code rate limited, RFC 8058 one-click unsubscribe)
			public.GET("/email/config", middleware.CachePublicGET(300*time.Second, "cache:public:config:"), emailController.GetPublicConfig)
			public.POST("/email/send-code", middleware.IPRateLimit("email_send_code", 6, 10*time.Minute), emailController.SendCode)
			public.GET("/email/unsubscribe", emailController.Unsubscribe)
			public.POST("/email/unsubscribe", emailController.Unsubscribe)
			public.GET("/indexnow/key", indexNowController.GetPublicKey)
			// Single-use short-lived backup download ticket (minted by admin-only endpoint)
			public.GET("/backup/download/:ticket", backupController.DownloadByTicket)

			// News / Articles (public read access)
			public.GET("/news", middleware.CachePublicGET(middleware.CacheTTLContent(), "cache:public:news:"), newsController.GetPublicArticles)
			public.GET("/news/path/*path", middleware.CachePublicGET(middleware.CacheTTLContent(), "cache:public:news:"), newsController.GetPublicArticleByPath)
			public.GET("/news/:id", middleware.CachePublicGET(middleware.CacheTTLContent(), "cache:public:news:"), newsController.GetPublicArticle)
			public.GET("/news/slug/:slug", middleware.CachePublicGET(middleware.CacheTTLContent(), "cache:public:news:"), newsController.GetPublicArticleBySlug)
		}

		// Authentication routes
		auth := v1.Group("/auth")
		{
			auth.POST("/login", middleware.LoginRateLimitMiddleware(), authController.Login)
			auth.POST("/password-reset/request", middleware.LoginRateLimitMiddleware(), authController.RequestPasswordReset)
			auth.POST("/password-reset/confirm", middleware.IPRateLimit("admin_reset_confirm", 10, 15*time.Minute), authController.ConfirmPasswordReset)

			// Protected auth routes
			authProtected := auth.Group("")
			authProtected.Use(middleware.AuthMiddleware())
			{
				authProtected.GET("/profile", authController.GetProfile)
				authProtected.PUT("/profile", authController.UpdateProfile)
				authProtected.POST("/change-password", authController.ChangePassword)
			}
		}

		// Admin routes (authentication required)
		admin := v1.Group("/admin")
		admin.Use(middleware.AuthMiddleware())
		{
			aiAgent := admin.Group("/ai-agent")
			aiAgent.Use(middleware.EditorOrAdmin())
			{
				aiAgent.GET("/status", aiAgentController.Status)
				aiAgent.POST("/chat", aiAgentController.Chat)
				aiAgent.POST("/chat/stream", aiAgentController.ChatStream)
				// Persisted chat sessions: history, resume-after-refresh, per-conversation locking.
				aiAgent.GET("/conversations", aiAgentController.ListConversations)
				aiAgent.GET("/conversations/:id", aiAgentController.GetConversation)
				aiAgent.GET("/conversations/:id/stream", aiAgentController.ResumeConversationStream)
				aiAgent.DELETE("/conversations/:id", aiAgentController.DeleteConversation)
				aiAgent.POST("/article-draft", aiAgentController.GenerateArticleDraft)
				aiAgent.POST("/prices/preview", aiAgentController.PreviewPrices)
				aiAgent.POST("/apply", aiAgentController.Apply)
				aiAgent.POST("/seo/jobs", aiAgentController.StartSelectedSEO)
				aiAgent.POST("/seo/candidates", aiAgentController.StartCandidateSEO)
				aiAgent.POST("/seo/category-jobs", middleware.AdminOnly(), aiAgentController.StartCategoryOptimizationJob)
				aiAgent.POST("/seo/audit", aiAgentController.SEOAudit)
				aiAgent.POST("/seo/auto-fix", aiAgentController.StartSEOAutoFix)
				aiAgent.POST("/category-seo", middleware.AdminOnly(), aiAgentController.OptimizeCategorySEO)
				aiAgent.GET("/seo/jobs", aiAgentController.ListSEOJobs)
				aiAgent.GET("/seo/jobs/:id", aiAgentController.GetSEOJob)
				aiAgent.GET("/seo/jobs/:id/items", aiAgentController.ListSEOJobItems)
				aiAgent.POST("/seo/jobs/:id/pause", aiAgentController.PauseSEOJob)
				aiAgent.POST("/seo/jobs/:id/resume", aiAgentController.ResumeSEOJob)
				aiAgent.POST("/seo/jobs/:id/end", aiAgentController.EndPausedSEOJob)
				aiAgent.GET("/seo/stats", middleware.CachePublicGET(30*time.Second, "cache:admin:aiseo:"), aiAgentController.GetSEOStats)
				aiAgent.GET("/prompts", aiAgentController.ListPromptPresets)
				aiAgent.POST("/prompts", aiAgentController.CreatePromptPreset)
				aiAgent.PUT("/prompts/:id", aiAgentController.UpdatePromptPreset)
				aiAgent.DELETE("/prompts/:id", aiAgentController.DeletePromptPreset)
				aiAgent.POST("/prompts/:id/use", aiAgentController.MarkPromptPresetUsed)
				aiAgent.GET("/settings", middleware.AdminOnly(), aiAgentController.GetSettings)
				aiAgent.PUT("/settings", middleware.AdminOnly(), aiAgentController.UpdateSettings)
				aiAgent.GET("/profiles", middleware.AdminOnly(), aiAgentController.ListProfiles)
				aiAgent.POST("/profiles", middleware.AdminOnly(), aiAgentController.CreateProfile)
				aiAgent.PUT("/profiles/:id", middleware.AdminOnly(), aiAgentController.UpdateProfile)
				aiAgent.DELETE("/profiles/:id", middleware.AdminOnly(), aiAgentController.DeleteProfile)
				aiAgent.POST("/profiles/:id/activate", middleware.AdminOnly(), aiAgentController.ActivateProfile)
				aiAgent.POST("/test-connection", middleware.AdminOnly(), aiAgentController.TestProfileConnection)
			}
			// Dashboard statistics (admin and editor access)
			dashboard := admin.Group("/dashboard")
			dashboard.Use(middleware.EditorOrAdmin())
			{
				dashboard.GET("/stats", middleware.CachePublicGET(30*time.Second, "cache:admin:dashboard:"), dashboardController.GetDashboardStats)
				dashboard.GET("/recent-orders", middleware.CachePublicGET(15*time.Second, "cache:admin:dashboard:"), dashboardController.GetRecentOrders)
				dashboard.GET("/top-products", middleware.CachePublicGET(60*time.Second, "cache:admin:dashboard:"), dashboardController.GetTopProducts)
				dashboard.GET("/revenue", middleware.CachePublicGET(60*time.Second, "cache:admin:dashboard:"), dashboardController.GetRevenueData)
			}

			// Category management (admin and editor access)
			categories := admin.Group("/categories")
			categories.Use(middleware.EditorOrAdmin())
			{
				categories.GET("", middleware.CachePublicGET(30*time.Second, "cache:admin:categories:"), categoryController.GetCategories)
				categories.GET("/:id", categoryController.GetCategory)
				categories.POST("", categoryController.CreateCategory)
				categories.PUT("/reorder", categoryController.ReorderCategories)
				categories.PUT("/:id", categoryController.UpdateCategory)
				categories.GET("/:id/deletion-impact", categoryController.GetCategoryDeletionImpact)
				categories.POST("/cleanup/preview", middleware.AdminOnly(), categoryController.PreviewCategoryCleanup)
				categories.POST("/cleanup/apply", middleware.AdminOnly(), categoryController.ApplyCategoryCleanup)
				categories.DELETE("/:id", middleware.AdminOnly(), categoryController.DeleteCategory)
			}

			// Product management (admin and editor access)
			products := admin.Group("/products")
			products.Use(middleware.EditorOrAdmin())
			{
				// Bulk import (XLSX)
				products.GET("/import/template", productController.DownloadImportTemplate)
				products.POST("/import/xlsx", productController.ImportProductsXLSX)
				products.GET("/import/xlsx/tasks/:id", productController.GetProductImportTask)

				// Bulk update is_active / is_featured
				products.PUT("/bulk-update", productController.BulkUpdateProducts)
				products.POST("/selection-ids", productController.GetBulkProductSelectionIDs)
				products.POST("/import/csv", productController.ImportProductsQuoteCSV)
				products.POST("/standardize-titles", middleware.AdminOnly(), productOptimizationController.StandardizeProductTitles)
				products.POST("/classification-audit", middleware.AdminOnly(), productOptimizationController.AuditProductClassifications)
				products.POST("/auto-optimize-categories", middleware.AdminOnly(), productOptimizationController.AutoOptimizeProductCategories)
				products.GET("/optimization-status", productOptimizationController.GetOptimizationStatus)
				// Datasheets.com product search API: one supervised part-number
				// lookup at a time. The account allows 5,000 calls a month against
				// hundreds of thousands of SKUs, so there is no bulk path; results
				// reach a product only through an approved draft.
				products.POST("/datasheet-search", datasheetController.Search)
				products.POST("/datasheet-draft", datasheetController.ToDraft)
				products.GET("/datasheet-drafts", datasheetController.ListDrafts)
				products.GET("/datasheet-drafts/:id", datasheetController.GetDraft)
				products.POST("/datasheet-drafts/:id/approve", datasheetController.ApproveDraft)
				products.POST("/datasheet-drafts/:id/reject", datasheetController.RejectDraft)
				products.GET("/datasheet-cache", datasheetController.ListCache)
				datasheetSettings := products.Group("/datasheet-settings")
				datasheetSettings.Use(middleware.AdminOnly())
				{
					datasheetSettings.GET("", datasheetController.GetSettings)
					datasheetSettings.PUT("", datasheetController.UpdateSettings)
					datasheetSettings.POST("/test", datasheetController.TestKey)
				}
				products.POST("/optimize", productOptimizationController.OptimizeProduct)
				products.POST("/bulk-optimize", productOptimizationController.BulkOptimizeProducts)

				// Bulk: apply/remove default watermark image URL
				products.GET("/bulk-default-image/brands", productController.ListProductImageAutofillBrands)
				products.PUT("/bulk-default-image/apply", productController.BulkApplyDefaultImage)
				products.PUT("/bulk-default-image/remove", productController.BulkRemoveDefaultImage)
				products.PUT("/bulk-category-image", productController.BulkApplyCategoryImage)

				products.GET("", productController.GetProducts)
				products.GET("/:id", productController.GetProduct)
				products.POST("", productController.CreateProduct)
				products.PUT("/:id", productController.UpdateProduct)
				products.DELETE("/:id", middleware.AdminOnly(), productController.DeleteProduct)

				// Product image management
				products.POST("/:id/images", productController.AddImage)
				products.GET("/:id/images", productController.GetProductImages)
				// Note: controller expects :imageIndex for deletion
				products.DELETE("/:id/images/:imageIndex", middleware.AdminOnly(), productController.DeleteImage)
			}

			// eBay import draft management (admin and editor access)
			ebayImportDrafts := admin.Group("/ebay-import-drafts")
			ebayImportDrafts.Use(middleware.EditorOrAdmin())
			{
				ebayImportDrafts.POST("/upload", ebayImportDraftController.Upload)
				ebayImportDrafts.GET("", ebayImportDraftController.List)
				ebayImportDrafts.POST("/selection-ids", ebayImportDraftController.SelectionIDs)
				ebayImportDrafts.POST("/bulk-confirm", ebayImportDraftController.BulkConfirm)
				ebayImportDrafts.POST("/json-import", ebayImportDraftController.StartJSONImport)
				ebayImportDrafts.POST("/json-import/tasks", ebayImportDraftController.CreateJSONImportTask)
				ebayImportDrafts.GET("/json-import/tasks/latest", ebayImportDraftController.GetLatestJSONImportTask)
				ebayImportDrafts.GET("/json-import/tasks/:taskId", ebayImportDraftController.GetJSONImportTask)
				ebayImportDrafts.PUT("/json-import/tasks/:taskId/chunk", ebayImportDraftController.UploadJSONImportChunk)
				ebayImportDrafts.POST("/json-import/tasks/:taskId/complete", ebayImportDraftController.CompleteJSONImportTask)
				ebayImportDrafts.POST("/json-import/tasks/:taskId/pause", ebayImportDraftController.PauseJSONImportTask)
				ebayImportDrafts.POST("/json-import/tasks/:taskId/resume", ebayImportDraftController.ResumeJSONImportTask)
				ebayImportDrafts.DELETE("/json-import/tasks/:taskId", ebayImportDraftController.CancelJSONImportTask)
				ebayImportDrafts.GET("/bulk-confirm/tasks/latest", ebayImportDraftController.GetLatestBulkConfirmTask)
				ebayImportDrafts.GET("/bulk-confirm/tasks/:taskId", ebayImportDraftController.GetBulkConfirmTask)
				ebayImportDrafts.POST("/bulk-confirm/tasks/:taskId/pause", ebayImportDraftController.PauseBulkConfirmTask)
				ebayImportDrafts.POST("/bulk-confirm/tasks/:taskId/resume", ebayImportDraftController.ResumeBulkConfirmTask)
				ebayImportDrafts.POST("/bulk-recheck", ebayImportDraftController.BulkRecheck)
				ebayImportDrafts.POST("/bulk-delete", ebayImportDraftController.BulkDelete)
				ebayImportDrafts.DELETE("/bulk", ebayImportDraftController.BulkDelete)
				ebayImportDrafts.GET("/:id", ebayImportDraftController.Get)
				ebayImportDrafts.PUT("/:id", ebayImportDraftController.Update)
				ebayImportDrafts.POST("/:id/recheck", ebayImportDraftController.Recheck)
				ebayImportDrafts.POST("/:id/confirm", ebayImportDraftController.Confirm)
				ebayImportDrafts.DELETE("/:id", ebayImportDraftController.Delete)
			}

			// Shipping template management (admin and editor access)
			shippingRates := admin.Group("/shipping-rates")
			shippingRates.Use(middleware.EditorOrAdmin())
			{
				shippingRates.GET("", middleware.CachePublicGET(30*time.Second, "cache:admin:shipping:"), shippingRateController.AdminList)
				shippingRates.GET("/world-countries", middleware.CachePublicGET(300*time.Second, "cache:admin:shipping:"), shippingRateController.WorldCountries)
				shippingRates.PUT("/country/:code", shippingRateController.UpsertCountryRate)
				shippingRates.GET("/country/:code/table", shippingRateController.GetCountryPriceTable)
				shippingRates.PUT("/country/:code/table", shippingRateController.SaveCountryPriceTable)
				shippingRates.GET("/import/template", shippingRateController.DownloadTemplate)
				shippingRates.POST("/import/xlsx", shippingRateController.ImportXLSX)
				shippingRates.POST("/bulk-delete", middleware.AdminOnly(), shippingRateController.BulkDelete)
				// Allowed countries whitelist
				shippingRates.GET("/allowed-countries", shippingRateController.ListAllowedCountries)
				shippingRates.POST("/allowed-countries", shippingRateController.AddAllowedCountry)
				shippingRates.DELETE("/allowed-countries/:code", shippingRateController.RemoveAllowedCountry)
				shippingRates.POST("/allowed-countries/bulk", shippingRateController.BulkSetAllowedCountries)
				// Free shipping settings
				shippingRates.GET("/free-shipping", shippingRateController.GetFreeShippingCountries)
				shippingRates.POST("/free-shipping", shippingRateController.SetFreeShippingCountries)
			}

			// Order management (admin only)
			orders := admin.Group("/orders")
			orders.Use(middleware.AdminOnly())
			{
				orders.GET("", orderController.GetOrders)
				orders.GET("/:id", orderController.GetOrder)
				orders.PUT("/:id", orderController.UpdateOrder)
				orders.PUT("/:id/status", orderController.UpdateOrderStatus)
				orders.DELETE("/:id", orderController.DeleteOrder)
			}

			// User management (admin only)
			users := admin.Group("/users")
			users.Use(middleware.AdminOnly())
			{
				users.GET("", userController.GetUsers)
				users.GET("/:id", userController.GetUser)
				users.POST("", userController.CreateUser)
				users.PUT("/:id", userController.UpdateUser)
				users.DELETE("/:id", userController.DeleteUser)
			}

			// Banner management (admin and editor access)
			banners := admin.Group("/banners")
			banners.Use(middleware.EditorOrAdmin())
			{
				banners.GET("", middleware.CachePublicGET(30*time.Second, "cache:admin:banners:"), bannerController.GetBanners)
				banners.GET("/:id", bannerController.GetBanner)
				banners.POST("", bannerController.CreateBanner)
				banners.PUT("/:id", bannerController.UpdateBanner)
				banners.PUT("/:id/order", bannerController.UpdateBannerOrder)
				banners.DELETE("/:id", middleware.AdminOnly(), bannerController.DeleteBanner)
			}

			// Purchase Link management (admin and editor access)
			purchaseLinks := admin.Group("/purchase-links")
			purchaseLinks.Use(middleware.EditorOrAdmin())
			{
				purchaseLinks.GET("", purchaseLinkController.GetPurchaseLinks)
				purchaseLinks.GET("/:id", purchaseLinkController.GetPurchaseLink)
				purchaseLinks.POST("", purchaseLinkController.CreatePurchaseLink)
				purchaseLinks.PUT("/:id", purchaseLinkController.UpdatePurchaseLink)
				purchaseLinks.DELETE("/:id", middleware.AdminOnly(), purchaseLinkController.DeletePurchaseLink)
			}

			// Media library (admin and editor access)
			media := admin.Group("/media")
			media.Use(middleware.EditorOrAdmin())
			{
				media.GET("", mediaController.List)
				media.POST("/upload", mediaController.Upload)
				media.POST("/rotate", mediaController.Rotate)
				media.PUT("/batch", mediaController.BatchUpdate)
				media.DELETE("/batch", mediaController.BatchDelete)
				media.PUT("/:id", mediaController.Update)
				media.GET("/watermark/settings", watermarkController.GetSettings)
				media.PUT("/watermark/settings", watermarkController.UpdateSettings)
				media.POST("/watermark", watermarkController.GenerateFromMedia)
				media.GET("/:id/products", mediaController.ProductsUsingMedia)
				media.POST("/sku-archive/jobs", middleware.AdminOnly(), mediaController.StartSKUImageArchive)
				media.GET("/sku-archive/jobs/latest", middleware.AdminOnly(), mediaController.GetLatestSKUImageArchiveJob)
				media.GET("/sku-archive/jobs/:id", middleware.AdminOnly(), mediaController.GetSKUImageArchiveJob)
				media.PUT("/sku-archive/jobs/:id/chunk", middleware.AdminOnly(), mediaController.UploadSKUImageArchiveChunk)
				media.POST("/sku-archive/jobs/:id/complete", middleware.AdminOnly(), mediaController.CompleteSKUImageArchive)
				media.POST("/sku-archive/jobs/:id/pause", middleware.AdminOnly(), mediaController.PauseSKUImageArchiveJob)
				media.POST("/sku-archive/jobs/:id/resume", middleware.AdminOnly(), mediaController.ResumeSKUImageArchiveJob)
				media.DELETE("/sku-archive/jobs/:id", middleware.AdminOnly(), mediaController.CancelSKUImageArchiveJob)
			}

			// Backup & restore (admin only)
			backup := admin.Group("/backup")
			backup.Use(middleware.AdminOnly())
			{
				backup.GET("/info", backupController.GetBackupInfo)
				backup.POST("/download-ticket", backupController.CreateDownloadTicket)
				backup.GET("/db", backupController.DownloadDBBackup)
				backup.POST("/db/restore", backupController.RestoreDBBackup)
				backup.GET("/media", backupController.DownloadMediaBackup)
				backup.POST("/media/restore", backupController.RestoreMediaBackup)
				backup.GET("/products/export", backupController.DownloadProductCatalog)
				backup.POST("/products/import/jobs", backupController.CreateProductCatalogImportJob)
				backup.GET("/products/import/jobs/latest", backupController.GetLatestProductCatalogImportJob)
				backup.PUT("/products/import/jobs/:id/chunk", backupController.UploadProductCatalogChunk)
				backup.POST("/products/import/jobs/:id/complete", backupController.CompleteProductCatalogImportUpload)
				backup.GET("/products/import/jobs/:id", backupController.GetProductCatalogImportJob)
				backup.GET("/products/import/jobs/:id/preview", backupController.GetProductCatalogImportPreview)
				backup.POST("/products/import/jobs/:id/apply", backupController.ApplyProductCatalogImport)
				backup.POST("/products/import/jobs/:id/pause", backupController.PauseProductCatalogImport)
				backup.POST("/products/import/jobs/:id/resume", backupController.ResumeProductCatalogImport)
				backup.DELETE("/products/import/jobs/:id", backupController.CancelProductCatalogImport)
			}

			// Pure-code Anti-Bot Shield & Verified Bot Console (admin only)
			shield := admin.Group("/shield")
			shield.Use(middleware.AdminOnly())
			{
				shield.GET("/overview", botShieldController.AdminOverview)
				shield.GET("/telemetry", botShieldController.AdminGetTelemetry)
				shield.PUT("/settings", botShieldController.AdminUpdateSettings)
				shield.POST("/sync-bots", botShieldController.AdminSyncBots)
				shield.DELETE("/bans/:ip", botShieldController.AdminUnbanIP)
				shield.POST("/reset-stats", botShieldController.AdminResetStats)
				shield.DELETE("/clusters", botShieldController.AdminClearBotCluster)
			}
			// Allow editors/admins viewing Visitor Analytics to ban/unban abusive IPs & subnets directly
			admin.POST("/shield/bans", middleware.EditorOrAdmin(), botShieldController.AdminBanTarget)
			admin.DELETE("/shield/bans", middleware.EditorOrAdmin(), botShieldController.AdminUnbanIP)

			// Cache & CDN (admin only)
			cache := admin.Group("/cache")
			cache.Use(middleware.AdminOnly())
			{
				cache.GET("/settings", cacheController.GetSettings)
				cache.PUT("/settings", cacheController.UpdateSettings)
				cache.POST("/purge", cacheController.PurgeNow)
				cache.POST("/test", cacheController.Test)
			}

			// Hotlink protection (admin only)
			hotlink := admin.Group("/hotlink")
			hotlink.Use(middleware.AdminOnly())
			{
				hotlink.GET("/settings", hotlinkController.GetSettings)
				hotlink.PUT("/settings", hotlinkController.UpdateSettings)
			}

			// PayPal (admin only)
			paypal := admin.Group("/paypal")
			paypal.Use(middleware.AdminOnly())
			{
				paypal.GET("/settings", payPalController.GetSettings)
				paypal.PUT("/settings", payPalController.UpdateSettings)
			}

			// Social links and Organization identity signals (admin only)
			socialLinks := admin.Group("/social-links")
			socialLinks.Use(middleware.AdminOnly())
			{
				socialLinks.GET("/settings", socialLinksController.GetSettings)
				socialLinks.PUT("/settings", socialLinksController.UpdateSettings)
			}

			// IndexNow / Bing (admin only)
			indexnow := admin.Group("/indexnow")
			indexnow.Use(middleware.AdminOnly())
			{
				indexnow.GET("/settings", indexNowController.GetSettings)
				indexnow.GET("/product-status", indexNowController.GetProductStatus)
				indexnow.GET("/verify-key", indexNowController.VerifyKey)
				indexnow.PUT("/settings", indexNowController.UpdateSettings)
				indexnow.POST("/submit", indexNowController.Submit)
				indexnow.POST("/submit-products", indexNowController.SubmitProducts)
				indexnow.POST("/product-job", indexNowController.StartProductJob)
				indexnow.GET("/product-job", indexNowController.GetProductJob)
				indexnow.POST("/product-job/stop", indexNowController.StopProductJob)
				indexnow.POST("/submit-sample", indexNowController.SubmitSampleProduct)
				indexnow.POST("/products/:id/submit", indexNowController.SubmitProductByID)
			}

			// Cloudflare Turnstile human verification (admin only)
			turnstile := admin.Group("/turnstile")
			turnstile.Use(middleware.AdminOnly())
			{
				turnstile.GET("/settings", turnstileController.GetSettings)
				turnstile.PUT("/settings", turnstileController.UpdateSettings)
				turnstile.POST("/test", turnstileController.TestSettings)
			}

			// Google sign-in credentials (admin only)
			googleLogin := admin.Group("/google-login")
			googleLogin.Use(middleware.AdminOnly())
			{
				googleLogin.GET("/settings", googleLoginSettingsController.GetSettings)
				googleLogin.PUT("/settings", googleLoginSettingsController.UpdateSettings)
				googleLogin.POST("/test", googleLoginSettingsController.TestSettings)
			}

			// Product review moderation (editor/admin; deletion admin only)
			reviews := admin.Group("/reviews")
			reviews.Use(middleware.EditorOrAdmin())
			{
				reviews.GET("", reviewController.AdminListReviews)
				reviews.POST("", reviewController.AdminCreateReview)
				reviews.POST("/bulk-status", reviewController.AdminBulkStatus)
				reviews.PUT("/:id", reviewController.AdminUpdateReview)
				reviews.DELETE("/:id", middleware.AdminOnly(), reviewController.AdminDeleteReview)
			}

			// Visitor Analytics (editor/admin for reads, admin-only for cleanup)
			analytics := admin.Group("/analytics")
			analytics.Use(middleware.EditorOrAdmin())
			{
				analytics.GET("/overview", middleware.CachePublicGET(30*time.Second, "cache:admin:analytics:v1:"), analyticsController.GetOverview)
				analytics.GET("/visitors", analyticsController.GetVisitors)
				analytics.GET("/countries", middleware.CachePublicGET(30*time.Second, "cache:admin:analytics:v1:"), analyticsController.GetCountries)
				analytics.GET("/pages", middleware.CachePublicGET(30*time.Second, "cache:admin:analytics:v1:"), analyticsController.GetPages)
				analytics.GET("/trends", middleware.CachePublicGET(30*time.Second, "cache:admin:analytics:v1:"), analyticsController.GetTrends)
				analytics.GET("/country-visitors", middleware.CachePublicGET(20*time.Second, "cache:admin:analytics:v1:"), analyticsController.GetCountryVisitors)
				analytics.GET("/product-skus", middleware.CachePublicGET(30*time.Second, "cache:admin:analytics:v1:"), analyticsController.GetProductSKUs)
				analytics.GET("/country-skus", middleware.CachePublicGET(30*time.Second, "cache:admin:analytics:v1:"), analyticsController.GetCountrySKUs)
				analytics.GET("/settings", analyticsController.GetSettings)
				analytics.PUT("/settings", analyticsController.UpdateSettings)
				analytics.DELETE("/cleanup", middleware.AdminOnly(), analyticsController.ManualCleanup)
				// v2: browser-collected visits (short Redis TTL eliminates redundant heavy aggregations)
				analytics.GET("/v2/summary", middleware.CachePublicGET(15*time.Second, "cache:admin:analytics:v2:"), analyticsController.V2Summary)
				analytics.GET("/v2/timeseries", middleware.CachePublicGET(15*time.Second, "cache:admin:analytics:v2:"), analyticsController.V2Timeseries)
				analytics.GET("/v2/breakdown", middleware.CachePublicGET(15*time.Second, "cache:admin:analytics:v2:"), analyticsController.V2Breakdown)
				analytics.GET("/v2/realtime", middleware.CachePublicGET(5*time.Second, "cache:admin:analytics:v2:rt:"), analyticsController.V2Realtime)
				analytics.GET("/v2/sessions", middleware.CachePublicGET(8*time.Second, "cache:admin:analytics:v2:sess:"), analyticsController.V2Sessions)
				analytics.GET("/v2/sessions/:id", analyticsController.V2SessionDetail)
				analytics.GET("/v2/heatmap", middleware.CachePublicGET(30*time.Second, "cache:admin:analytics:v2:"), analyticsController.V2Heatmap)
				analytics.GET("/v2/events", middleware.CachePublicGET(15*time.Second, "cache:admin:analytics:v2:"), analyticsController.V2Events)
				analytics.GET("/v2/keywords", middleware.CachePublicGET(20*time.Second, "cache:admin:analytics:v2:"), analyticsController.V2Keywords)
				analytics.GET("/v2/export", analyticsController.V2ExportCSV)
			}

			// News / Article management (editor/admin)
			news := admin.Group("/news")
			news.Use(middleware.EditorOrAdmin())
			{
				news.GET("", middleware.CachePublicGET(15*time.Second, "cache:admin:news:"), newsController.GetArticles)
				news.GET("/:id", newsController.GetArticle)
				news.POST("", newsController.CreateArticle)
				news.PUT("/:id", newsController.UpdateArticle)
				news.DELETE("/:id", middleware.AdminOnly(), newsController.DeleteArticle)
			}

			// Email settings + marketing (admin only)
			email := admin.Group("/email")
			email.Use(middleware.AdminOnly())
			{
				email.GET("/settings", emailController.GetSettings)
				email.PUT("/settings", emailController.UpdateSettings)
				email.POST("/test", emailController.SendTest)
				email.POST("/send", emailController.Send)
				email.POST("/broadcast", emailController.Broadcast)

				// Industry-standard email marketing campaigns, segmentation & suppression list
				marketing := email.Group("/marketing")
				{
					marketing.POST("/audience-preview", emailController.MarketingAudiencePreview)
					marketing.GET("/contacts", emailController.MarketingContacts)
					marketing.GET("/campaigns", emailController.ListMarketingCampaigns)
					marketing.POST("/campaigns", emailController.CreateMarketingCampaign)
					marketing.GET("/campaigns/:id", emailController.GetMarketingCampaign)
					marketing.POST("/campaigns/:id/retry-failed", emailController.RetryMarketingCampaignFailed)
					marketing.GET("/unsubscribes", emailController.ListEmailUnsubscribes)
					marketing.POST("/unsubscribes", emailController.AddEmailUnsubscribe)
					marketing.DELETE("/unsubscribes/:id", emailController.RemoveEmailUnsubscribe)
				}

				// Resend webhook management (proxy to Resend API)
				resend := email.Group("/resend")
				{
					resend.GET("/webhooks", resendWebhookController.List)
					resend.POST("/webhooks", resendWebhookController.Create)
					resend.GET("/webhooks/:id", resendWebhookController.Get)
					resend.PUT("/webhooks/:id", resendWebhookController.Update)
					resend.DELETE("/webhooks/:id", resendWebhookController.Remove)
				}
			}

			// Homepage Content management (admin and editor access)
			homepageContent := admin.Group("/homepage-content")
			homepageContent.Use(middleware.EditorOrAdmin())
			{
				homepageContent.GET("", homepageContentController.GetHomepageContentsAdmin)
				homepageContent.GET("/sections", homepageContentController.GetPredefinedSections)
				homepageContent.GET("/drafts", homepageDraftController.ListDrafts)
				homepageContent.DELETE("/drafts", homepageDraftController.ClearDrafts)
				homepageContent.PUT("/drafts/:section_key", homepageDraftController.SaveDraft)
				homepageContent.DELETE("/drafts/:section_key", homepageDraftController.DeleteDraft)
				homepageContent.GET("/section/:section_key", homepageContentController.GetHomepageContentBySectionAdmin)
				homepageContent.PUT("/section/:section_key", homepageContentController.UpsertHomepageContentBySection)
				homepageContent.GET("/:id", homepageContentController.GetHomepageContent)
				homepageContent.POST("", homepageContentController.CreateHomepageContent)
				homepageContent.PUT("/:id", homepageContentController.UpdateHomepageContent)
				homepageContent.DELETE("/:id", middleware.AdminOnly(), homepageContentController.DeleteHomepageContent)
			}

			// Company Profile management (admin and editor access)
			companyProfile := admin.Group("/company-profile")
			companyProfile.Use(middleware.EditorOrAdmin())
			{
				companyProfile.GET("", companyProfileController.GetCompanyProfileAdmin)
				companyProfile.POST("", companyProfileController.UpsertCompanyProfile)
				companyProfile.PUT("/:id", companyProfileController.UpdateCompanyProfile)
				companyProfile.DELETE("/:id", middleware.AdminOnly(), companyProfileController.DeleteCompanyProfile)
			}

			// Contact Messages management (admin and editor access)
			contacts := admin.Group("/contacts")
			contacts.Use(middleware.EditorOrAdmin())
			{
				contacts.GET("", contactHandler.GetContacts)
				contacts.GET("/stats", middleware.CachePublicGET(20*time.Second, "cache:admin:contacts:"), contactHandler.GetContactStats)
				contacts.GET("/:id", contactHandler.GetContact)
				contacts.POST("/:id/notify", contactHandler.RetryContactNotification)
				contacts.PUT("/:id", contactHandler.UpdateContactStatus)
				contacts.DELETE("/:id", middleware.AdminOnly(), contactHandler.DeleteContact)
			}

			// Coupon management (admin and editor access)
			coupons := admin.Group("/coupons")
			coupons.Use(middleware.EditorOrAdmin())
			{
				coupons.GET("", couponController.GetCoupons)
				coupons.GET("/:id", couponController.GetCoupon)
				coupons.GET("/:id/usage", couponController.GetCouponUsage)
				coupons.POST("", couponController.CreateCoupon)
				coupons.PUT("/:id", couponController.UpdateCoupon)
				coupons.DELETE("/:id", middleware.AdminOnly(), couponController.DeleteCoupon)
			}

			// Customer management (admin and editor access)
			customers := admin.Group("/customers")
			customers.Use(middleware.EditorOrAdmin())
			{
				customers.GET("", customerController.GetAllCustomers)
				customers.GET("/:id", customerController.GetCustomerByID)
				customers.PUT("/:id/status", customerController.UpdateCustomerStatus)
				customers.DELETE("/:id", middleware.AdminOnly(), customerController.DeleteCustomer)
			}
		}

		// Public order endpoints (with optional customer authentication)
		publicOrders := v1.Group("/orders")
		publicOrders.Use(middleware.OptionalCustomerAuth()) // Try to authenticate if token present
		{
			publicOrders.POST("", middleware.IPRateLimit("order_create", 20, 10*time.Minute), orderController.CreateOrder)
			publicOrders.POST("/:id/payment", middleware.IPRateLimit("order_payment", 20, 10*time.Minute), orderController.ProcessPayment)
			publicOrders.POST("/track/:orderNumber/access", middleware.LoginRateLimitMiddleware(), orderController.VerifyOrderAccess)
			publicOrders.POST("/track/:orderNumber/code", middleware.LoginRateLimitMiddleware(), orderController.SendOrderAccessCode)
			publicOrders.GET("/track/:orderNumber", orderController.GetOrderByNumber) // Order tracking endpoint
		}

		// Customer authentication routes (public)
		customer := v1.Group("/customer")
		{
			customer.POST("/register", middleware.IPRateLimit("cust_register", 6, 15*time.Minute), customerController.Register)
			customer.POST("/login", middleware.IPRateLimit("cust_login", 15, 5*time.Minute), customerController.Login)
			customer.POST("/password-reset/request", middleware.IPRateLimit("cust_reset_req", 5, 15*time.Minute), customerController.RequestPasswordReset)
			customer.POST("/password-reset/confirm", middleware.IPRateLimit("cust_reset_confirm", 10, 15*time.Minute), customerController.ConfirmPasswordReset)

			// Google sign-in / sign-up (OAuth authorization-code flow)
			customer.GET("/google/config", customerController.GoogleConfig)
			customer.GET("/google/start", customerController.GoogleStart)
			customer.GET("/google/callback", customerController.GoogleCallback)

			// Protected customer routes
			customerProtected := customer.Group("")
			customerProtected.Use(middleware.CustomerAuthMiddleware())
			{
				// Profile management
				customerProtected.GET("/profile", customerController.GetProfile)
				customerProtected.PUT("/profile", customerController.UpdateProfile)
				customerProtected.POST("/change-password", customerController.ChangePassword)

				// Customer orders
				customerProtected.GET("/orders", orderController.GetMyOrders)
				customerProtected.GET("/orders/:id", orderController.GetMyOrderDetails)

				// Product reviews (verified buyers only, moderated before publishing)
				customerProtected.GET("/reviews", reviewController.GetMyReviews)
				customerProtected.GET("/reviews/eligibility", reviewController.GetEligibility)
				customerProtected.POST("/reviews", reviewController.CreateReview)

				// Ticket/Support system
				customerProtected.POST("/tickets", ticketController.CreateTicket)
				customerProtected.GET("/tickets", ticketController.GetMyTickets)
				customerProtected.GET("/tickets/:id", ticketController.GetTicketDetails)
				customerProtected.POST("/tickets/:id/reply", ticketController.ReplyToTicket)
			}
		}

		// Admin ticket management
		adminTickets := admin.Group("/tickets")
		adminTickets.Use(middleware.EditorOrAdmin())
		{
			adminTickets.GET("", ticketController.GetAllTickets)
			adminTickets.GET("/:id", ticketController.GetAdminTicketDetails)
			adminTickets.PUT("/:id", ticketController.UpdateTicketStatus)
			adminTickets.POST("/:id/reply", ticketController.AdminReplyToTicket)
		}
	}

	// Serve static files (uploaded images)
	r.GET("/media-thumb/*path", mediaController.Thumbnail)
	uploads := r.Group("/uploads")
	uploads.Use(middleware.HotlinkProtectionMiddleware())
	uploads.Use(middleware.UploadSecurityHeadersMiddleware())
	uploads.StaticFS("/", middleware.SafeUploadFS{Root: http.Dir("./uploads")})
}
