package controllers

import (
	"context"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"

	"fanuc-backend/config"
	"fanuc-backend/middleware"
	"fanuc-backend/models"
	"fanuc-backend/services"

	"github.com/gin-gonic/gin"
)

type BotShieldController struct{}

func isDirectPrivateCaller(c *gin.Context) bool {
	for _, h := range []string{"CF-Connecting-IP", "X-Forwarded-For", "X-Real-IP", "Forwarded"} {
		if strings.TrimSpace(c.GetHeader(h)) != "" {
			return false
		}
	}
	host, _, err := net.SplitHostPort(c.Request.RemoteAddr)
	if err != nil {
		host = c.ClientIP()
	}
	ip := net.ParseIP(strings.TrimSpace(host))
	return ip != nil && (ip.IsLoopback() || ip.IsPrivate())
}

// Internal (Docker network only): POST /api/v1/public/shield/inspect
func (bc *BotShieldController) Inspect(c *gin.Context) {
	if !isDirectPrivateCaller(c) {
		c.JSON(http.StatusForbidden, models.APIResponse{Success: false, Message: "Forbidden"})
		return
	}
	var req services.ShieldInspectInput
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, models.APIResponse{Success: false, Message: "Invalid payload"})
		return
	}
	res := services.InspectShieldRequest(c.Request.Context(), config.GetDB(), req)
	c.JSON(http.StatusOK, models.APIResponse{Success: true, Message: "OK", Data: res})
}

// Internal (Docker network only): GET /api/v1/public/shield/hotlist
func (bc *BotShieldController) Hotlist(c *gin.Context) {
	if !isDirectPrivateCaller(c) {
		c.JSON(http.StatusForbidden, models.APIResponse{Success: false, Message: "Forbidden"})
		return
	}
	data := services.GetShieldHotlist(c.Request.Context(), config.GetDB())
	c.JSON(http.StatusOK, models.APIResponse{Success: true, Message: "OK", Data: data})
}

// static 1x1 transparent PNG (67 bytes) for same-origin image-load integrity probe (vibocnc pattern)
var shieldBadgePNG = []byte{
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
	0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
	0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
	0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
	0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
	0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
	0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
	0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
	0x42, 0x60, 0x82,
}

// Public: GET /api/v1/public/shield/badge?n=<nonce>
func (bc *BotShieldController) ServeBadge(c *gin.Context) {
	nonce := strings.TrimSpace(c.Query("n"))
	secSite := strings.ToLower(strings.TrimSpace(c.GetHeader("Sec-Fetch-Site")))
	secDest := strings.ToLower(strings.TrimSpace(c.GetHeader("Sec-Fetch-Dest")))
	ref := strings.ToLower(strings.TrimSpace(c.GetHeader("Referer")))
	host := strings.ToLower(strings.TrimSpace(c.Request.Host))
	sameHost := host != "" && (strings.HasPrefix(ref, "https://"+host+"/") || strings.HasPrefix(ref, "http://"+host+"/"))
	if nonce != "" && (secSite == "same-origin" || (secSite == "" && sameHost)) && (secDest == "" || secDest == "image") {
		services.RecordPowBadgeHit(c.Request.Context(), nonce)
	}
	c.Header("Cache-Control", "no-store, no-cache, must-revalidate")
	c.Header("X-Robots-Tag", "noindex, nofollow")
	c.Data(http.StatusOK, "image/png", shieldBadgePNG)
}

