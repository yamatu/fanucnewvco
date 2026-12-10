package middleware

import (
	"context"
	"log"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"fanuc-backend/config"
	"fanuc-backend/models"
	"fanuc-backend/services"
	"fanuc-backend/utils"

	"github.com/gin-gonic/gin"
)

var crawlerDefenseCache struct {
	sync.RWMutex
	setting *models.CloudflareCacheSetting
	loaded  time.Time
}

var crawlerBuckets = struct {
	sync.Mutex
	items map[string]crawlerBucket
}{items: make(map[string]crawlerBucket)}

type crawlerBucket struct {
	count   int
	expires time.Time
}

// Only direct private-network calls without proxy headers qualify as internal.
// Public requests forwarded by Nginx/Cloudflare still use the crawler policy.
func isInternalCrawlerRequest(c *gin.Context) bool {
	for _, header := range []string{"CF-Connecting-IP", "X-Forwarded-For", "X-Real-IP", "Forwarded"} {
		if strings.TrimSpace(c.GetHeader(header)) != "" {
			return false
		}
	}
	host, _, err := net.SplitHostPort(c.Request.RemoteAddr)
	if err != nil {
		return false
	}
	ip := net.ParseIP(host)
	return ip != nil && (ip.IsLoopback() || ip.IsPrivate())
}

// isExemptFromCrawlerDefense skips admin, auth, customer, health, analytics
// beacon, static uploads, and authenticated sessions so operators and buyers
// are never falsely blocked as scrapers.
func isExemptFromCrawlerDefense(c *gin.Context) bool {
	p := c.Request.URL.Path
	if p == "/health" ||
		strings.HasPrefix(p, "/api/v1/admin/") ||
		strings.HasPrefix(p, "/api/v1/auth/") ||
		strings.HasPrefix(p, "/api/v1/customer/") ||
		p == "/api/v1/public/analytics/collect" ||
		strings.HasPrefix(p, "/api/v1/public/shield/") {
		return true
	}
	if (c.Request.Method == http.MethodGet || c.Request.Method == http.MethodHead) && strings.HasPrefix(p, "/uploads/") {
		return true
	}
	if auth := strings.TrimSpace(c.GetHeader("Authorization")); strings.HasPrefix(auth, "Bearer ") {
		if tok := strings.TrimSpace(strings.TrimPrefix(auth, "Bearer ")); tok != "" {
			if _, err := utils.ValidateToken(tok); err == nil {
				return true
			}
		}
	}
	for _, ck := range []string{"auth_token", "admin_token"} {
		if tok, err := c.Cookie(ck); err == nil && strings.TrimSpace(tok) != "" {
			if _, err := utils.ValidateToken(tok); err == nil {
				return true
			}
		}
	}
	return false
}

func currentCrawlerDefenseSetting() *models.CloudflareCacheSetting {
	db := config.GetDB()
	if db == nil {
		return nil
	}
	now := time.Now()
	crawlerDefenseCache.RLock()
	cached, loaded := crawlerDefenseCache.setting, crawlerDefenseCache.loaded
	crawlerDefenseCache.RUnlock()
	if cached != nil && now.Sub(loaded) < 15*time.Second {
		return cached
	}
	var fresh models.CloudflareCacheSetting
	if err := db.First(&fresh, 1).Error; err != nil {
		return nil
	}
	crawlerDefenseCache.Lock()
	crawlerDefenseCache.setting, crawlerDefenseCache.loaded = &fresh, now
	crawlerDefenseCache.Unlock()
	return &fresh
}

func crawlerAllowed(key string, limit int) bool {
	now := time.Now()
	crawlerBuckets.Lock()
	defer crawlerBuckets.Unlock()
	if len(crawlerBuckets.items) > 2000 {
		for k, v := range crawlerBuckets.items {
			if now.After(v.expires) {
				delete(crawlerBuckets.items, k)
			}
		}
	}
	bucket, ok := crawlerBuckets.items[key]
	if !ok || now.After(bucket.expires) {
		crawlerBuckets.items[key] = crawlerBucket{count: 1, expires: now.Add(time.Minute)}
		return true
	}
	if bucket.count >= limit {
		return false
	}
	bucket.count++
	crawlerBuckets.items[key] = bucket
	return true
}