// Public: POST /api/v1/public/shield/pow/verify
func (bc *BotShieldController) VerifyPoW(c *gin.Context) {
	var req struct {
		Nonce          string  `json:"nonce" binding:"required"`
		Counter        uint64  `json:"counter"`
		Difficulty     int     `json:"difficulty" binding:"required"`
		ExpiresAt      int64   `json:"expires_at" binding:"required"`
		Sig            string  `json:"sig" binding:"required"`
		Webdriver      bool    `json:"wd"`
		Headless       bool    `json:"hl"`
		OuterZero      bool    `json:"oz"`
		SoftWebGL      bool    `json:"sw"`
		WebGL          string  `json:"gl"`
		WebGLVendor    string  `json:"glv"`
		Platform       string  `json:"pf"`
		ScreenW        int     `json:"sw_px"`
		ScreenH        int     `json:"sh_px"`
		AvailW         int     `json:"aw"`
		AvailH         int     `json:"ah"`
		InnerW         int     `json:"iw"`
		InnerH         int     `json:"ih"`
		OuterW         int     `json:"ow"`
		OuterH         int     `json:"oh"`
		DPR            float64 `json:"dpr"`
		Cores          int     `json:"hc"`
		TouchPoints    int     `json:"tp"`
		PluginCount    int     `json:"pl"`
		HasWindowChrome bool   `json:"ch"`
		Language       string  `json:"lang"`
		LanguagesCount int     `json:"langs"`
		Timezone       string  `json:"tz"`
		NotifTrap      int     `json:"np"`
		FinePointer    int     `json:"fp"`
		ImgOk          int     `json:"img"`
		SolveMs        int     `json:"ms"`
		HasExternalRef bool    `json:"er"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, models.APIResponse{Success: false, Message: "Invalid verification payload"})
		return
	}
	ip := middleware.GetClientIP(c)
	ua := c.GetHeader("User-Agent")

	// Resolve country & OS
	country := strings.ToUpper(strings.TrimSpace(c.GetHeader("CF-IPCountry")))
	if len(country) != 2 || country == "XX" || country == "T1" {
		if geo, _ := services.LookupGeoIPCached(ip); geo != nil && len(geo.CountryCode) == 2 {
			country = strings.ToUpper(geo.CountryCode)
		} else {
			country = "XX"
		}
	}
	parsedUA := services.ParseUserAgent(ua, req.ScreenW, req.TouchPoints > 1)

	// 1. Silent 7-layer browser integrity, server-verified PNG badge, physics & cross-IP swarm check
	rejectReason, telemetryEntry := services.EvaluatePoWSilentIntegrity(c.Request.Context(), services.SilentPoWIntegrityInput{
		IP:             ip,
		Country:        country,
		UA:             ua,
		OSName:         parsedUA.OS,
		Host:           c.Request.Host,
		Origin:         c.GetHeader("Origin"),
		Referer:        c.GetHeader("Referer"),
		SecFetchSite:   c.GetHeader("Sec-Fetch-Site"),
		SecChUA:        c.GetHeader("Sec-CH-UA"),
		SecChPlatform:  c.GetHeader("Sec-CH-UA-Platform"),
		AcceptLanguage: c.GetHeader("Accept-Language"),
		Nonce:          req.Nonce,
		ScreenW:        req.ScreenW,
		ScreenH:        req.ScreenH,
		AvailW:         req.AvailW,
		AvailH:         req.AvailH,
		InnerW:         req.InnerW,
		InnerH:         req.InnerH,
		OuterW:         req.OuterW,
		OuterH:         req.OuterH,
		DPR:            req.DPR,
		Cores:          req.Cores,
		TouchPoints:    req.TouchPoints,
		Plugins:        req.PluginCount,
		HasChromeObj:   req.HasWindowChrome,
		Language:       req.Language,
		LanguagesCount: req.LanguagesCount,
		Timezone:       req.Timezone,
		Platform:       req.Platform,
		WebGL:          req.WebGL,
		WebGLVendor:    req.WebGLVendor,
		NotifTrap:      req.NotifTrap,
		FinePointer:    req.FinePointer,
		ImgOk:          req.ImgOk,
		SolveMs:        req.SolveMs,
		HasExternalRef: req.HasExternalRef,
		Webdriver:      req.Webdriver,
		Headless:       req.Headless,
		OuterZero:      req.OuterZero,
		SoftWebGL:      req.SoftWebGL,
	})
	if rejectReason != "" {
		services.RecordPowTelemetry(c.Request.Context(), telemetryEntry)
		services.MarkShieldBotIP(c.Request.Context(), ip, rejectReason, 24*time.Hour)
		services.RetroMarkAnalyticsBotByIPAsync(ip)
		services.RecordShieldEvent(services.ShieldEvent{
			Action: "pow_headless_403",
			IP:     ip,
			Path:   "/shield/pow/verify",
			UA:     ua,
			Reason: rejectReason,
		})
		c.JSON(http.StatusForbidden, models.APIResponse{Success: false, Message: "Automated browser rejected", Error: rejectReason})
		return
	}

	// 2. Cryptographic SHA-256 PoW proof + one-time nonce check
	if err := services.VerifyPoWSolution(ip, req.Nonce, req.Counter, req.Difficulty, req.ExpiresAt, req.Sig); err != nil {
		telemetryEntry.Passed = false
		telemetryEntry.Reason = err.Error()
		services.RecordPowTelemetry(c.Request.Context(), telemetryEntry)
		c.JSON(http.StatusForbidden, models.APIResponse{Success: false, Message: err.Error(), Error: "pow_failed"})
		return
	}
	if !services.ConsumePoWNonce(c.Request.Context(), req.Nonce) {
		telemetryEntry.Passed = false
		telemetryEntry.Reason = "nonce_reused"
		services.RecordPowTelemetry(c.Request.Context(), telemetryEntry)
		c.JSON(http.StatusForbidden, models.APIResponse{Success: false, Message: "Challenge already used", Error: "nonce_reused"})
		return
	}
	services.RecordPowTelemetry(c.Request.Context(), telemetryEntry)

	// 3. Issue 4-hour (or configured TTL) HttpOnly HMAC pass cookie
	s := services.GetBotShieldSetting(config.GetDB())
	ttlMin := s.PoWTTLMinutes
	if ttlMin < 60 {
		ttlMin = 240
	}
	token := services.IssueShieldPassTokenWithUA(ip, ua, ttlMin)
	maxAge := ttlMin * 60
	isHTTPS := strings.EqualFold(c.GetHeader("X-Forwarded-Proto"), "https") || c.Request.TLS != nil
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(services.ShieldPassCookieName, token, maxAge, "/", "", isHTTPS, true)

	services.ClearShieldBotIP(c.Request.Context(), ip)
	services.MarkPoWPassedIP(c.Request.Context(), ip, ttlMin)
	services.RecordShieldStat("pow_passed")
	services.RecordShieldEvent(services.ShieldEvent{
		Action: "pow_passed",
		IP:     ip,
		Path:   "/shield/pow/verify",
		UA:     ua,
		Reason: "browser_verified",
	})
	c.JSON(http.StatusOK, models.APIResponse{Success: true, Message: "Verified"})
}

// Internal / Public trap: GET|POST /api/v1/public/shield/honeypot
func (bc *BotShieldController) Honeypot(c *gin.Context) {
	db := config.GetDB()
	s := services.GetBotShieldSetting(db)

	ip := middleware.GetClientIP(c)
	ua := c.GetHeader("User-Agent")
	trapPath := c.Request.URL.Path

	if isDirectPrivateCaller(c) && c.Request.Method == http.MethodPost {
		var body struct {
			IP        string `json:"ip"`
			UserAgent string `json:"user_agent"`
			Path      string `json:"path"`
		}
		if err := c.ShouldBindJSON(&body); err == nil {
			if strings.TrimSpace(body.IP) != "" {
				ip = strings.TrimSpace(body.IP)
			}
			if strings.TrimSpace(body.UserAgent) != "" {
				ua = body.UserAgent
			}
			if strings.TrimSpace(body.Path) != "" {
				trapPath = body.Path
			}
		}
	}

	// Never ban a verified official search/AI bot even if it somehow probes the path
	if _, verdict := services.VerifyClaimedBot(c.Request.Context(), ua, ip); verdict == "verified" {
		c.JSON(http.StatusNotFound, models.APIResponse{Success: false, Message: "Not found"})
		return
	}

	if s.Enabled && s.HoneypotEnabled && ip != "" {
		_ = services.BanIP(c.Request.Context(), ip, "honeypot:"+trapPath, s.HoneypotBanHours)
		services.RecordShieldStat("honeypot_banned")
		services.RecordShieldEvent(services.ShieldEvent{
			Action: "honeypot_ban",
			IP:     ip,
			Path:   trapPath,
			UA:     ua,
			Reason: "robots_disallow_trap",
		})
	}
	c.JSON(http.StatusForbidden, models.APIResponse{Success: false, Message: "Access denied"})
}

// Admin: GET /api/v1/admin/shield/overview
func (bc *BotShieldController) AdminOverview(c *gin.Context) {
	data := services.GetBotShieldOverview(c.Request.Context(), config.GetDB())
	c.JSON(http.StatusOK, models.APIResponse{Success: true, Message: "OK", Data: data})
}

// Admin: GET /api/v1/admin/shield/telemetry?limit=80
func (bc *BotShieldController) AdminGetTelemetry(c *gin.Context) {
	limit := 80
	if raw := strings.TrimSpace(c.Query("limit")); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n > 0 && n <= 200 {
			limit = n
		}
	}
	entries := services.GetRecentPowTelemetry(c.Request.Context(), limit)
	c.JSON(http.StatusOK, models.APIResponse{Success: true, Message: "OK", Data: entries})
}

// Admin: PUT /api/v1/admin/shield/settings
func (bc *BotShieldController) AdminUpdateSettings(c *gin.Context) {
	var req struct {
		Enabled               *bool   `json:"enabled"`
		BlockFakeBots         *bool   `json:"block_fake_bots"`
		PoWMode               *string `json:"pow_mode"` // off | risk | catalog | global
		PoWEnabled            *bool   `json:"pow_enabled"`
		PoWDifficulty         *int    `json:"pow_difficulty"`
		PoWTTLMinutes         *int    `json:"pow_ttl_minutes"`
		StrictCatalogPoW      *bool   `json:"strict_catalog_pow"`
		ForceGlobalPoW        *bool   `json:"force_global_pow"`
		HoneypotEnabled       *bool   `json:"honeypot_enabled"`
		HoneypotBanHours      *int    `json:"honeypot_ban_hours"`
		PublicAPIMaxPageSize  *int    `json:"public_api_max_page_size"`
		DeepPageThreshold     *int    `json:"deep_page_threshold"`
		SubnetRateLimitPerMin *int    `json:"subnet_rate_limit_per_min"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, models.APIResponse{Success: false, Message: "Invalid request", Error: err.Error()})
		return
	}

	db := config.GetDB()
	s := services.GetBotShieldSetting(db)
	if req.Enabled != nil {
		s.Enabled = *req.Enabled
	}
	if req.BlockFakeBots != nil {
		s.BlockFakeBots = *req.BlockFakeBots
	}
	if req.PoWMode != nil {
		switch strings.ToLower(strings.TrimSpace(*req.PoWMode)) {
		case "off":
			s.PoWEnabled = false
			s.StrictCatalogPoW = false
			s.ForceGlobalPoW = false
		case "risk":
			s.PoWEnabled = true
			s.StrictCatalogPoW = false
			s.ForceGlobalPoW = false
		case "catalog":
			s.PoWEnabled = true
			s.StrictCatalogPoW = true
			s.ForceGlobalPoW = false
		case "global":
			s.PoWEnabled = true
			s.StrictCatalogPoW = false
			s.ForceGlobalPoW = true
		}
	} else {
		if req.PoWEnabled != nil {
			s.PoWEnabled = *req.PoWEnabled
		}
		if req.StrictCatalogPoW != nil {
			s.StrictCatalogPoW = *req.StrictCatalogPoW
		}
		if req.ForceGlobalPoW != nil {
			s.ForceGlobalPoW = *req.ForceGlobalPoW
		}
		// Enforce conflict-free hierarchy between PoW modes (never let stale pow_enabled=false disable an explicit force_global_pow=true):
		if req.ForceGlobalPoW != nil && *req.ForceGlobalPoW {
			s.PoWEnabled = true
			s.StrictCatalogPoW = false
		} else if !s.PoWEnabled {
			s.StrictCatalogPoW = false
			s.ForceGlobalPoW = false
		} else if s.ForceGlobalPoW {
			s.StrictCatalogPoW = false
		}
	}
	if req.PoWDifficulty != nil {
		d := *req.PoWDifficulty
		if d < 10 {
			d = 10
		}
		if d > 20 {
			d = 20
		}
		s.PoWDifficulty = d
	}
	if req.PoWTTLMinutes != nil && *req.PoWTTLMinutes >= 5 && *req.PoWTTLMinutes <= 1440 {
		s.PoWTTLMinutes = *req.PoWTTLMinutes
	}
	if req.HoneypotEnabled != nil {
		s.HoneypotEnabled = *req.HoneypotEnabled
	}
	if req.HoneypotBanHours != nil && *req.HoneypotBanHours >= 1 && *req.HoneypotBanHours <= 720 {
		s.HoneypotBanHours = *req.HoneypotBanHours
	}
	if req.PublicAPIMaxPageSize != nil && *req.PublicAPIMaxPageSize >= 12 && *req.PublicAPIMaxPageSize <= 500 {
		s.PublicAPIMaxPageSize = *req.PublicAPIMaxPageSize
	}
	if req.DeepPageThreshold != nil && *req.DeepPageThreshold >= 1 && *req.DeepPageThreshold <= 100 {
		s.DeepPageThreshold = *req.DeepPageThreshold
	}
	if req.SubnetRateLimitPerMin != nil && *req.SubnetRateLimitPerMin >= 20 && *req.SubnetRateLimitPerMin <= 2000 {
		s.SubnetRateLimitPerMin = *req.SubnetRateLimitPerMin
	}

	if err := db.Save(s).Error; err != nil {
		c.JSON(http.StatusInternalServerError, models.APIResponse{Success: false, Message: "Failed to save settings", Error: err.Error()})
		return
	}
	services.InvalidateBotShieldSettingCache()
	c.JSON(http.StatusOK, models.APIResponse{Success: true, Message: "Saved", Data: s})
}

// Admin: POST /api/v1/admin/shield/sync-bots
func (bc *BotShieldController) AdminSyncBots(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 35*time.Second)
	defer cancel()
	counts := services.SyncOfficialBotCIDRs(ctx)
	c.JSON(http.StatusOK, models.APIResponse{Success: true, Message: "Official bot CIDRs synced", Data: gin.H{"prefix_counts": counts, "verifier": services.GetBotVerifierStatus()}})
}

// Admin: POST /api/v1/admin/shield/bans
func (bc *BotShieldController) AdminBanTarget(c *gin.Context) {
	var req struct {
		Target string `json:"target" binding:"required"`
		Scope  string `json:"scope"`  // ip | subnet24 | subnet16
		Reason string `json:"reason"`
		Hours  int    `json:"hours"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, models.APIResponse{Success: false, Message: "Invalid ban request", Error: err.Error()})
		return
	}
	if req.Hours <= 0 {
		req.Hours = 168
	}
	norm, cleaned, err := services.BanTarget(c.Request.Context(), req.Target, req.Scope, req.Reason, req.Hours)
	if err != nil {
		c.JSON(http.StatusBadRequest, models.APIResponse{Success: false, Message: err.Error()})
		return
	}
	c.JSON(http.StatusOK, models.APIResponse{
		Success: true,
		Message: "Banned",
		Data: gin.H{
			"target":           norm,
			"hours":            req.Hours,
			"cleaned_sessions": cleaned,
		},
	})
}

// Admin: DELETE /api/v1/admin/shield/bans/:ip or DELETE /api/v1/admin/shield/bans?target=...
func (bc *BotShieldController) AdminUnbanIP(c *gin.Context) {
	target := strings.TrimSpace(c.Query("target"))
	if target == "" {
		target = strings.TrimSpace(c.Param("ip"))
	}
	if target == "" {
		c.JSON(http.StatusBadRequest, models.APIResponse{Success: false, Message: "Missing IP or CIDR target"})
		return
	}
	if err := services.UnbanIP(c.Request.Context(), target); err != nil {
		c.JSON(http.StatusInternalServerError, models.APIResponse{Success: false, Message: "Failed to unban target", Error: err.Error()})
		return
	}
	_ = services.ClearRedisByPrefixes(c.Request.Context(), "cache:admin:analytics:")
	c.JSON(http.StatusOK, models.APIResponse{Success: true, Message: "Unbanned", Data: gin.H{"target": target}})
}

// Admin: POST /api/v1/admin/shield/reset-stats
func (bc *BotShieldController) AdminResetStats(c *gin.Context) {
	services.ResetBotShieldStats(c.Request.Context())
	c.JSON(http.StatusOK, models.APIResponse{Success: true, Message: "Stats cleared"})
}

// Admin: DELETE /api/v1/admin/shield/clusters?key=...
func (bc *BotShieldController) AdminClearBotCluster(c *gin.Context) {
	key := strings.TrimSpace(c.Query("key"))
	if key == "" {
		c.JSON(http.StatusBadRequest, models.APIResponse{Success: false, Message: "Missing cluster key"})
		return
	}
	if err := services.ClearBotFingerprintCluster(c.Request.Context(), key); err != nil {
		c.JSON(http.StatusInternalServerError, models.APIResponse{Success: false, Message: "Failed to clear cluster", Error: err.Error()})
		return
	}
	c.JSON(http.StatusOK, models.APIResponse{Success: true, Message: "Cluster cleared", Data: gin.H{"key": key}})
}