func requestTemporaryChallenge(ip, botName string, setting *models.CloudflareCacheSetting) {
	db := config.GetDB()
	if db == nil || setting == nil || strings.TrimSpace(setting.ApiKeyEnc) == "" {
		return
	}
	var existing models.CloudflareChallengeRule
	if err := db.Where("ip_address = ?", ip).First(&existing).Error; err == nil && existing.ExpiresAt.After(time.Now()) {
		return
	}
	apiKey, err := utils.DecryptSecret(setting.ApiKeyEnc)
	if err != nil {
		log.Printf("crawler defense: decrypt Cloudflare key failed: %v", err)
		return
	}
	duration := setting.CrawlerChallengeDurationMin
	if duration < 5 {
		duration = 60
	}
	client := services.NewCloudflareClient()
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	notes := "crawler-defense " + botName + " " + time.Now().UTC().Format(time.RFC3339)
	ruleID, err := client.CreateIPChallengeRule(ctx, setting.Email, apiKey, setting.ZoneID, ip, setting.CrawlerChallengeMode, notes)
	if err != nil {
		log.Printf("crawler defense: create Cloudflare challenge failed for %s: %v", ip, err)
		return
	}
	rule := models.CloudflareChallengeRule{IPAddress: ip, RuleID: ruleID, Reason: botName, ExpiresAt: time.Now().UTC().Add(time.Duration(duration) * time.Minute)}
	if err := db.Where("ip_address = ?", ip).Assign(rule).FirstOrCreate(&rule).Error; err != nil {
		log.Printf("crawler defense: save rule failed for %s: %v", ip, err)
	}
}

// CrawlerDefenseMiddleware limits unknown or non-approved automation clients
// without blocking admin sessions, authenticated users, or normal browsers.
func CrawlerDefenseMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		if isInternalCrawlerRequest(c) || isExemptFromCrawlerDefense(c) {
			c.Next()
			return
		}
		ip := GetClientIP(c)
		ua := c.GetHeader("User-Agent")

		// Pure-code Bot Shield: core verified official search/AI bots pass unconditionally,
		// spoofed fake bot UAs get instant 403, and under ForceGlobalPoW non-core crawlers
		// cannot scrape catalog JSON APIs without a valid PoW pass cookie.
		shield := services.GetBotShieldSetting(config.GetDB())
		if shield != nil && shield.Enabled {
			if fam, verdict := services.VerifyClaimedBot(c.Request.Context(), ua, ip); verdict == "verified" {
				if !(shield.PoWEnabled && shield.ForceGlobalPoW && !services.IsCoreSEOCrawlerFamily(fam)) {
					services.RecordShieldStat("verified_bot")
					services.RecordVerifiedBotFamily(fam)
					c.Next()
					return
				}
			} else if verdict == "fake" && shield.BlockFakeBots {
				services.MarkShieldBotIP(c.Request.Context(), ip, "spoofed_"+fam, 24*time.Hour)
				services.RetroMarkAnalyticsBotByIPAsync(ip)
				services.RecordShieldStat("fake_bot_blocked")
				services.RecordShieldEvent(services.ShieldEvent{
					Action: "fake_bot_403",
					IP:     ip,
					Path:   c.Request.URL.Path,
					UA:     ua,
					Reason: "spoofed_" + fam,
				})
				c.JSON(http.StatusForbidden, models.APIResponse{Success: false, Message: "Forbidden", Error: "spoofed_bot"})
				c.Abort()
				return
			} else if verdict == "unverified_soft" {
				if !(shield.PoWEnabled && shield.ForceGlobalPoW) {
					if services.CheckSoftBotBurst(c.Request.Context(), ip, 45) {
						c.Header("Retry-After", "60")
						c.JSON(http.StatusTooManyRequests, models.APIResponse{Success: false, Message: "Rate limit exceeded", Error: "soft_bot_rate_limited"})
						c.Abort()
						return
					}
					services.RecordShieldStat("verified_bot")
					services.RecordVerifiedBotFamily(fam)
					c.Next()
					return
				}
			}

			if blocked, botTag := services.IsBlockedCommercialBot(ua); blocked {
				services.MarkShieldBotIP(c.Request.Context(), ip, "commercial_"+botTag, 24*time.Hour)
				services.RecordShieldStat("fake_bot_blocked")
				services.RecordShieldEvent(services.ShieldEvent{
					Action: "commercial_bot_403",
					IP:     ip,
					Path:   c.Request.URL.Path,
					UA:     ua,
					Reason: "blocked_" + botTag,
				})
				c.JSON(http.StatusForbidden, models.APIResponse{Success: false, Message: "Forbidden", Error: "commercial_bot"})
				c.Abort()
				return
			}
			if hardBlock, hbReason := services.IsHardBlockScraperUA(ua); hardBlock {
				services.MarkShieldBotIP(c.Request.Context(), ip, hbReason, 24*time.Hour)
				services.RecordShieldStat("fake_bot_blocked")
				services.RecordShieldEvent(services.ShieldEvent{
					Action: "scraper_ua_403",
					IP:     ip,
					Path:   c.Request.URL.Path,
					UA:     ua,
					Reason: hbReason,
				})
				c.JSON(http.StatusForbidden, models.APIResponse{Success: false, Message: "Forbidden", Error: hbReason})
				c.Abort()
				return
			}

			if shield.HoneypotEnabled && services.IsIPBanned(c.Request.Context(), ip) {
				services.RecordShieldStat("honeypot_blocked")
				c.JSON(http.StatusForbidden, models.APIResponse{Success: false, Message: "Access denied", Error: "ip_banned"})
				c.Abort()
				return
			}

			// Protect external catalog JSON APIs from direct PoW bypass scraping
			reqPath := c.Request.URL.Path
			isProtectedCatalogAPI := (strings.HasPrefix(reqPath, "/api/v1/public/products") && !strings.Contains(reqPath, "/default-image")) ||
				(strings.HasPrefix(reqPath, "/api/v1/public/categories") && c.Query("compact") != "1") ||
				strings.HasPrefix(reqPath, "/api/v1/public/news")
			if shield.PoWEnabled && isProtectedCatalogAPI {
				passCk, _ := c.Cookie(services.ShieldPassCookieName)
				if !services.VerifyShieldPassTokenWithUA(passCk, ip, ua) {
					if shield.ForceGlobalPoW {
						c.JSON(http.StatusForbidden, models.APIResponse{Success: false, Message: "Browser verification required", Error: "pow_required"})
						c.Abort()
						return
					}
					if code, reason := services.CheckPublicAPIProductRate(c.Request.Context(), ip); code != 0 {
						if code == http.StatusTooManyRequests {
							c.Header("Retry-After", "60")
						}
						c.JSON(code, models.APIResponse{Success: false, Message: "Browser verification required", Error: reason})
						c.Abort()
						return
					}
				}
			}
		}

		setting := currentCrawlerDefenseSetting()
		if setting == nil || !setting.CrawlerDefenseEnabled {
			c.Next()
			return
		}
		isBot, botName := services.DetectBot(ua)
		knownCrawler := setting.AllowKnownCrawlers && services.IsKnownCrawlerAllowed(ua, botName)
		if knownCrawler {
			c.Next()
			return
		}
		limit := setting.CrawlerRateLimitPerMinute
		if limit < 1 {
			limit = 30
		}
		// Non-bot real browser traffic gets a generous anti-flood cap so regular
		// shoppers never hit false "Crawler traffic rate limited" 429s.
		if !isBot {
			humanLimit := limit * 10
			if humanLimit < 300 {
				humanLimit = 300
			}
			if crawlerAllowed("human:"+ip, humanLimit) {
				c.Next()
				return
			}
			c.Header("Retry-After", "30")
			c.JSON(http.StatusTooManyRequests, models.APIResponse{Success: false, Message: "Too many requests, please try again shortly", Error: "rate_limited"})
			c.Abort()
			return
		}
		if crawlerAllowed("crawler:"+ip, limit) {
			c.Next()
			return
		}
		services.MarkShieldBotIP(c.Request.Context(), ip, "crawler_rate_limited", 2*time.Hour)
		services.RetroMarkAnalyticsBotByIPAsync(ip)
		if setting.CrawlerChallengeEnabled {
			go requestTemporaryChallenge(ip, botName, setting)
		}
		c.Header("Retry-After", "60")
		c.JSON(http.StatusTooManyRequests, models.APIResponse{Success: false, Message: "Crawler traffic rate limited", Error: "crawler_rate_limited"})
		c.Abort()
	}
}

// StartCrawlerDefenseCleanup removes expired Cloudflare rules.
func StartCrawlerDefenseCleanup() {
	go func() {
		ticker := time.NewTicker(5 * time.Minute)
		defer ticker.Stop()
		for range ticker.C {
			db := config.GetDB()
			if db == nil {
				continue
			}
			var rules []models.CloudflareChallengeRule
			if db.Where("expires_at <= ?", time.Now().UTC()).Limit(100).Find(&rules).Error != nil {
				continue
			}
			var setting models.CloudflareCacheSetting
			if db.First(&setting, 1).Error != nil || setting.ApiKeyEnc == "" {
				continue
			}
			apiKey, err := utils.DecryptSecret(setting.ApiKeyEnc)
			if err != nil {
				continue
			}
			client := services.NewCloudflareClient()
			for _, rule := range rules {
				ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
				err := client.DeleteIPChallengeRule(ctx, setting.Email, apiKey, setting.ZoneID, rule.RuleID)
				cancel()
				if err != nil {
					log.Printf("crawler defense: delete rule %s failed: %v", rule.RuleID, err)
					continue
				}
				_ = db.Delete(&rule).Error
			}
		}
	}()
}
