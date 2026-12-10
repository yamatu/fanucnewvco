package services

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/netip"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"fanuc-backend/config"
	"fanuc-backend/models"

	"gorm.io/gorm"
)

const (
	ShieldPassCookieName = "vco_shield_pass"
	shieldEventsKey      = "shield:events"
	shieldBanSetKey      = "shield:ban_set"
	shieldBanPrefix      = "shield:ban:"
	shieldStatsPrefix      = "shield:stats:"
	shieldBotsPrefix       = "shield:bots:"
	shieldBotIPPrefix      = "shield:bot_ip:"
	shieldHumanIPPrefix    = "shield:human_ip:"
	shieldBotFarmPrefix    = "shield:bot_farm:"
	shieldBotFarmSubPrefix = "shield:bot_farm_sub:"
	shieldIPVidsPrefix     = "shield:ip_vids:"
	shieldFarmVidsPrefix     = "shield:farm_vids:"
	shieldFarmHumansPrefix   = "shield:farm_humans:"
	shieldFarm16VidsPrefix   = "shield:farm16_vids:"
	shieldFarm16HumansPrefix = "shield:farm16_humans:"
	shieldFarm16SubsPrefix   = "shield:farm16_subs:"
	shieldPoWSubnetSetKey    = "shield:pow_subnet_set"
	shieldPoWPassedPrefix    = "shield:pow_passed_ip:"
	shieldPoWChallengedPref  = "shield:pow_challenged_ip:"
	shieldPoWStrikesPrefix   = "shield:pow_strikes:"
	shieldPoWSub24FailPrefix = "shield:pow_sub24_fail:"
	shieldBotFPPrefix        = "shield:bot_fp:"
	shieldBotFPSetKey        = "shield:bot_fp_set"
	shieldFPIPsPrefix        = "shield:fp_ips:"
	shieldFPSub16sPrefix     = "shield:fp_sub16s:"
	shieldFPHumansPrefix     = "shield:fp_humans:"
	shieldPowTelemetryKey    = "shield:pow_telemetry"
)

var shieldSettingCache = struct {
	sync.RWMutex
	val     *models.BotShieldSetting
	expires time.Time
}{}

func defaultBotShieldSetting() models.BotShieldSetting {
	return models.BotShieldSetting{
		ID:                    1,
		Enabled:               true,
		BlockFakeBots:         true,
		PoWEnabled:            true,
		PoWDifficulty:         12,
		PoWTTLMinutes:         240,
		StrictCatalogPoW:      false,
		ForceGlobalPoW:        true,
		HoneypotEnabled:       true,
		HoneypotBanHours:      24,
		PublicAPIMaxPageSize:  48,
		DeepPageThreshold:     8,
		SubnetRateLimitPerMin: 150,
	}
}

func InvalidateBotShieldSettingCache() {
	shieldSettingCache.Lock()
	shieldSettingCache.val = nil
	shieldSettingCache.expires = time.Time{}
	shieldSettingCache.Unlock()
}

func GetBotShieldSetting(db *gorm.DB) *models.BotShieldSetting {
	now := time.Now()
	shieldSettingCache.RLock()
	if shieldSettingCache.val != nil && now.Before(shieldSettingCache.expires) {
		v := *shieldSettingCache.val
		shieldSettingCache.RUnlock()
		return &v
	}
	shieldSettingCache.RUnlock()

	def := defaultBotShieldSetting()
	if db == nil {
		return &def
	}
	var s models.BotShieldSetting
	if err := db.First(&s, 1).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			s = def
			_ = db.Create(&s).Error
		} else {
			return &def
		}
	}
	if s.ForceGlobalPoW {
		s.PoWEnabled = true
		s.StrictCatalogPoW = false
	}
	if s.PoWDifficulty < 10 || s.PoWDifficulty > 22 {
		s.PoWDifficulty = 16
	}
	if s.PoWTTLMinutes < 5 {
		s.PoWTTLMinutes = 45
	}
	if s.PublicAPIMaxPageSize < 12 || s.PublicAPIMaxPageSize > 500 {
		s.PublicAPIMaxPageSize = 48
	}
	if s.HoneypotBanHours < 1 {
		s.HoneypotBanHours = 24
	}

	shieldSettingCache.Lock()
	copyVal := s
	shieldSettingCache.val = &copyVal
	shieldSettingCache.expires = now.Add(15 * time.Second)
	shieldSettingCache.Unlock()
	return &s
}

func shieldHMACKey() []byte {
	k := strings.TrimSpace(os.Getenv("JWT_SECRET"))
	if k == "" {
		k = strings.TrimSpace(os.Getenv("SETTINGS_ENCRYPTION_KEY"))
	}
	if k == "" {
		k = "vcocnc-bot-shield-fallback"
	}
	sum := sha256.Sum256([]byte("vcocnc:shield:v1:" + k))
	return sum[:]
}

func ipSubnetBucket(ipStr string) string {
	addr, err := netip.ParseAddr(strings.TrimSpace(ipStr))
	if err != nil {
		return strings.TrimSpace(ipStr)
	}
	if addr.Is4() {
		p, err := addr.Prefix(24)
		if err == nil {
			return p.Masked().String()
		}
	} else {
		p, err := addr.Prefix(48)
		if err == nil {
			return p.Masked().String()
		}
	}
	return addr.String()
}

// ipExactKey binds PoW challenges and pass cookies to the exact IPv4 address (or IPv6 /64)
// so proxy pools sharing a /24 subnet cannot solve PoW on IP .160 and replay/use the cookie on IP .187.
func ipExactKey(ipStr string) string {
	addr, err := netip.ParseAddr(strings.TrimSpace(ipStr))
	if err != nil {
		return strings.TrimSpace(ipStr)
	}
	if addr.Is4() {
		return addr.String()
	}
	if p, err := addr.Prefix(64); err == nil {
		return p.Masked().String()
	}
	return addr.String()
}

func ipSubnet16(ipStr string) string {
	addr, err := netip.ParseAddr(strings.TrimSpace(ipStr))
	if err != nil {
		return ""
	}
	if addr.Is4() {
		if p, err := addr.Prefix(16); err == nil {
			return p.Masked().String()
		}
	} else {
		if p, err := addr.Prefix(48); err == nil {
			return p.Masked().String()
		}
	}
	return ""
}

// ------------------------------------------------------------------
// SHA-256 Proof-of-Work Challenge & Pass Cookie
// ------------------------------------------------------------------

type PoWChallenge struct {
	Nonce      string `json:"nonce"`
	Difficulty int    `json:"difficulty"`
	ExpiresAt  int64  `json:"expires_at"`
	Sig        string `json:"sig"`
}

func signPoWPayload(subnet, nonce string, difficulty int, exp int64) string {
	mac := hmac.New(sha256.New, shieldHMACKey())
	_, _ = fmt.Fprintf(mac, "pow|%s|%s|%d|%d", subnet, nonce, difficulty, exp)
	return hex.EncodeToString(mac.Sum(nil)[:16])
}

func IssuePoWChallenge(ip string, difficulty int) PoWChallenge {
	if difficulty < 10 {
		difficulty = 10
	}
	if difficulty > 22 {
		difficulty = 22
	}
	b := make([]byte, 12)
	_, _ = rand.Read(b)
	nonce := hex.EncodeToString(b)
	exp := time.Now().Add(5 * time.Minute).Unix()
	clientKey := ipExactKey(ip)
	return PoWChallenge{
		Nonce:      nonce,
		Difficulty: difficulty,
		ExpiresAt:  exp,
		Sig:        signPoWPayload(clientKey, nonce, difficulty, exp),
	}
}

func hasLeadingZeroBits(digest [32]byte, bits int) bool {
	fullBytes := bits / 8
	remBits := bits % 8
	for i := 0; i < fullBytes; i++ {
		if digest[i] != 0 {
			return false
		}
	}
	if remBits > 0 {
		mask := byte(0xFF) << (8 - remBits)
		if (digest[fullBytes] & mask) != 0 {
			return false
		}
	}
	return true
}

func VerifyPoWSolution(ip, nonce string, counter uint64, difficulty int, expiresAt int64, sig string) error {
	if time.Now().Unix() > expiresAt {
		return errors.New("challenge expired")
	}
	if difficulty < 10 || difficulty > 22 {
		return errors.New("invalid difficulty")
	}
	clientKey := ipExactKey(ip)
	expected := signPoWPayload(clientKey, nonce, difficulty, expiresAt)
	if !hmac.Equal([]byte(expected), []byte(sig)) {
		return errors.New("invalid challenge signature")
	}
	input := fmt.Sprintf("%s:%d", nonce, counter)
	sum := sha256.Sum256([]byte(input))
	if !hasLeadingZeroBits(sum, difficulty) {
		return errors.New("invalid proof-of-work hash")
	}
	return nil
}

func uaFingerprint(ua string) string {
	norm := strings.ToLower(strings.TrimSpace(ua))
	if len(norm) > 200 {
		norm = norm[:200]
	}
	sum := sha256.Sum256([]byte(norm))
	return hex.EncodeToString(sum[:4])
}

func IssueShieldPassToken(ip string, ttlMinutes int) string {
	return IssueShieldPassTokenWithUA(ip, "", ttlMinutes)
}

func IssueShieldPassTokenWithUA(ip, ua string, ttlMinutes int) string {
	if ttlMinutes < 5 {
		ttlMinutes = 45
	}
	exp := time.Now().Add(time.Duration(ttlMinutes) * time.Minute).Unix()
	clientKey := ipExactKey(ip)
	uafp := uaFingerprint(ua)
	mac := hmac.New(sha256.New, shieldHMACKey())
	_, _ = fmt.Fprintf(mac, "pass3|%s|%s|%d", clientKey, uafp, exp)
	sig := hex.EncodeToString(mac.Sum(nil)[:16])
	raw := fmt.Sprintf("%d|%s|%s|%s", exp, clientKey, uafp, sig)
	return base64.RawURLEncoding.EncodeToString([]byte(raw))
}

func VerifyShieldPassToken(token, ip string) bool {
	return VerifyShieldPassTokenWithUA(token, ip, "")
}

func VerifyShieldPassTokenWithUA(token, ip, ua string) bool {
	token = strings.TrimSpace(token)
	if token == "" {
		return false
	}
	dec, err := base64.RawURLEncoding.DecodeString(token)
	if err != nil {
		return false
	}
	parts := strings.Split(string(dec), "|")
	clientKey := ipExactKey(ip)
	subnet := ipSubnetBucket(ip)
	if len(parts) == 4 {
		exp, err := strconv.ParseInt(parts[0], 10, 64)
		if err != nil || time.Now().Unix() > exp {
			return false
		}
		if parts[1] != clientKey {
			return false
		}
		if ua != "" && parts[2] != uaFingerprint(ua) {
			return false
		}
		mac := hmac.New(sha256.New, shieldHMACKey())
		_, _ = fmt.Fprintf(mac, "pass3|%s|%s|%d", clientKey, parts[2], exp)
		expected := hex.EncodeToString(mac.Sum(nil)[:16])
		return hmac.Equal([]byte(expected), []byte(parts[3]))
	}
	if len(parts) == 3 {
		exp, err := strconv.ParseInt(parts[0], 10, 64)
		if err != nil || time.Now().Unix() > exp {
			return false
		}
		if parts[1] != subnet {
			return false
		}
		mac := hmac.New(sha256.New, shieldHMACKey())
		_, _ = fmt.Fprintf(mac, "pass|%s|%d", subnet, exp)
		expected := hex.EncodeToString(mac.Sum(nil)[:16])
		return hmac.Equal([]byte(expected), []byte(parts[2]))
	}
	return false
}

// ConsumePoWNonce ensures every PoW challenge nonce can only be redeemed once (anti-replay).
func ConsumePoWNonce(ctx context.Context, nonce string) bool {
	nonce = strings.TrimSpace(nonce)
	if nonce == "" {
		return false
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return true
	}
	c, cancel := context.WithTimeout(ctx, 200*time.Millisecond)
	defer cancel()
	ok, err := rdb.SetNX(c, "shield:pow_used:"+nonce, "1", 6*time.Minute).Result()
	if err != nil {
		return true // fail-open on Redis blip
	}
	return ok
}

// ------------------------------------------------------------------
// Redis Stats, Event Log, Honeypot Bans & /24 Burst Check
// ------------------------------------------------------------------

type ShieldEvent struct {
	Time   string `json:"time"`
	Action string `json:"action"` // fake_bot_403 | honeypot_ban | pow_challenge | pow_passed | banned_403
	IP     string `json:"ip"`
	Path   string `json:"path"`
	UA     string `json:"ua"`
	Reason string `json:"reason"`
}

func RecordShieldStat(metric string) {
	rdb := config.GetRedis()
	if rdb == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 150*time.Millisecond)
	defer cancel()
	_ = rdb.Incr(ctx, shieldStatsPrefix+metric).Err()
}

func RecordVerifiedBotFamily(family string) {
	rdb := config.GetRedis()
	if rdb == nil || family == "" {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 150*time.Millisecond)
	defer cancel()
	_ = rdb.Incr(ctx, shieldBotsPrefix+family).Err()
}

func RecordShieldEvent(ev ShieldEvent) {
	rdb := config.GetRedis()
	if rdb == nil {
		return
	}
	if ev.Time == "" {
		ev.Time = time.Now().UTC().Format(time.RFC3339)
	}
	if len(ev.UA) > 160 {
		ev.UA = ev.UA[:160]
	}
	if len(ev.Path) > 180 {
		ev.Path = ev.Path[:180]
	}
	b, err := json.Marshal(ev)
	if err != nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()
	pipe := rdb.Pipeline()
	pipe.LPush(ctx, shieldEventsKey, string(b))
	pipe.LTrim(ctx, shieldEventsKey, 0, 99)
	_, _ = pipe.Exec(ctx)
}

func BanIP(ctx context.Context, ip, reason string, hours int) error {
	ip = strings.TrimSpace(ip)
	if ip == "" {
		return nil
	}
	addr, err := netip.ParseAddr(ip)
	if err == nil && (addr.IsLoopback() || addr.IsPrivate()) {
		return nil // never ban loopback/private internal IPs
	}
	if hours < 1 {
		hours = 24
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return nil
	}
	c, cancel := context.WithTimeout(ctx, 300*time.Millisecond)
	defer cancel()
	meta := fmt.Sprintf("%s|%s", time.Now().UTC().Format(time.RFC3339), reason)
	pipe := rdb.Pipeline()
	pipe.Set(c, shieldBanPrefix+ip, meta, time.Duration(hours)*time.Hour)
	pipe.SAdd(c, shieldBanSetKey, ip)
	pipe.Set(c, shieldBotIPPrefix+ip, "honeypot", time.Duration(hours)*time.Hour)
	_, err = pipe.Exec(c)
	RetroMarkAnalyticsBotByIPAsync(ip)
	return err
}

func IsIPBanned(ctx context.Context, ip string) bool {
	ip = strings.TrimSpace(ip)
	if ip == "" {
		return false
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return false
	}
	keys := []string{shieldBanPrefix + ip}
	if sub24 := ipSubnetBucket(ip); sub24 != "" && sub24 != ip {
		keys = append(keys, shieldBanPrefix+sub24)
	}
	if sub16 := ipSubnet16(ip); sub16 != "" && sub16 != ip {
		keys = append(keys, shieldBanPrefix+sub16)
	}
	c, cancel := context.WithTimeout(ctx, 150*time.Millisecond)
	defer cancel()
	n, err := rdb.Exists(c, keys...).Result()
	return err == nil && n > 0
}

func UnbanIP(ctx context.Context, target string) error {
	target = strings.TrimSpace(target)
	rdb := config.GetRedis()
	if rdb == nil || target == "" {
		return nil
	}
	c, cancel := context.WithTimeout(ctx, 300*time.Millisecond)
	defer cancel()
	pipe := rdb.Pipeline()
	pipe.Del(c, shieldBanPrefix+target)
	pipe.SRem(c, shieldBanSetKey, target)
	pipe.Del(c, shieldBotIPPrefix+target)
	pipe.Del(c, shieldBotFarmSubPrefix+target)
	pipe.SRem(c, shieldPoWSubnetSetKey, target)
	_, err := pipe.Exec(c)
	return err
}

type BannedIPInfo struct {
	IP         string `json:"ip"`
	Reason     string `json:"reason"`
	BannedAt   string `json:"banned_at"`
	TTLSeconds int64  `json:"ttl_seconds"`
}

func ListBannedIPs(ctx context.Context) []BannedIPInfo {
	out := make([]BannedIPInfo, 0)
	rdb := config.GetRedis()
	if rdb == nil {
		return out
	}
	c, cancel := context.WithTimeout(ctx, 1*time.Second)
	defer cancel()
	members, err := rdb.SMembers(c, shieldBanSetKey).Result()
	if err != nil {
		return out
	}
	for _, ip := range members {
		val, err := rdb.Get(c, shieldBanPrefix+ip).Result()
		if err != nil {
			_ = rdb.SRem(c, shieldBanSetKey, ip).Err()
			continue
		}
		ttl, _ := rdb.TTL(c, shieldBanPrefix+ip).Result()
		parts := strings.SplitN(val, "|", 2)
		bannedAt := ""
		reason := val
		if len(parts) == 2 {
			bannedAt = parts[0]
			reason = parts[1]
		}
		out = append(out, BannedIPInfo{
			IP:         ip,
			Reason:     reason,
			BannedAt:   bannedAt,
			TTLSeconds: int64(ttl.Seconds()),
		})
	}
	return out
}

func CheckSubnetBurst(ctx context.Context, ip string, limitPerMin int) bool {
	if limitPerMin <= 0 {
		return false
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return false
	}
	subnet := ipSubnetBucket(ip)
	key := "shield:subnet:" + subnet + ":" + time.Now().UTC().Format("200601021504")
	c, cancel := context.WithTimeout(ctx, 150*time.Millisecond)
	defer cancel()
	cnt, err := rdb.Incr(c, key).Result()
	if err == nil && cnt == 1 {
		_ = rdb.Expire(c, key, 75*time.Second).Err()
	}
	return err == nil && int(cnt) > limitPerMin
}

// ------------------------------------------------------------------
// Unified Inspection Engine (Called by Next.js Middleware)
// ------------------------------------------------------------------

var chromeMajorRe = regexp.MustCompile(`(?i)Chrome/(\d+)\.`)

type ShieldInspectInput struct {
	IP             string `json:"ip"`
	UserAgent      string `json:"user_agent"`
	Path           string `json:"path"`
	AcceptLanguage string `json:"accept_language"`
	SecFetchMode   string `json:"sec_fetch_mode"`
	SecFetchSite   string `json:"sec_fetch_site"`
	PassCookie     string `json:"pass_cookie"`
	PageNum        int    `json:"page_num"`
	LocalRisk      string `json:"local_risk"`
}

type ShieldInspectResult struct {
	Action    string        `json:"action"` // allow | verified_bot | block_403 | challenge_pow | banned
	Reason    string        `json:"reason,omitempty"`
	BotFamily string        `json:"bot_family,omitempty"`
	PoW       *PoWChallenge `json:"pow,omitempty"`
}

// IsCoreSEOCrawlerFamily reports whether a verified bot family belongs to core global
// search/AI engines (Google, Bing, Apple, OpenAI, Perplexity) that stay HTTP 200 even
// under mandatory full-site PoW mode. Non-core bots (Baidu, Bytespider/Doubao, Meta,
// Amazonbot, Yandex, DeepSeek, etc.) are forced onto the PoW challenge gate when
// ForceGlobalPoW is active so neither their HTTP fetchers nor Stage-2 JS renderers scrape pages.
func IsCoreSEOCrawlerFamily(family string) bool {
	switch strings.ToLower(strings.TrimSpace(family)) {
	case "google", "bing", "apple", "openai", "perplexity":
		return true
	}
	return false
}

// confirmedHeadlessFarmCIDRs lists verified cloud headless-Chromium scraper farm blocks
// (DigitalOcean AS14061, Alibaba Cloud, Tencent Cloud, Huawei Cloud, JD Cloud, Azure
// scraper pools, and confirmed high-volume proxy pools). Official core search/AI crawlers
// are ALWAYS evaluated before this list and stay HTTP 200.
var confirmedHeadlessFarmPrefixes []netip.Prefix

func init() {
	rawCIDRs := []string{
		// Alibaba Cloud scraper ranges
		"8.208.0.0/13",
		"43.119.96.0/20",
		"47.82.192.0/19",
		"47.245.0.0/16",
		// Tencent Cloud global & CN headless farm ranges
		"42.192.0.0/14",
		"43.128.0.0/13",
		"43.136.0.0/13",
		"43.152.0.0/13",
		"43.160.0.0/14",
		"43.172.0.0/14",
		"49.51.0.0/16",
		"49.232.0.0/14",
		"82.156.0.0/15",
		"101.32.0.0/15",
		"101.42.0.0/15",
		"124.156.0.0/16",
		"129.226.0.0/16",
		"150.109.0.0/16",
		"152.136.0.0/16",
		"161.120.160.0/19",
		"170.106.0.0/16",
		"192.144.128.0/17",
		// Huawei Cloud & JD Cloud scraper ranges
		"159.138.0.0/16",
		"116.196.0.0/16",
		// DigitalOcean AS14061 headless Linux Chrome scraper pools (incl. 142.93.* seen on vcocncspare)
		"24.199.64.0/18",
		"46.101.0.0/16",
		"64.23.128.0/17",
		"67.205.128.0/18",
		"68.183.0.0/16",
		"104.131.0.0/16",
		"104.248.0.0/16",
		"128.199.0.0/16",
		"134.199.128.0/17",
		"134.209.0.0/16",
		"137.184.0.0/16",
		"138.68.0.0/16",
		"138.197.0.0/16",
		"139.59.0.0/16",
		"142.93.0.0/16",
		"143.198.0.0/16",
		"144.126.192.0/18",
		"146.190.0.0/16",
		"147.182.0.0/16",
		"157.230.0.0/16",
		"159.65.0.0/16",
		"159.89.0.0/16",
		"159.223.0.0/16",
		"161.35.0.0/16",
		"162.243.0.0/16",
		"164.92.0.0/16",
		"165.22.0.0/16",
		"165.227.0.0/16",
		"167.99.0.0/16",
		"167.172.0.0/16",
		"174.138.0.0/17",
		"178.128.0.0/16",
		"192.241.128.0/17",
		"198.199.64.0/18",
		"206.189.0.0/16",
		"207.154.192.0/18",
		"209.97.128.0/17",
		// Azure headless scraper blocks observed hitting vcocncspare
		"72.152.0.0/16",
		"74.179.0.0/16",
		// Confirmed high-volume proxy/scraper pools
		"222.141.5.0/24",
		"142.86.0.0/16",
	}
	confirmedHeadlessFarmPrefixes = make([]netip.Prefix, 0, len(rawCIDRs))
	for _, c := range rawCIDRs {
		if p, err := netip.ParsePrefix(c); err == nil {
			confirmedHeadlessFarmPrefixes = append(confirmedHeadlessFarmPrefixes, p)
		}
	}
}

func IsConfirmedHeadlessFarmIP(rawIP string) bool {
	addr, err := netip.ParseAddr(strings.TrimSpace(rawIP))
	if err != nil {
		return false
	}
	for _, p := range confirmedHeadlessFarmPrefixes {
		if p.Contains(addr) {
			return true
		}
	}
	return false
}

// IsHardBlockScraperUA catches pinned scraper-pool Chrome builds and explicit headless tokens.
func IsHardBlockScraperUA(ua string) (bool, string) {
	trimmed := strings.TrimSpace(ua)
	if trimmed == "" {
		return false, ""
	}
	for _, pinned := range []string{
		"Chrome/99.0.4844.51",
		"Chrome/48.0.2564.116",
		"Chrome/101.0.4951.64",
	} {
		if strings.Contains(trimmed, pinned) {
			return true, "pinned_scraper_ua:" + pinned
		}
	}
	lower := strings.ToLower(trimmed)
	for _, tok := range []string{"headlesschrome", "phantomjs"} {
		if strings.Contains(lower, tok) {
			return true, "headless_ua:" + tok
		}
	}
	return false, ""
}

// IsOddRandomizedDesktopWidth catches synthetic Playwright/Puppeteer random widths (1201..1399)
// excluding legitimate physical display CSS widths.
func IsOddRandomizedDesktopWidth(sw int) bool {
	if sw < 1201 || sw > 1399 {
		return false
	}
	switch sw {
	case 1280, 1344, 1360, 1366:
		return false
	}
	return true
}

func InspectShieldRequest(ctx context.Context, db *gorm.DB, in ShieldInspectInput) ShieldInspectResult {
	s := GetBotShieldSetting(db)
	if !s.Enabled {
		return ShieldInspectResult{Action: "allow", Reason: "shield_disabled"}
	}

	// 1. Verified official search & AI GEO bots:
	//    - Core global SEO/AI (Google, Bing, Apple, OpenAI, Perplexity) ALWAYS pass HTTP 200.
	//    - Spoofed official bot UAs ALWAYS get instant 403.
	//    - Under ForceGlobalPoW, non-core crawlers (Baidu, Bytespider/Doubao, Meta, Amazon,
	//      Yandex, DeepSeek, Kimi, etc.) are routed into the PoW challenge gate unless they
	//      present a valid pass cookie.
	family, verdict := VerifyClaimedBot(ctx, in.UserAgent, in.IP)
	switch verdict {
	case "verified":
		if s.PoWEnabled && s.ForceGlobalPoW && !IsCoreSEOCrawlerFamily(family) {
			if VerifyShieldPassTokenWithUA(in.PassCookie, in.IP, in.UserAgent) {
				return ShieldInspectResult{Action: "allow", BotFamily: family, Reason: "valid_pass_cookie"}
			}
			MarkShieldBotIP(ctx, in.IP, "crawler_pow_gate_"+family, 2*time.Hour)
			MarkPoWChallengedIP(ctx, in.IP)
			ch := IssuePoWChallenge(in.IP, s.PoWDifficulty)
			RecordShieldStat("pow_issued")
			RecordShieldEvent(ShieldEvent{
				Action: "pow_challenge",
				IP:     in.IP,
				Path:   in.Path,
				UA:     in.UserAgent,
				Reason: "crawler_pow_gate_" + family,
			})
			return ShieldInspectResult{
				Action:    "challenge_pow",
				BotFamily: family,
				Reason:    "crawler_pow_gate_" + family,
				PoW:       &ch,
			}
		}
		RecordShieldStat("verified_bot")
		RecordVerifiedBotFamily(family)
		return ShieldInspectResult{Action: "verified_bot", BotFamily: family, Reason: "official_verified"}
	case "fake":
		MarkShieldBotIP(ctx, in.IP, "spoofed_"+family, 24*time.Hour)
		RetroMarkAnalyticsBotByIPAsync(in.IP)
		if s.BlockFakeBots {
			RecordShieldStat("fake_bot_blocked")
			RecordShieldEvent(ShieldEvent{
				Action: "fake_bot_403",
				IP:     in.IP,
				Path:   in.Path,
				UA:     in.UserAgent,
				Reason: "spoofed_" + family,
			})
			return ShieldInspectResult{Action: "block_403", BotFamily: family, Reason: "spoofed_" + family}
		}
		return ShieldInspectResult{Action: "allow", BotFamily: family, Reason: "fake_bot_block_disabled"}
	case "unverified_soft":
		if s.PoWEnabled && s.ForceGlobalPoW {
			if VerifyShieldPassTokenWithUA(in.PassCookie, in.IP, in.UserAgent) {
				return ShieldInspectResult{Action: "allow", BotFamily: family, Reason: "valid_pass_cookie"}
			}
			MarkShieldBotIP(ctx, in.IP, "soft_bot_pow_gate_"+family, 2*time.Hour)
			MarkPoWChallengedIP(ctx, in.IP)
			ch := IssuePoWChallenge(in.IP, s.PoWDifficulty)
			RecordShieldStat("pow_issued")
			RecordShieldEvent(ShieldEvent{
				Action: "pow_challenge",
				IP:     in.IP,
				Path:   in.Path,
				UA:     in.UserAgent,
				Reason: "soft_bot_pow_gate_" + family,
			})
			return ShieldInspectResult{
				Action:    "challenge_pow",
				BotFamily: family,
				Reason:    "soft_bot_pow_gate_" + family,
				PoW:       &ch,
			}
		}
		if CheckSoftBotBurst(ctx, in.IP, 45) {
			RecordShieldEvent(ShieldEvent{
				Action: "soft_bot_rate_403",
				IP:     in.IP,
				Path:   in.Path,
				UA:     in.UserAgent,
				Reason: "soft_bot_flood_" + family,
			})
			return ShieldInspectResult{Action: "block_403", BotFamily: family, Reason: "soft_bot_flood_" + family}
		}
		RecordShieldStat("verified_bot")
		RecordVerifiedBotFamily(family)
		return ShieldInspectResult{Action: "allow", BotFamily: family, Reason: "soft_allow"}
	}

	// 1b. Block zero-SEO-value commercial SEO/backlink/data-broker scrapers & pinned headless builds immediately
	if blocked, botTag := IsBlockedCommercialBot(in.UserAgent); blocked {
		MarkShieldBotIP(ctx, in.IP, "commercial_"+botTag, 24*time.Hour)
		RecordShieldStat("fake_bot_blocked")
		RecordShieldEvent(ShieldEvent{
			Action: "commercial_bot_403",
			IP:     in.IP,
			Path:   in.Path,
			UA:     in.UserAgent,
			Reason: "blocked_" + botTag,
		})
		return ShieldInspectResult{Action: "block_403", BotFamily: botTag, Reason: "blocked_" + botTag}
	}
	if hardBlock, hbReason := IsHardBlockScraperUA(in.UserAgent); hardBlock {
		MarkShieldBotIP(ctx, in.IP, hbReason, 24*time.Hour)
		RecordShieldStat("fake_bot_blocked")
		RecordShieldEvent(ShieldEvent{
			Action: "scraper_ua_403",
			IP:     in.IP,
			Path:   in.Path,
			UA:     in.UserAgent,
			Reason: hbReason,
		})
		return ShieldInspectResult{Action: "block_403", Reason: hbReason}
	}

	// 2. Check honeypot / manual IP & subnet ban
	if s.HoneypotEnabled && IsIPBanned(ctx, in.IP) {
		RecordShieldStat("honeypot_blocked")
		return ShieldInspectResult{Action: "banned", Reason: "ip_or_subnet_banned"}
	}

	// 3. Valid UA-bound HMAC PoW pass cookie -> allow immediately
	if VerifyShieldPassTokenWithUA(in.PassCookie, in.IP, in.UserAgent) {
		return ShieldInspectResult{Action: "allow", Reason: "valid_pass_cookie"}
	}

	// 4. Risk-scored SHA-256 PoW check
	if !s.PoWEnabled {
		return ShieldInspectResult{Action: "allow", Reason: "pow_disabled"}
	}

	riskReason := strings.TrimSpace(in.LocalRisk)
	if riskReason == "" {
		uaLower := strings.ToLower(strings.TrimSpace(in.UserAgent))
		if uaLower == "" {
			riskReason = "empty_ua"
		} else if m := chromeMajorRe.FindStringSubmatch(in.UserAgent); len(m) == 2 {
			if maj, err := strconv.Atoi(m[1]); err == nil && maj > 0 && maj < 85 {
				riskReason = fmt.Sprintf("ancient_chrome_%d", maj)
			} else if err == nil && maj >= 100 &&
				strings.TrimSpace(in.SecFetchMode) == "" &&
				strings.TrimSpace(in.SecFetchSite) == "" &&
				strings.TrimSpace(in.AcceptLanguage) == "" {
				riskReason = "missing_browser_headers"
			}
		}
		if riskReason == "" && s.DeepPageThreshold > 0 && in.PageNum > s.DeepPageThreshold {
			riskReason = fmt.Sprintf("deep_page_%d", in.PageNum)
		}
		if riskReason == "" && CheckSubnetBurst(ctx, in.IP, s.SubnetRateLimitPerMin) {
			riskReason = "subnet_burst"
		}
		if riskReason == "" {
			if IsConfirmedHeadlessFarmIP(in.IP) {
				riskReason = "cloud_headless_farm"
			} else if isFarm, _ := IsBotFarmSubnet(ctx, in.IP); isFarm {
				riskReason = "headless_farm_subnet"
			}
		}
		if riskReason == "" && s.ForceGlobalPoW {
			riskReason = "force_global_pow"
		}
	}

	if riskReason != "" {
		MarkShieldBotIP(ctx, in.IP, "pow_unsolved:"+riskReason, 2*time.Hour)
		MarkPoWChallengedIP(ctx, in.IP)
		diff := s.PoWDifficulty
		if riskReason == "cloud_headless_farm" || riskReason == "headless_farm_subnet" || riskReason == "catalog_velocity" || riskReason == "subnet_catalog_burst" || IsConfirmedHeadlessFarmIP(in.IP) {
			diff += 2
			if diff > 20 {
				diff = 20
			}
		}
		ch := IssuePoWChallenge(in.IP, diff)
		RecordShieldStat("pow_issued")
		RecordShieldEvent(ShieldEvent{
			Action: "pow_challenge",
			IP:     in.IP,
			Path:   in.Path,
			UA:     in.UserAgent,
			Reason: riskReason,
		})
		return ShieldInspectResult{
			Action: "challenge_pow",
			Reason: riskReason,
			PoW:    &ch,
		}
	}

	return ShieldInspectResult{Action: "allow"}
}

type ShieldOverviewResponse struct {
	Settings    models.BotShieldSetting `json:"settings"`
	Verifier    BotVerifierStatus       `json:"verifier"`
	Stats       map[string]int64        `json:"stats"`
	VerifiedBy  map[string]int64        `json:"verified_by_family"`
	BannedCount int                     `json:"banned_count"`
	BannedIPs   []BannedIPInfo          `json:"banned_ips"`
	PowSubnets  []string                    `json:"pow_subnets"`
	BotClusters []BotFingerprintClusterInfo `json:"bot_clusters"`
	Events      []ShieldEvent               `json:"recent_events"`
}

func GetBotShieldOverview(ctx context.Context, db *gorm.DB) ShieldOverviewResponse {
	s := GetBotShieldSetting(db)
	stats := map[string]int64{
		"verified_bot":            0,
		"fake_bot_blocked":        0,
		"pow_issued":              0,
		"pow_passed":              0,
		"honeypot_banned":         0,
		"honeypot_blocked":        0,
		"analytics_bots_excluded": 0,
		"pow_interactive_issued":  0,
		"pow_interactive_passed":  0,
		"fp_clusters_detected":    0,
	}
	byFam := map[string]int64{
		"google":        0,
		"openai":        0,
		"bing":          0,
		"perplexity":    0,
		"apple":         0,
		"baidu":         0,
		"yandex":        0,
		"doubao":        0,
		"deepseek":      0,
		"kimi":          0,
		"qwen":          0,
		"yuanbao":       0,
		"zhipu":         0,
		"huawei":        0,
		"cn_ai":         0,
		"anthropic":     0,
		"meta":          0,
		"amazon":        0,
		"cloudflare_ai": 0,
	}
	events := make([]ShieldEvent, 0)

	if rdb := config.GetRedis(); rdb != nil {
		c, cancel := context.WithTimeout(ctx, 1*time.Second)
		defer cancel()
		for k := range stats {
			if v, err := rdb.Get(c, shieldStatsPrefix+k).Int64(); err == nil {
				stats[k] = v
			}
		}
		for f := range byFam {
			if v, err := rdb.Get(c, shieldBotsPrefix+f).Int64(); err == nil {
				byFam[f] = v
			}
		}
		if rawEvs, err := rdb.LRange(c, shieldEventsKey, 0, 49).Result(); err == nil {
			for _, item := range rawEvs {
				var ev ShieldEvent
				if json.Unmarshal([]byte(item), &ev) == nil {
					events = append(events, ev)
				}
			}
		}
	}

	bans := ListBannedIPs(ctx)
	powSubs := ListActivePoWSubnets(ctx)
	clusters := ListBotFingerprintClusters(ctx)
	return ShieldOverviewResponse{
		Settings:    *s,
		Verifier:    GetBotVerifierStatus(),
		Stats:       stats,
		VerifiedBy:  byFam,
		BannedCount: len(bans),
		BannedIPs:   bans,
		PowSubnets:  powSubs,
		BotClusters: clusters,
		Events:      events,
	}
}

func ResetBotShieldStats(ctx context.Context) {
	rdb := config.GetRedis()
	if rdb == nil {
		return
	}
	_ = ClearRedisByPrefixes(ctx, shieldStatsPrefix, shieldBotsPrefix)
	c, cancel := context.WithTimeout(ctx, 500*time.Millisecond)
	defer cancel()
	_ = rdb.Del(c, shieldEventsKey).Err()
}


// ------------------------------------------------------------------
// Bot Shield <-> Analytics Shared Intelligence & Retroactive Cleanup
// ------------------------------------------------------------------

var (
	retroMarkMu    sync.Mutex
	retroMarkDedup = make(map[string]time.Time)
	retroMarkSem   = make(chan struct{}, 2)
)

func isPublicShieldIP(ip string) bool {
	addr, err := netip.ParseAddr(strings.TrimSpace(ip))
	if err != nil {
		return false
	}
	return !addr.IsLoopback() && !addr.IsPrivate() && !addr.IsLinkLocalUnicast() && !addr.IsUnspecified()
}

func GetShieldStat(ctx context.Context, metric string) int64 {
	rdb := config.GetRedis()
	if rdb == nil || metric == "" {
		return 0
	}
	c, cancel := context.WithTimeout(ctx, 150*time.Millisecond)
	defer cancel()
	v, err := rdb.Get(c, shieldStatsPrefix+metric).Int64()
	if err != nil {
		return 0
	}
	return v
}

func MarkShieldBotIP(ctx context.Context, ip, reason string, ttl time.Duration) {
	ip = strings.TrimSpace(ip)
	if !isPublicShieldIP(ip) {
		return
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return
	}
	if ttl < time.Minute {
		ttl = 2 * time.Hour
	}
	c, cancel := context.WithTimeout(ctx, 180*time.Millisecond)
	defer cancel()
	_ = rdb.Set(c, shieldBotIPPrefix+ip, reason, ttl).Err()
}

// ClearShieldBotIP only clears transient pow_unsolved:* marks. Hard spoof / headless / honeypot marks remain intact.
func ClearShieldBotIP(ctx context.Context, ip string) {
	ip = strings.TrimSpace(ip)
	if ip == "" {
		return
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return
	}
	c, cancel := context.WithTimeout(ctx, 180*time.Millisecond)
	defer cancel()
	v, err := rdb.Get(c, shieldBotIPPrefix+ip).Result()
	if err != nil || v == "" {
		return
	}
	if strings.HasPrefix(v, "pow_unsolved:") {
		_ = rdb.Del(c, shieldBotIPPrefix+ip).Err()
	}
}

func IsShieldBotIP(ctx context.Context, ip string) (bool, string) {
	ip = strings.TrimSpace(ip)
	if !isPublicShieldIP(ip) {
		return false, ""
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return false, ""
	}
	c, cancel := context.WithTimeout(ctx, 150*time.Millisecond)
	defer cancel()
	v, err := rdb.Get(c, shieldBotIPPrefix+ip).Result()
	if err != nil || v == "" {
		return false, ""
	}
	return true, v
}

func MarkHumanVerifiedIP(ctx context.Context, ip string) {
	ip = strings.TrimSpace(ip)
	if !isPublicShieldIP(ip) {
		return
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return
	}
	c, cancel := context.WithTimeout(ctx, 150*time.Millisecond)
	defer cancel()
	_ = rdb.Set(c, shieldHumanIPPrefix+ip, "1", 6*time.Hour).Err()
}

func IsHumanVerifiedIP(ctx context.Context, ip string) bool {
	ip = strings.TrimSpace(ip)
	if !isPublicShieldIP(ip) {
		return false
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return false
	}
	c, cancel := context.WithTimeout(ctx, 120*time.Millisecond)
	defer cancel()
	n, err := rdb.Exists(c, shieldHumanIPPrefix+ip).Result()
	return err == nil && n > 0
}

func MarkHumanSubnet(ctx context.Context, ip string, screenWidth int) {
	if !isPublicShieldIP(ip) || screenWidth <= 0 {
		return
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return
	}
	subnet := ipSubnetBucket(ip)
	sub16 := ipSubnet16(ip)
	key24 := fmt.Sprintf("%s%s:%d", shieldFarmHumansPrefix, subnet, screenWidth)
	c, cancel := context.WithTimeout(ctx, 180*time.Millisecond)
	defer cancel()
	pipe := rdb.Pipeline()
	pipe.Incr(c, key24)
	pipe.Expire(c, key24, 6*time.Hour)
	if sub16 != "" && sub16 != subnet {
		key16 := fmt.Sprintf("%s%s:%d", shieldFarm16HumansPrefix, sub16, screenWidth)
		pipe.Incr(c, key16)
		pipe.Expire(c, key16, 6*time.Hour)
	}
	_, _ = pipe.Exec(c)
}

func IsBotFarmSubnet(ctx context.Context, ip string) (bool, string) {
	if !isPublicShieldIP(ip) {
		return false, ""
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return false, ""
	}
	sub24 := ipSubnetBucket(ip)
	sub16 := ipSubnet16(ip)
	c, cancel := context.WithTimeout(ctx, 150*time.Millisecond)
	defer cancel()
	if sub24 != "" {
		if v, err := rdb.Get(c, shieldBotFarmSubPrefix+sub24).Result(); err == nil && v != "" {
			return true, v
		}
	}
	if sub16 != "" && sub16 != sub24 {
		if v, err := rdb.Get(c, shieldBotFarmSubPrefix+sub16).Result(); err == nil && v != "" {
			return true, v
		}
	}
	return false, ""
}

// CheckStatelessBotFarm detects cloud headless browser farms that clear localStorage on every hit
// across single IPs, /24 subnets, AND multi-/24 cloud /16 blocks (auto-escalates /16 to PoW hotlist).
func CheckStatelessBotFarm(ctx context.Context, ip, visitorID string, isNewVisitor bool, channel string, screenWidth int) (bool, string) {
	if !isPublicShieldIP(ip) || strings.TrimSpace(visitorID) == "" {
		return false, ""
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return false, ""
	}
	sub24 := ipSubnetBucket(ip)
	sub16 := ipSubnet16(ip)
	c, cancel := context.WithTimeout(ctx, 220*time.Millisecond)
	defer cancel()

	// 1. Fast path: already identified headless farm for this /24 OR /16 + viewport width
	if screenWidth > 0 {
		keys := []string{fmt.Sprintf("%s%s:%d", shieldBotFarmPrefix, sub24, screenWidth)}
		if sub16 != "" && sub16 != sub24 {
			keys = append(keys, fmt.Sprintf("%s%s:%d", shieldBotFarmPrefix, sub16, screenWidth))
		}
		if n, err := rdb.Exists(c, keys...).Result(); err == nil && n > 0 {
			return true, "headless_farm_subnet"
		}
	}

	if !isNewVisitor || channel != "Direct" {
		return false, ""
	}

	// 2. Same-IP stateless visitor_id churn (>=4 distinct new Direct visitor_ids in 2h with 0 engaged sessions)
	if !IsHumanVerifiedIP(ctx, ip) {
		ipKey := shieldIPVidsPrefix + ip
		pipe := rdb.Pipeline()
		pipe.SAdd(c, ipKey, visitorID)
		pipe.Expire(c, ipKey, 2*time.Hour)
		cardCmd := pipe.SCard(c, ipKey)
		_, _ = pipe.Exec(c)
		if cardCmd.Val() >= 4 {
			MarkShieldBotIP(ctx, ip, "stateless_ip_churn", 6*time.Hour)
			RetroMarkAnalyticsBotByIPAsync(ip)
			return true, "stateless_ip_churn"
		}
	}

	// 3. Same IPv4 /24 subnet + identical screen_width stateless flood (>=5 distinct new Direct visitor_ids, 0 engaged humans)
	if screenWidth > 0 && strings.HasSuffix(sub24, ".0/24") {
		vidsKey := fmt.Sprintf("%s%s:%d", shieldFarmVidsPrefix, sub24, screenWidth)
		humKey := fmt.Sprintf("%s%s:%d", shieldFarmHumansPrefix, sub24, screenWidth)
		vids16Key := fmt.Sprintf("%s%s:%d", shieldFarm16VidsPrefix, sub16, screenWidth)
		hum16Key := fmt.Sprintf("%s%s:%d", shieldFarm16HumansPrefix, sub16, screenWidth)

		pipe := rdb.Pipeline()
		pipe.SAdd(c, vidsKey, visitorID)
		pipe.Expire(c, vidsKey, 2*time.Hour)
		card24Cmd := pipe.SCard(c, vidsKey)
		hum24Cmd := pipe.Get(c, humKey)
		pipe.SAdd(c, vids16Key, visitorID)
		pipe.Expire(c, vids16Key, 2*time.Hour)
		card16Cmd := pipe.SCard(c, vids16Key)
		hum16Cmd := pipe.Get(c, hum16Key)
		_, _ = pipe.Exec(c)

		hum24, _ := hum24Cmd.Int64()
		hum16, _ := hum16Cmd.Int64()

		// Auto-escalate entire /16 cloud block if >=12 distinct 0-engagement Direct visitors share identical viewport (0 engaged humans)
		if sub16 != "" && card16Cmd.Val() >= 12 && hum16 == 0 {
			farm16Key := fmt.Sprintf("%s%s:%d", shieldBotFarmPrefix, sub16, screenWidth)
			p2 := rdb.Pipeline()
			p2.Set(c, farm16Key, "headless_farm_16", 24*time.Hour)
			p2.Set(c, shieldBotFarmSubPrefix+sub16, "headless_farm_16", 24*time.Hour)
			p2.SAdd(c, shieldPoWSubnetSetKey, sub16)
			_, _ = p2.Exec(c)
			RecordShieldEvent(ShieldEvent{
				Action: "farm_detected",
				IP:     sub16,
				Path:   "/analytics/collect",
				Reason: fmt.Sprintf("stateless_farm16_sw_%d", screenWidth),
			})
			RetroMarkAnalyticsBotBySubnetAsync(sub16, screenWidth)
			return true, "headless_farm_subnet"
		}

		if card24Cmd.Val() >= 5 && hum24 == 0 {
			farm24Key := fmt.Sprintf("%s%s:%d", shieldBotFarmPrefix, sub24, screenWidth)
			p2 := rdb.Pipeline()
			p2.Set(c, farm24Key, "headless_farm", 12*time.Hour)
			p2.Set(c, shieldBotFarmSubPrefix+sub24, "headless_farm", 12*time.Hour)
			p2.SAdd(c, shieldPoWSubnetSetKey, sub24)
			if sub16 != "" {
				subsKey := shieldFarm16SubsPrefix + sub16
				p2.SAdd(c, subsKey, sub24)
				p2.Expire(c, subsKey, 12*time.Hour)
			}
			_, _ = p2.Exec(c)
			RecordShieldEvent(ShieldEvent{
				Action: "farm_detected",
				IP:     sub24,
				Path:   "/analytics/collect",
				Reason: fmt.Sprintf("stateless_farm_sw_%d", screenWidth),
			})
			RetroMarkAnalyticsBotBySubnetAsync(sub24, screenWidth)

			// If >=2 distinct /24 subnets inside the same /16 tripped with 0 humans -> escalate /16
			if sub16 != "" && hum16 == 0 {
				if cnt, err := rdb.SCard(c, shieldFarm16SubsPrefix+sub16).Result(); err == nil && cnt >= 2 {
					farm16Key := fmt.Sprintf("%s%s:%d", shieldBotFarmPrefix, sub16, screenWidth)
					p3 := rdb.Pipeline()
					p3.Set(c, farm16Key, "headless_farm_16", 24*time.Hour)
					p3.Set(c, shieldBotFarmSubPrefix+sub16, "headless_farm_16", 24*time.Hour)
					p3.SAdd(c, shieldPoWSubnetSetKey, sub16)
					_, _ = p3.Exec(c)
					RetroMarkAnalyticsBotBySubnetAsync(sub16, screenWidth)
				}
			}
			return true, "headless_farm_subnet"
		}
	}

	return false, ""
}

// ClassifyRequestBot unifies DetectBot + Bot Shield CIDR/FCrDNS + honeypot bans + flagged bot IPs
// + header/UA consistency so bots are never counted as human unique visitors in Analytics V1 or V2.
func ClassifyRequestBot(ctx context.Context, ua, ip, acceptLang, secFetchMode, secFetchSite, passCookie string, isHTTPS bool) (bool, string) {
	// 1. Classic & modern AI/search/headless UA patterns
	if isBot, botName := DetectBot(ua); isBot {
		return true, botName
	}

	// 2. Official search & AI GEO bot verification (both genuine verified bots AND spoofed fake bots are bots)
	if fam, verdict := VerifyClaimedBot(ctx, ua, ip); verdict != "none" {
		if verdict == "fake" {
			MarkShieldBotIP(ctx, ip, "spoofed_"+fam, 24*time.Hour)
			return true, "spoofed_" + fam
		}
		return true, "official_" + fam
	}

	// 3. Official bot IP CIDR / cached FCrDNS match (catches Googlebot WRS / Bing / Yandex JS renderers using Chrome UA)
	if fam, matched := MatchAnyOfficialBotIP(ctx, ip); matched {
		return true, "official_ip_" + fam
	}

	// 4. Bot Shield honeypot 24h IP ban
	if IsIPBanned(ctx, ip) {
		return true, "shield_honeypot_banned"
	}

	// 5. Bot Shield previously flagged IP (fake bot, unsolved PoW, crawler rate-limited, stateless IP churn)
	if flagged, reason := IsShieldBotIP(ctx, ip); flagged {
		// Allow through only if user later solved PoW (which also clears shield:bot_ip, double-checked here)
		if strings.HasPrefix(reason, "pow_unsolved:") && VerifyShieldPassTokenWithUA(passCookie, ip, ua) {
			ClearShieldBotIP(ctx, ip)
		} else {
			return true, "shield_" + reason
		}
	}

	// 6. Valid UA-bound PoW pass cookie proves a real JS-capable interactive browser
	if VerifyShieldPassTokenWithUA(passCookie, ip, ua) {
		return false, ""
	}

	// 7. Bot Shield HTTP header & UA consistency checks (fossil Chrome <85, or BOTH Sec-Fetch & Accept-Language missing)
	s := GetBotShieldSetting(config.GetDB())
	if s != nil && s.Enabled {
		if m := chromeMajorRe.FindStringSubmatch(ua); len(m) == 2 {
			if maj, err := strconv.Atoi(m[1]); err == nil && maj > 0 && maj < 85 {
				return true, fmt.Sprintf("ancient_chrome_%d", maj)
			} else if err == nil && maj >= 100 && isHTTPS &&
				strings.TrimSpace(secFetchMode) == "" &&
				strings.TrimSpace(secFetchSite) == "" &&
				strings.TrimSpace(acceptLang) == "" {
				return true, "missing_browser_headers"
			}
		}
	}

	return false, ""
}

func allowRetroMark(key string) bool {
	now := time.Now()
	retroMarkMu.Lock()
	defer retroMarkMu.Unlock()
	if len(retroMarkDedup) > 2000 {
		for k, exp := range retroMarkDedup {
			if now.After(exp) {
				delete(retroMarkDedup, k)
			}
		}
	}
	if exp, ok := retroMarkDedup[key]; ok && now.Before(exp) {
		return false
	}
	retroMarkDedup[key] = now.Add(2 * time.Minute)
	return true
}

// RetroMarkAnalyticsBotByIPAsync asynchronously flags recent 24h sessions/events/logs from a caught bot IP
// as is_bot=1 so earlier hits before detection do not remain in Unique Visitors.
func RetroMarkAnalyticsBotByIPAsync(ip string) {
	ip = strings.TrimSpace(ip)
	if !isPublicShieldIP(ip) || !allowRetroMark("ip:"+ip) {
		return
	}
	go func() {
		select {
		case retroMarkSem <- struct{}{}:
		default:
			return
		}
		defer func() { <-retroMarkSem }()
		db := config.GetDB()
		if db == nil {
			return
		}
		since := time.Now().UTC().Add(-24 * time.Hour)
		_ = db.Exec(`UPDATE analytics_sessions SET is_bot = 1 WHERE ip_address = ? AND started_at >= ? AND is_bot = 0`, ip, since).Error
		_ = db.Exec(`UPDATE analytics_events e JOIN analytics_sessions s ON s.session_id = e.session_id SET e.is_bot = 1 WHERE s.ip_address = ? AND e.created_at >= ? AND e.is_bot = 0`, ip, since).Error
		_ = db.Exec(`UPDATE visitor_logs SET is_bot = 1, bot_name = IF(bot_name = '', 'shield-detected', bot_name) WHERE ip_address = ? AND created_at >= ? AND is_bot = 0`, ip, since).Error
	}()
}

// RetroMarkAnalyticsBotBySubnetAsync flags recent 6h zero-engagement single-PV Direct sessions
// from a confirmed IPv4 /24 + viewport headless crawler farm as is_bot=1.
func RetroMarkAnalyticsBotBySubnetAsync(subnet string, screenWidth int) {
	if screenWidth <= 0 {
		return
	}
	var prefix string
	if strings.HasSuffix(subnet, ".0/24") {
		prefix = strings.TrimSuffix(subnet, "0/24")
	} else if strings.HasSuffix(subnet, ".0.0/16") {
		prefix = strings.TrimSuffix(subnet, "0.0/16")
	} else {
		return
	}
	if !allowRetroMark(fmt.Sprintf("sub:%s:%d", prefix, screenWidth)) {
		return
	}
	go func() {
		select {
		case retroMarkSem <- struct{}{}:
		default:
			return
		}
		defer func() { <-retroMarkSem }()
		db := config.GetDB()
		if db == nil {
			return
		}
		since := time.Now().UTC().Add(-6 * time.Hour)
		likePattern := prefix + "%"
		_ = db.Exec(`UPDATE analytics_sessions s
			SET s.is_bot = 1
			WHERE s.ip_address LIKE ? AND s.screen_width = ? AND s.channel = 'Direct'
			  AND s.pageviews <= 1 AND s.events = 0 AND s.customer_id IS NULL
			  AND s.started_at >= ? AND s.is_bot = 0
			  AND NOT EXISTS (
			    SELECT 1 FROM analytics_events e
			    WHERE e.session_id = s.session_id AND (e.engaged_ms >= 2000 OR e.scroll_pct >= 15)
			  )`, likePattern, screenWidth, since).Error
		_ = db.Exec(`UPDATE analytics_events e
			JOIN analytics_sessions s ON s.session_id = e.session_id
			SET e.is_bot = 1
			WHERE s.ip_address LIKE ? AND s.is_bot = 1 AND e.created_at >= ? AND e.is_bot = 0`, likePattern, since).Error
	}()
}


// ------------------------------------------------------------------
// PoW Per-IP Status, Manual IP/Subnet Ban, Hotlist Sync & Analytics Helpers
// ------------------------------------------------------------------

func MarkPoWChallengedIP(ctx context.Context, ip string) {
	ip = strings.TrimSpace(ip)
	if !isPublicShieldIP(ip) {
		return
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return
	}
	c, cancel := context.WithTimeout(ctx, 150*time.Millisecond)
	defer cancel()
	_ = rdb.Set(c, shieldPoWChallengedPref+ip, "1", 2*time.Hour).Err()
}

func MarkPoWPassedIP(ctx context.Context, ip string, ttlMinutes int) {
	ip = strings.TrimSpace(ip)
	if !isPublicShieldIP(ip) {
		return
	}
	if ttlMinutes < 15 {
		ttlMinutes = 45
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return
	}
	c, cancel := context.WithTimeout(ctx, 150*time.Millisecond)
	defer cancel()
	pipe := rdb.Pipeline()
	pipe.Set(c, shieldPoWPassedPrefix+ip, "1", time.Duration(ttlMinutes)*time.Minute)
	pipe.Del(c, shieldPoWChallengedPref+ip)
	_, _ = pipe.Exec(c)
}

func GetIPPoWStatus(ctx context.Context, ip string) string {
	ip = strings.TrimSpace(ip)
	if !isPublicShieldIP(ip) {
		return "none"
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return "none"
	}
	c, cancel := context.WithTimeout(ctx, 150*time.Millisecond)
	defer cancel()
	vals, err := rdb.MGet(c, shieldPoWPassedPrefix+ip, shieldPoWChallengedPref+ip).Result()
	if err != nil || len(vals) < 2 {
		return "none"
	}
	if vals[0] != nil {
		return "passed"
	}
	if vals[1] != nil {
		return "challenged"
	}
	return "none"
}

// NormalizeBanTarget normalizes an IP or CIDR according to scope ("ip" | "subnet24" | "subnet16").
func NormalizeBanTarget(rawTarget, scope string) (string, error) {
	t := strings.TrimSpace(rawTarget)
	if t == "" {
		return "", errors.New("missing target IP or CIDR")
	}
	if strings.Contains(t, "/") {
		p, err := netip.ParsePrefix(t)
		if err != nil {
			return "", errors.New("invalid CIDR format")
		}
		masked := p.Masked()
		if masked.Addr().IsLoopback() || masked.Addr().IsPrivate() {
			return "", errors.New("cannot ban private or loopback network")
		}
		if masked.Addr().Is4() && masked.Bits() < 16 {
			return "", errors.New("IPv4 CIDR too broad (minimum /16)")
		}
		if masked.Addr().Is6() && masked.Bits() < 48 {
			return "", errors.New("IPv6 CIDR too broad (minimum /48)")
		}
		return masked.String(), nil
	}
	addr, err := netip.ParseAddr(t)
	if err != nil {
		return "", errors.New("invalid IP address")
	}
	if addr.IsLoopback() || addr.IsPrivate() || addr.IsUnspecified() {
		return "", errors.New("cannot ban private or loopback IP")
	}
	switch strings.ToLower(strings.TrimSpace(scope)) {
	case "subnet24", "/24", "24":
		if addr.Is4() {
			if p, err := addr.Prefix(24); err == nil {
				return p.Masked().String(), nil
			}
		} else if p, err := addr.Prefix(48); err == nil {
			return p.Masked().String(), nil
		}
	case "subnet16", "/16", "16":
		if addr.Is4() {
			if p, err := addr.Prefix(16); err == nil {
				return p.Masked().String(), nil
			}
		} else if p, err := addr.Prefix(48); err == nil {
			return p.Masked().String(), nil
		}
	}
	return addr.String(), nil
}

// BanTarget bans a single IP or /24 or /16 CIDR, synchronously cleans matching analytics UV rows,
// and flushes admin analytics caches so the UI reflects the ban immediately.
func BanTarget(ctx context.Context, rawTarget, scope, reason string, hours int) (string, int64, error) {
	norm, err := NormalizeBanTarget(rawTarget, scope)
	if err != nil {
		return "", 0, err
	}
	if hours < 1 {
		hours = 168 // 7 days default for manual admin ban
	}
	if hours > 8760 {
		hours = 8760
	}
	reason = strings.TrimSpace(reason)
	if reason == "" {
		reason = "manual_admin_ban"
	}
	rdb := config.GetRedis()
	if rdb != nil {
		c, cancel := context.WithTimeout(ctx, 400*time.Millisecond)
		meta := fmt.Sprintf("%s|%s", time.Now().UTC().Format(time.RFC3339), reason)
		pipe := rdb.Pipeline()
		pipe.Set(c, shieldBanPrefix+norm, meta, time.Duration(hours)*time.Hour)
		pipe.SAdd(c, shieldBanSetKey, norm)
		if !strings.Contains(norm, "/") {
			pipe.Set(c, shieldBotIPPrefix+norm, reason, time.Duration(hours)*time.Hour)
		}
		_, err = pipe.Exec(c)
		cancel()
		if err != nil {
			return "", 0, err
		}
	}

	RecordShieldEvent(ShieldEvent{
		Action: "manual_ban",
		IP:     norm,
		Path:   "/admin/analytics",
		Reason: reason,
	})

	// Synchronously purge matching analytics sessions/events from Unique Visitors
	var cleaned int64
	if db := config.GetDB(); db != nil {
		cleaned = RetroMarkAnalyticsBotByTarget(db, norm)
	}
	// Clear short-TTL admin analytics caches so realtime/overview refresh immediately
	_ = ClearRedisByPrefixes(ctx, "cache:admin:analytics:")
	return norm, cleaned, nil
}

// RetroMarkAnalyticsBotByTarget synchronously marks matching analytics_sessions, analytics_events,
// and recent visitor_logs for a banned IP, /24, or /16 target as is_bot=1.
func RetroMarkAnalyticsBotByTarget(db *gorm.DB, target string) int64 {
	if db == nil || target == "" {
		return 0
	}
	var likePattern string
	if strings.HasSuffix(target, ".0/24") {
		likePattern = strings.TrimSuffix(target, "0/24") + "%"
	} else if strings.HasSuffix(target, ".0.0/16") {
		likePattern = strings.TrimSuffix(target, "0.0/16") + "%"
	}

	var affected int64
	if likePattern != "" {
		res := db.Exec(`UPDATE analytics_sessions SET is_bot = 1 WHERE ip_address LIKE ? AND is_bot = 0`, likePattern)
		affected = res.RowsAffected
		_ = db.Exec(`UPDATE analytics_events e JOIN analytics_sessions s ON s.session_id = e.session_id SET e.is_bot = 1 WHERE s.ip_address LIKE ? AND e.is_bot = 0`, likePattern).Error
		_ = db.Exec(`UPDATE visitor_logs SET is_bot = 1, bot_name = IF(bot_name = '', 'manual-ban', bot_name) WHERE ip_address LIKE ? AND created_at >= ? AND is_bot = 0`, likePattern, time.Now().UTC().Add(-7*24*time.Hour)).Error
	} else if !strings.Contains(target, "/") {
		res := db.Exec(`UPDATE analytics_sessions SET is_bot = 1 WHERE ip_address = ? AND is_bot = 0`, target)
		affected = res.RowsAffected
		_ = db.Exec(`UPDATE analytics_events e JOIN analytics_sessions s ON s.session_id = e.session_id SET e.is_bot = 1 WHERE s.ip_address = ? AND e.is_bot = 0`, target).Error
		_ = db.Exec(`UPDATE visitor_logs SET is_bot = 1, bot_name = IF(bot_name = '', 'manual-ban', bot_name) WHERE ip_address = ? AND created_at >= ? AND is_bot = 0`, target, time.Now().UTC().Add(-7*24*time.Hour)).Error
	}
	return affected
}

func ListActivePoWSubnets(ctx context.Context) []string {
	out := make([]string, 0)
	rdb := config.GetRedis()
	if rdb == nil {
		return out
	}
	c, cancel := context.WithTimeout(ctx, 700*time.Millisecond)
	defer cancel()
	seen := make(map[string]struct{})
	if members, err := rdb.SMembers(c, shieldPoWSubnetSetKey).Result(); err == nil {
		for _, sub := range members {
			if n, err := rdb.Exists(c, shieldBotFarmSubPrefix+sub).Result(); err == nil && n > 0 {
				if _, ok := seen[sub]; !ok {
					seen[sub] = struct{}{}
					out = append(out, sub)
				}
			} else {
				_ = rdb.SRem(c, shieldPoWSubnetSetKey, sub).Err()
			}
		}
	}
	// Also discover any active shield:bot_farm_sub:* keys not yet in the set
	var cursor uint64
	for i := 0; i < 10; i++ {
		keys, next, err := rdb.Scan(c, cursor, shieldBotFarmSubPrefix+"*", 100).Result()
		if err != nil {
			break
		}
		for _, k := range keys {
			sub := strings.TrimPrefix(k, shieldBotFarmSubPrefix)
			if sub != "" {
				if _, ok := seen[sub]; !ok {
					seen[sub] = struct{}{}
					out = append(out, sub)
					_ = rdb.SAdd(c, shieldPoWSubnetSetKey, sub).Err()
				}
			}
		}
		cursor = next
		if cursor == 0 {
			break
		}
	}
	return out
}

// BannedLookupSet enables O(1) ban checks across a batch of analytics rows without N+1 Redis calls.
type BannedLookupSet struct {
	ips     map[string]struct{}
	subnets map[string]struct{}
}

func BuildBannedLookupSet(ctx context.Context) BannedLookupSet {
	set := BannedLookupSet{
		ips:     make(map[string]struct{}),
		subnets: make(map[string]struct{}),
	}
	for _, b := range ListBannedIPs(ctx) {
		if strings.Contains(b.IP, "/") {
			set.subnets[b.IP] = struct{}{}
		} else {
			set.ips[b.IP] = struct{}{}
		}
	}
	return set
}

func (b BannedLookupSet) Contains(ip string) bool {
	ip = strings.TrimSpace(ip)
	if ip == "" {
		return false
	}
	if _, ok := b.ips[ip]; ok {
		return true
	}
	if len(b.subnets) == 0 {
		return false
	}
	if sub24 := ipSubnetBucket(ip); sub24 != "" {
		if _, ok := b.subnets[sub24]; ok {
			return true
		}
	}
	if sub16 := ipSubnet16(ip); sub16 != "" {
		if _, ok := b.subnets[sub16]; ok {
			return true
		}
	}
	return false
}

type ShieldHotlist struct {
	Enabled          bool     `json:"enabled"`
	PoWEnabled       bool     `json:"pow_enabled"`
	PoWMode          string   `json:"pow_mode"`
	StrictCatalogPoW bool     `json:"strict_catalog_pow"`
	ForceGlobalPoW   bool     `json:"force_global_pow"`
	BannedIPs        []string `json:"banned_ips"`
	BannedSubnets    []string `json:"banned_subnets"`
	PoWSubnets       []string `json:"pow_subnets"`
}

func ResolvePoWMode(s *models.BotShieldSetting) string {
	if s == nil || !s.Enabled || !s.PoWEnabled {
		return "off"
	}
	if s.ForceGlobalPoW {
		return "global"
	}
	if s.StrictCatalogPoW {
		return "catalog"
	}
	return "risk"
}

func GetShieldHotlist(ctx context.Context, db *gorm.DB) ShieldHotlist {
	s := GetBotShieldSetting(db)
	mode := ResolvePoWMode(s)
	h := ShieldHotlist{
		Enabled:          s != nil && s.Enabled,
		PoWEnabled:       mode != "off",
		PoWMode:          mode,
		StrictCatalogPoW: mode == "catalog",
		ForceGlobalPoW:   mode == "global",
		BannedIPs:        make([]string, 0),
		BannedSubnets:    make([]string, 0),
		PoWSubnets:       make([]string, 0),
	}
	if !h.Enabled {
		return h
	}
	for _, b := range ListBannedIPs(ctx) {
		if strings.Contains(b.IP, "/") {
			if len(h.BannedSubnets) < 1500 {
				h.BannedSubnets = append(h.BannedSubnets, b.IP)
			}
		} else {
			if len(h.BannedIPs) < 2000 {
				h.BannedIPs = append(h.BannedIPs, b.IP)
			}
		}
	}
	if s.PoWEnabled {
		for _, sub := range ListActivePoWSubnets(ctx) {
			if len(h.PoWSubnets) < 1000 {
				h.PoWSubnets = append(h.PoWSubnets, sub)
			}
		}
	}
	return h
}


// CheckPublicAPIProductRate protects /api/v1/public/products JSON APIs from scrapers
// trying to bypass Next.js middleware PoW by hitting the Go API directly.
// Returns (statusCode, reason) where statusCode==0 means allowed.
func CheckPublicAPIProductRate(ctx context.Context, ip string) (int, string) {
	if !isPublicShieldIP(ip) {
		return 0, ""
	}
	// Already-flagged farm subnet or bot IP without a valid PoW pass cookie -> reject direct JSON scrape
	if isFarm, _ := IsBotFarmSubnet(ctx, ip); isFarm {
		return 403, "pow_required"
	}
	if flagged, reason := IsShieldBotIP(ctx, ip); flagged && !strings.HasPrefix(reason, "pow_unsolved:deep_page") {
		return 403, "pow_required"
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return 0, ""
	}
	minuteBucket := time.Now().UTC().Format("200601021504")
	sub24 := ipSubnetBucket(ip)
	ipKey := "shield:api_prod_ip:" + ip + ":" + minuteBucket
	subKey := "shield:api_prod_sub:" + sub24 + ":" + minuteBucket
	c, cancel := context.WithTimeout(ctx, 180*time.Millisecond)
	defer cancel()
	pipe := rdb.Pipeline()
	ipCmd := pipe.Incr(c, ipKey)
	pipe.Expire(c, ipKey, 90*time.Second)
	subCmd := pipe.Incr(c, subKey)
	pipe.Expire(c, subKey, 90*time.Second)
	_, err := pipe.Exec(c)
	if err != nil {
		return 0, ""
	}
	if ipCmd.Val() > 25 {
		MarkShieldBotIP(ctx, ip, "api_scrape_rate", 2*time.Hour)
		RecordShieldEvent(ShieldEvent{
			Action: "api_rate_429",
			IP:     ip,
			Path:   "/api/v1/public/products",
			Reason: fmt.Sprintf("ip_api_burst_%d_per_min", ipCmd.Val()),
		})
		return 429, "api_rate_pow"
	}
	if sub24 != "" && strings.HasSuffix(sub24, ".0/24") && subCmd.Val() > 50 {
		p2 := rdb.Pipeline()
		p2.Set(c, shieldBotFarmSubPrefix+sub24, "api_subnet_burst", 4*time.Hour)
		p2.SAdd(c, shieldPoWSubnetSetKey, sub24)
		_, _ = p2.Exec(c)
		RecordShieldEvent(ShieldEvent{
			Action: "api_rate_429",
			IP:     sub24,
			Path:   "/api/v1/public/products",
			Reason: fmt.Sprintf("subnet_api_burst_%d_per_min", subCmd.Val()),
		})
		return 429, "api_subnet_pow"
	}
	return 0, ""
}


// CheckSoftBotBurst prevents scrapers spoofing soft-allowed bots (e.g. DeepSeekBot/DoubaoBot)
// from hammer-dumping the catalog from a single IP (> limit req/min).
func CheckSoftBotBurst(ctx context.Context, ip string, limitPerMin int) bool {
	if !isPublicShieldIP(ip) || limitPerMin <= 0 {
		return false
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return false
	}
	key := "shield:softbot:" + ip + ":" + time.Now().UTC().Format("200601021504")
	c, cancel := context.WithTimeout(ctx, 150*time.Millisecond)
	defer cancel()
	cnt, err := rdb.Incr(c, key).Result()
	if err == nil && cnt == 1 {
		_ = rdb.Expire(c, key, 75*time.Second).Err()
	}
	return err == nil && int(cnt) > limitPerMin
}


// ------------------------------------------------------------------
// Smart Multi-Signal Anti-Bot: Interactive Verification, Strike Auto-Ban,
// and Cross-IP Fixed-Viewport Fingerprint Cluster Intelligence
// ------------------------------------------------------------------

var standardDesktopWidths = map[int]bool{
	800: true, 1024: true, 1080: true, 1097: true, 1152: true, 1200: true,
	1239: true, 1261: true, 1280: true, 1360: true, 1366: true, 1382: true,
	1400: true, 1440: true, 1470: true, 1504: true, 1512: true, 1536: true,
	1600: true, 1680: true, 1707: true, 1728: true, 1745: true, 1920: true,
	2048: true, 2057: true, 2194: true, 2240: true, 2304: true, 2560: true,
	2880: true, 3008: true, 3024: true, 3200: true, 3215: true, 3440: true,
	3840: true, 4096: true, 5120: true,
}

func IsNonStandardDesktopWidth(sw int) bool {
	return sw >= 850 && sw <= 4096 && !standardDesktopWidths[sw]
}

func IsMobilePhoneUA(ua string) bool {
	l := strings.ToLower(ua)
	if strings.Contains(l, "ipad") || strings.Contains(l, "tablet") {
		return false
	}
	return strings.Contains(l, "iphone") || strings.Contains(l, "ipod") || strings.Contains(l, "mobile")
}

func normalizeClusterLang(lang string) string {
	l := strings.ToLower(strings.TrimSpace(lang))
	if l == "" {
		return "unk"
	}
	if len(l) > 12 {
		l = l[:12]
	}
	return l
}

func buildFingerprintKeys(country string, sw, sh int, osName, lang string) (exactKey, widthOSKey, nonStdKey string) {
	cc := strings.ToUpper(strings.TrimSpace(country))
	if len(cc) != 2 {
		cc = "XX"
	}
	osClean := strings.TrimSpace(osName)
	if osClean == "" {
		osClean = "Other"
	}
	lg := normalizeClusterLang(lang)
	if sw <= 0 {
		return "", "", ""
	}
	if sh > 0 {
		exactKey = fmt.Sprintf("%s|%dx%d|%s|%s", cc, sw, sh, osClean, lg)
	}
	widthOSKey = fmt.Sprintf("%s|w%d|%s|%s", cc, sw, osClean, lg)
	if IsNonStandardDesktopWidth(sw) {
		nonStdKey = fmt.Sprintf("%s|ns%d|%s", cc, sw, lg)
	}
	return exactKey, widthOSKey, nonStdKey
}

type BotFingerprintClusterInfo struct {
	Key        string `json:"key"`
	Reason     string `json:"reason"`
	IPCount    int64  `json:"ip_count"`
	Sub16Count int64  `json:"sub16_count"`
	DetectedAt string `json:"detected_at"`
	TTLSeconds int64  `json:"ttl_seconds"`
}

// IssueInteractiveChallenge signs a short-lived one-time interactive human verification token bound to exact IP + UA.
func IssueInteractiveChallenge(ip, ua string) (nonce string, expiresAt int64, sig string) {
	b := make([]byte, 12)
	_, _ = rand.Read(b)
	nonce = hex.EncodeToString(b)
	expiresAt = time.Now().Unix() + 180
	ek := ipExactKey(ip)
	uh := uaFingerprint(ua)
	mac := hmac.New(sha256.New, shieldHMACKey())
	_, _ = fmt.Fprintf(mac, "iv1|%s|%s|%s|%d", ek, uh, nonce, expiresAt)
	sig = hex.EncodeToString(mac.Sum(nil)[:16])
	return nonce, expiresAt, sig
}

func VerifyInteractiveChallenge(ip, ua, nonce string, expiresAt int64, sig string) error {
	if strings.TrimSpace(nonce) == "" || strings.TrimSpace(sig) == "" {
		return errors.New("missing interactive challenge token")
	}
	if time.Now().Unix() > expiresAt {
		return errors.New("interactive challenge expired")
	}
	ek := ipExactKey(ip)
	uh := uaFingerprint(ua)
	mac := hmac.New(sha256.New, shieldHMACKey())
	_, _ = fmt.Fprintf(mac, "iv1|%s|%s|%s|%d", ek, uh, nonce, expiresAt)
	expected := hex.EncodeToString(mac.Sum(nil)[:16])
	if !hmac.Equal([]byte(expected), []byte(sig)) {
		return errors.New("invalid interactive signature")
	}
	return nil
}

// RecordPoWHeadlessStrike tracks hard automation/spoof PoW rejections and auto-bans repeat/deliberate spoofers.
func RecordPoWHeadlessStrike(ctx context.Context, ip, reason string) (banned bool) {
	ip = strings.TrimSpace(ip)
	if !isPublicShieldIP(ip) {
		return false
	}
	MarkShieldBotIP(ctx, ip, "pow_headless_"+reason, 24*time.Hour)
	RetroMarkAnalyticsBotByIPAsync(ip)

	rdb := config.GetRedis()
	var strikes int64 = 1
	if rdb != nil {
		c, cancel := context.WithTimeout(ctx, 200*time.Millisecond)
		pipe := rdb.Pipeline()
		sCmd := pipe.Incr(c, shieldPoWStrikesPrefix+ip)
		pipe.Expire(c, shieldPoWStrikesPrefix+ip, 30*time.Minute)
		if sub24 := ipSubnetBucket(ip); sub24 != "" {
			pipe.Set(c, shieldPoWSub24FailPrefix+sub24, reason, 1*time.Hour)
		}
		_, _ = pipe.Exec(c)
		cancel()
		if v, err := sCmd.Result(); err == nil && v > 0 {
			strikes = v
		}
	}

	isFarm, _ := IsBotFarmSubnet(ctx, ip)
	immediateSpoof := reason == "os_platform_mismatch" ||
		reason == "mobile_desktop_mismatch" ||
		reason == "automation_detected"
	if strikes >= 2 || immediateSpoof || isFarm {
		_ = BanIP(ctx, ip, "auto_pow_spoof:"+reason, 12)
		return true
	}
	return false
}

func HasRecentSub24PoWFail(ctx context.Context, ip string) bool {
	if !isPublicShieldIP(ip) {
		return false
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return false
	}
	sub24 := ipSubnetBucket(ip)
	if sub24 == "" {
		return false
	}
	c, cancel := context.WithTimeout(ctx, 120*time.Millisecond)
	defer cancel()
	n, err := rdb.Exists(c, shieldPoWSub24FailPrefix+sub24).Result()
	return err == nil && n > 0
}

// MarkHumanFingerprintCluster records that a genuine human (interactive PoW pass, logged-in customer,
// or trusted mouse/wheel/touch/key interaction) used this browser fingerprint, protecting it from false cluster flags.
func MarkHumanFingerprintCluster(ctx context.Context, country string, sw, sh int, osName, lang string) {
	rdb := config.GetRedis()
	if rdb == nil || sw <= 0 {
		return
	}
	exactKey, widthOSKey, nonStdKey := buildFingerprintKeys(country, sw, sh, osName, lang)
	c, cancel := context.WithTimeout(ctx, 180*time.Millisecond)
	defer cancel()
	pipe := rdb.Pipeline()
	for _, k := range []string{exactKey, widthOSKey, nonStdKey} {
		if k == "" {
			continue
		}
		pipe.Incr(c, shieldFPHumansPrefix+k)
		pipe.Expire(c, shieldFPHumansPrefix+k, 12*time.Hour)
	}
	_, _ = pipe.Exec(c)
}

func IsBotFingerprintCluster(ctx context.Context, country string, sw, sh int, osName, lang string) (bool, string) {
	rdb := config.GetRedis()
	if rdb == nil || sw <= 0 {
		return false, ""
	}
	exactKey, widthOSKey, nonStdKey := buildFingerprintKeys(country, sw, sh, osName, lang)
	var keys []string
	var rawKeys []string
	for _, k := range []string{exactKey, widthOSKey, nonStdKey} {
		if k != "" {
			keys = append(keys, shieldBotFPPrefix+k)
			rawKeys = append(rawKeys, k)
		}
	}
	if len(keys) == 0 {
		return false, ""
	}
	c, cancel := context.WithTimeout(ctx, 150*time.Millisecond)
	defer cancel()
	vals, err := rdb.MGet(c, keys...).Result()
	if err != nil {
		return false, ""
	}
	for i, v := range vals {
		if v != nil {
			return true, rawKeys[i]
		}
	}
	return false, ""
}

// TrackAndCheckCrossIPFingerprintCluster detects rotating residential-proxy / multi-/16 crawlers that share
// an identical (country, screen_width[xheight], os, language) fingerprint with zero verified human interactions.
func TrackAndCheckCrossIPFingerprintCluster(ctx context.Context, ip, country string, sw, sh int, osName, lang string, source string) (bool, string) {
	if !isPublicShieldIP(ip) || sw <= 0 {
		return false, ""
	}
	if hit, key := IsBotFingerprintCluster(ctx, country, sw, sh, osName, lang); hit {
		return true, "fp_cluster:" + key
	}

	rdb := config.GetRedis()
	if rdb == nil {
		return false, ""
	}
	exactKey, widthOSKey, nonStdKey := buildFingerprintKeys(country, sw, sh, osName, lang)
	sub16 := ipSubnet16(ip)
	if sub16 == "" {
		sub16 = ipSubnetBucket(ip)
	}
	if sub16 == "" {
		sub16 = ip
	}

	type candidate struct {
		key       string
		minIPs    int64
		minSub16s int64
		label     string
	}
	var cands []candidate
	if nonStdKey != "" {
		cands = append(cands, candidate{key: nonStdKey, minIPs: 3, minSub16s: 2, label: "nonstd_width_cluster"})
	}
	if exactKey != "" {
		minIPs, minSubs := int64(6), int64(3)
		if IsNonStandardDesktopWidth(sw) {
			minIPs, minSubs = 3, 2
		}
		cands = append(cands, candidate{key: exactKey, minIPs: minIPs, minSub16s: minSubs, label: "exact_fp_cluster"})
	} else if widthOSKey != "" {
		minIPs, minSubs := int64(7), int64(3)
		if IsNonStandardDesktopWidth(sw) {
			minIPs, minSubs = 3, 2
		}
		cands = append(cands, candidate{key: widthOSKey, minIPs: minIPs, minSub16s: minSubs, label: "width_os_cluster"})
	}
	if len(cands) == 0 {
		return false, ""
	}

	c, cancel := context.WithTimeout(ctx, 250*time.Millisecond)
	defer cancel()

	for _, cand := range cands {
		ipsKey := shieldFPIPsPrefix + cand.key
		subsKey := shieldFPSub16sPrefix + cand.key
		humKey := shieldFPHumansPrefix + cand.key

		pipe := rdb.Pipeline()
		pipe.SAdd(c, ipsKey, ip)
		pipe.Expire(c, ipsKey, 6*time.Hour)
		pipe.SAdd(c, subsKey, sub16)
		pipe.Expire(c, subsKey, 6*time.Hour)
		ipCntCmd := pipe.SCard(c, ipsKey)
		subCntCmd := pipe.SCard(c, subsKey)
		humCmd := pipe.Get(c, humKey)
		_, _ = pipe.Exec(c)

		ipCnt := ipCntCmd.Val()
		subCnt := subCntCmd.Val()
		humCnt, _ := humCmd.Int64()

		if ipCnt >= cand.minIPs && subCnt >= cand.minSub16s && humCnt == 0 {
			meta := BotFingerprintClusterInfo{
				Key:        cand.key,
				Reason:     fmt.Sprintf("%s (%s)", cand.label, source),
				IPCount:    ipCnt,
				Sub16Count: subCnt,
				DetectedAt: time.Now().UTC().Format(time.RFC3339),
			}
			rawMeta, _ := json.Marshal(meta)
			p2 := rdb.Pipeline()
			p2.Set(c, shieldBotFPPrefix+cand.key, string(rawMeta), 24*time.Hour)
			p2.SAdd(c, shieldBotFPSetKey, cand.key)
			if widthOSKey != "" && widthOSKey != cand.key {
				p2.Set(c, shieldBotFPPrefix+widthOSKey, string(rawMeta), 24*time.Hour)
				p2.SAdd(c, shieldBotFPSetKey, widthOSKey)
			}
			_, _ = p2.Exec(c)

			RecordShieldStat("fp_clusters_detected")
			RecordShieldEvent(ShieldEvent{
				Action: "fp_cluster_detected",
				IP:     ip,
				Path:   source,
				Reason: fmt.Sprintf("%s (%d IPs / %d /16s)", cand.key, ipCnt, subCnt),
			})
			RetroMarkAnalyticsBotByFingerprintAsync(country, sw, osName, lang)
			return true, "fp_cluster:" + cand.key
		}
	}

	return false, ""
}

// RetroMarkAnalyticsBotByFingerprintAsync flags recent 24h zero-event Direct single-PV sessions matching
// an auto-detected cross-IP fingerprint cluster as is_bot=1.
func RetroMarkAnalyticsBotByFingerprintAsync(country string, screenWidth int, osName, lang string) {
	cc := strings.ToUpper(strings.TrimSpace(country))
	if len(cc) != 2 || screenWidth <= 0 {
		return
	}
	dedupKey := fmt.Sprintf("fp:%s:%d:%s:%s", cc, screenWidth, osName, normalizeClusterLang(lang))
	if !allowRetroMark(dedupKey) {
		return
	}
	go func() {
		select {
		case retroMarkSem <- struct{}{}:
		default:
			return
		}
		defer func() { <-retroMarkSem }()
		db := config.GetDB()
		if db == nil {
			return
		}
		since := time.Now().UTC().Add(-24 * time.Hour)
		if IsNonStandardDesktopWidth(screenWidth) {
			_ = db.Exec(`UPDATE analytics_sessions
				SET is_bot = 1
				WHERE country_code = ? AND screen_width = ? AND LOWER(language) = ?
				  AND channel = 'Direct' AND pageviews <= 1 AND events = 0 AND customer_id IS NULL
				  AND started_at >= ? AND is_bot = 0`, cc, screenWidth, normalizeClusterLang(lang), since).Error
		} else if osName != "" {
			_ = db.Exec(`UPDATE analytics_sessions
				SET is_bot = 1
				WHERE country_code = ? AND screen_width = ? AND os = ? AND LOWER(language) = ?
				  AND channel = 'Direct' AND pageviews <= 1 AND events = 0 AND customer_id IS NULL
				  AND started_at >= ? AND is_bot = 0`, cc, screenWidth, osName, normalizeClusterLang(lang), since).Error
		}
		_ = db.Exec(`UPDATE analytics_events e
			JOIN analytics_sessions s ON s.session_id = e.session_id
			SET e.is_bot = 1
			WHERE s.country_code = ? AND s.screen_width = ? AND s.is_bot = 1 AND e.created_at >= ? AND e.is_bot = 0`, cc, screenWidth, since).Error
	}()
}

func ListBotFingerprintClusters(ctx context.Context) []BotFingerprintClusterInfo {
	out := make([]BotFingerprintClusterInfo, 0)
	rdb := config.GetRedis()
	if rdb == nil {
		return out
	}
	c, cancel := context.WithTimeout(ctx, 700*time.Millisecond)
	defer cancel()
	members, err := rdb.SMembers(c, shieldBotFPSetKey).Result()
	if err != nil {
		return out
	}
	for _, key := range members {
		val, err := rdb.Get(c, shieldBotFPPrefix+key).Result()
		if err != nil || val == "" {
			_ = rdb.SRem(c, shieldBotFPSetKey, key).Err()
			continue
		}
		ttl, _ := rdb.TTL(c, shieldBotFPPrefix+key).Result()
		var info BotFingerprintClusterInfo
		if err := json.Unmarshal([]byte(val), &info); err != nil {
			info = BotFingerprintClusterInfo{Key: key, Reason: val}
		}
		if info.Key == "" {
			info.Key = key
		}
		info.TTLSeconds = int64(ttl.Seconds())
		out = append(out, info)
	}
	return out
}

func ClearBotFingerprintCluster(ctx context.Context, key string) error {
	key = strings.TrimSpace(key)
	rdb := config.GetRedis()
	if rdb == nil || key == "" {
		return nil
	}
	c, cancel := context.WithTimeout(ctx, 300*time.Millisecond)
	defer cancel()
	pipe := rdb.Pipeline()
	pipe.Del(c, shieldBotFPPrefix+key)
	pipe.Del(c, shieldFPIPsPrefix+key)
	pipe.Del(c, shieldFPSub16sPrefix+key)
	pipe.SRem(c, shieldBotFPSetKey, key)
	_, err := pipe.Exec(c)
	return err
}

type PoWTelemetryInput struct {
	ScreenW          int
	ScreenH          int
	InnerW           int
	InnerH           int
	OuterW           int
	OuterH           int
	Fullscreen       bool
	TouchPoints      int
	PluginCount      int
	HasWindowChrome  bool
	Language         string
	LanguagesCount   int
	Timezone         string
	LocaleMismatch   bool
	HasExternalRef   bool
}

// EvaluatePoWInteractiveRisk decides whether a PoW submission should be escalated from silent auto-pass
// to a 1-click trusted human interaction check (zero false blocks for real humans, lethal to headless/stealth crawlers).
func EvaluatePoWInteractiveRisk(ctx context.Context, ip, country, ua, osName string, t PoWTelemetryInput) (bool, string) {
	// 1. Already flagged cross-IP bot fingerprint cluster
	if hit, key := IsBotFingerprintCluster(ctx, country, t.ScreenW, t.ScreenH, osName, t.Language); hit {
		return true, "cluster:" + key
	}

	// 2. Track Direct/no-external-ref PoW fingerprint across rotating /16 IPs
	if !t.HasExternalRef && t.ScreenW > 0 {
		if hit, reason := TrackAndCheckCrossIPFingerprintCluster(ctx, ip, country, t.ScreenW, t.ScreenH, osName, t.Language, "/shield/pow/verify"); hit {
			return true, reason
		}
	}

	isMob := IsMobilePhoneUA(ua)
	uaLower := strings.ToLower(ua)
	isDesktopChrome := !isMob && strings.Contains(uaLower, "chrome/") &&
		!strings.Contains(uaLower, "edg/") && !strings.Contains(uaLower, "opr/") && !strings.Contains(uaLower, "firefox/")

	// 3. Desktop headless zero-browser-UI height (outerHeight == innerHeight with no fullscreen)
	if !isMob && !t.Fullscreen && t.ScreenW >= 800 && t.OuterH > 0 && t.InnerH > 0 && t.OuterH == t.InnerH {
		return true, "headless_zero_chrome_ui"
	}

	// 4. Stripped headless desktop Chrome (no window.chrome or 0 built-in PDF plugins)
	if isDesktopChrome && (!t.HasWindowChrome || t.PluginCount == 0) {
		return true, "headless_chrome_runtime"
	}

	// 5. Empty navigator.languages or UA locale vs navigator.language contradiction (e.g. zh-cn UA + en-US runtime)
	if t.LanguagesCount == 0 {
		return true, "empty_navigator_languages"
	}
	if t.LocaleMismatch {
		return true, "ua_locale_mismatch"
	}

	// 6. CN IP + en-* browser language + non-standard fixed desktop width (e.g. 1800)
	cc := strings.ToUpper(strings.TrimSpace(country))
	lg := normalizeClusterLang(t.Language)
	if cc == "CN" && strings.HasPrefix(lg, "en") && IsNonStandardDesktopWidth(t.ScreenW) {
		return true, fmt.Sprintf("cn_en_nonstd_w%d", t.ScreenW)
	}

	// 7. Same /24 recently failed PoW with hard headless/spoof rejection
	if HasRecentSub24PoWFail(ctx, ip) {
		return true, "sub24_recent_pow_fail"
	}

	return false, ""
}


// ------------------------------------------------------------------
// Vibocnc-Aligned Silent PoW Integrity Engine (Zero Manual Captcha,
// Zero Accidental Single-IP Permanent Bans, 1x1 PNG Badge + Client-Hints
// + OS/GPU + Headless Geometry + Cross-IP Swarm & Aspect-Ratio Clusters)
// ------------------------------------------------------------------

const (
	shieldBadgePrefix   = "shield:badge:"
	shieldSwarmFPPrefix = "shield:fpc:"
	shieldRatioFPPrefix = "shield:rpc:"
)

func RecordPowBadgeHit(ctx context.Context, nonce string) {
	nonce = strings.TrimSpace(nonce)
	if nonce == "" {
		return
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return
	}
	c, cancel := context.WithTimeout(ctx, 150*time.Millisecond)
	defer cancel()
	_ = rdb.Set(c, shieldBadgePrefix+nonce, "1", 4*time.Minute).Err()
}

func HasPowBadgeHit(ctx context.Context, nonce string) bool {
	nonce = strings.TrimSpace(nonce)
	if nonce == "" {
		return false
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return true // fail-open if Redis unavailable
	}
	c, cancel := context.WithTimeout(ctx, 150*time.Millisecond)
	defer cancel()
	n, err := rdb.Exists(c, shieldBadgePrefix+nonce).Result()
	if err != nil {
		return true // fail-open on Redis blip
	}
	return n > 0
}

func IsSoftwareHeadlessGPU(gl, glVendor string) bool {
	gLow := strings.ToLower(strings.TrimSpace(gl))
	vLow := strings.ToLower(strings.TrimSpace(glVendor))
	if gLow != "" {
		for _, tok := range []string{
			"swiftshader", "llvmpipe", "softpipe", "subzero", "mesa offscreen",
			"mesa/x.org", "mesa dri", "brian paul", "microsoft basic render",
			"angle (google,", "angle (google ", "software rasterizer", "webgl disabled",
		} {
			if strings.Contains(gLow, tok) {
				return true
			}
		}
	}
	if vLow != "" && !IsRealHardwareGPU(gLow) {
		for _, tok := range []string{"brian paul", "mesa", "swiftshader", "llvmpipe", "google inc. (google)"} {
			if strings.Contains(vLow, tok) {
				return true
			}
		}
	}
	return false
}

func IsRealHardwareGPU(gl string) bool {
	low := strings.ToLower(strings.TrimSpace(gl))
	if low == "" || IsSoftwareHeadlessGPU(low, "") {
		return false
	}
	for _, tok := range []string{
		"intel", "nvidia", "geforce", "rtx", "gtx", "quadro",
		"amd", "radeon", "vega", "apple", "adreno", "mali",
		"powervr", "iris", "uhd", "arc", "direct3d", "d3d11", "metal",
	} {
		if strings.Contains(low, tok) {
			return true
		}
	}
	return false
}

func detectOSGPUMismatchVibo(ua, gl string) bool {
	gLow := strings.ToLower(strings.TrimSpace(gl))
	if gLow == "" {
		return false
	}
	uLow := strings.ToLower(ua)
	hasD3D := strings.Contains(gLow, "direct3d") || strings.Contains(gLow, "d3d11") || strings.Contains(gLow, "d3d9")
	hasAppleMetal := strings.Contains(gLow, "apple gpu") || strings.Contains(gLow, "apple m1") || strings.Contains(gLow, "apple m2") || strings.Contains(gLow, "apple m3") || strings.Contains(gLow, "apple m4") || strings.Contains(gLow, "angle (apple")
	isLinuxDesktop := strings.Contains(uLow, "x11; linux") && !strings.Contains(uLow, "android")
	isMacDesktop := (strings.Contains(uLow, "macintosh") || strings.Contains(uLow, "mac os x")) && !strings.Contains(uLow, "iphone") && !strings.Contains(uLow, "ipad")
	isWinDesktop := strings.Contains(uLow, "windows nt")
	if (isLinuxDesktop || isMacDesktop) && hasD3D {
		return true
	}
	if (isWinDesktop || isLinuxDesktop) && hasAppleMetal {
		return true
	}
	return false
}

func detectOSPlatformMismatchVibo(ua, secChPlatform, navPlatform string) bool {
	uLow := strings.ToLower(ua)
	chPlat := strings.ToLower(strings.Trim(strings.TrimSpace(secChPlatform), `"`))
	navPlat := strings.ToLower(strings.TrimSpace(navPlatform))

	uaIsWin := strings.Contains(uLow, "windows nt")
	uaIsMac := (strings.Contains(uLow, "macintosh") || strings.Contains(uLow, "mac os x")) && !strings.Contains(uLow, "iphone") && !strings.Contains(uLow, "ipad")
	uaIsLinuxDesktop := strings.Contains(uLow, "x11; linux") && !strings.Contains(uLow, "android")
	uaIsMobilePhone := (strings.Contains(uLow, "android") || strings.Contains(uLow, "iphone") || strings.Contains(uLow, "ipod")) && !strings.Contains(uLow, "ipad")

	if uaIsWin {
		if chPlat != "" && chPlat != "windows" && chPlat != "unknown" {
			return true
		}
		if navPlat != "" && (strings.HasPrefix(navPlat, "linux") || strings.HasPrefix(navPlat, "mac") || strings.Contains(navPlat, "iphone") || strings.Contains(navPlat, "android")) {
			return true
		}
	}
	if uaIsMac {
		if chPlat != "" && chPlat != "macos" && chPlat != "unknown" {
			return true
		}
		if navPlat != "" && (strings.HasPrefix(navPlat, "win") || strings.HasPrefix(navPlat, "linux")) {
			return true
		}
	}
	if uaIsLinuxDesktop {
		if chPlat != "" && chPlat != "linux" && chPlat != "chrome os" && chPlat != "unknown" {
			return true
		}
		if navPlat != "" && (strings.HasPrefix(navPlat, "win") || strings.HasPrefix(navPlat, "mac")) {
			return true
		}
	}
	if uaIsMobilePhone {
		if navPlat != "" && (strings.Contains(navPlat, "mac") || strings.Contains(navPlat, "win") || strings.Contains(navPlat, "x86_64") || strings.Contains(navPlat, "i686")) {
			return true
		}
	}
	return false
}

var secChVersionRe = regexp.MustCompile(`v="(\d+)"`)

func detectSecChUAMismatchVibo(ua, secChUA string) bool {
	if strings.TrimSpace(secChUA) == "" {
		return false
	}
	uaM := chromeMajorRe.FindStringSubmatch(ua)
	if len(uaM) < 2 {
		return false
	}
	uaVer, err1 := strconv.Atoi(uaM[1])
	if err1 != nil || uaVer < 90 {
		return false
	}
	matches := secChVersionRe.FindAllStringSubmatch(secChUA, -1)
	if len(matches) == 0 {
		return false
	}
	for _, m := range matches {
		if v, err := strconv.Atoi(m[1]); err == nil && v >= 90 {
			diff := uaVer - v
			if diff < 0 {
				diff = -diff
			}
			if diff <= 1 {
				return false
			}
		}
	}
	return true
}

type SilentPoWIntegrityInput struct {
	IP             string
	Country        string
	UA             string
	OSName         string
	Host           string
	Origin         string
	Referer        string
	SecFetchSite   string
	SecChUA        string
	SecChPlatform  string
	AcceptLanguage string
	Nonce          string
	ScreenW        int
	ScreenH        int
	AvailW         int
	AvailH         int
	InnerW         int
	InnerH         int
	OuterW         int
	OuterH         int
	DPR            float64
	Cores          int
	TouchPoints    int
	Plugins        int
	HasChromeObj   bool
	Language       string
	LanguagesCount int
	Timezone       string
	Platform       string
	WebGL          string
	WebGLVendor    string
	NotifTrap      int
	FinePointer    int
	ImgOk          int
	SolveMs        int
	HasExternalRef bool
	Webdriver      bool
	Headless       bool
	OuterZero      bool
	SoftWebGL      bool
}

// PowTelemetryEntry is stored in a capped 200-entry Redis ring buffer (shield:pow_telemetry)
// for live forensic auditing of PoW pass/reject telemetry & rotating-proxy swarms.
type PowTelemetryEntry struct {
	Timestamp     string `json:"ts"`
	IP            string `json:"ip"`
	Subnet        string `json:"subnet"`
	Passed        bool   `json:"ok"`
	Reason        string `json:"reason"`
	UA            string `json:"ua"`
	SecChUA       string `json:"sec_ch_ua,omitempty"`
	SecChPlatform string `json:"sec_ch_plat,omitempty"`
	Platform      string `json:"pf,omitempty"`
	Screen        string `json:"screen"`
	Avail         string `json:"avail"`
	Outer         string `json:"outer"`
	Inner         string `json:"inner"`
	DPR           int    `json:"dpr10"`
	Cores         int    `json:"hc"`
	TimeZone      string `json:"tz"`
	Plugins       int    `json:"pl"`
	FinePointer   int    `json:"fp"`
	NotifTrap     int    `json:"np"`
	HasChrome     bool   `json:"chr"`
	ImgClient     int    `json:"img_c"`
	ImgServer     bool   `json:"img_s"`
	ExtRef        bool   `json:"ext_ref"`
	SolveMs       int    `json:"ms"`
	WebGL         string `json:"gl"`
	WebGLVendor   string `json:"glv,omitempty"`
	FPSig         string `json:"fp_sig"`
	SwarmSubnets  int64  `json:"swarm_subs"`
	RatioSubnets  int64  `json:"ratio_subs"`
}

func truncateShieldStr(s string, max int) string {
	if len(s) <= max {
		return s
	}
	return s[:max]
}

func RecordPowTelemetry(ctx context.Context, entry PowTelemetryEntry) {
	rdb := config.GetRedis()
	if rdb == nil {
		return
	}
	raw, err := json.Marshal(entry)
	if err != nil {
		return
	}
	c, cancel := context.WithTimeout(ctx, 200*time.Millisecond)
	defer cancel()
	pipe := rdb.Pipeline()
	pipe.LPush(c, shieldPowTelemetryKey, raw)
	pipe.LTrim(c, shieldPowTelemetryKey, 0, 199)
	_, _ = pipe.Exec(c)
}

func GetRecentPowTelemetry(ctx context.Context, limit int) []PowTelemetryEntry {
	if limit <= 0 || limit > 200 {
		limit = 80
	}
	rdb := config.GetRedis()
	if rdb == nil {
		return nil
	}
	c, cancel := context.WithTimeout(ctx, 300*time.Millisecond)
	defer cancel()
	raws, err := rdb.LRange(c, shieldPowTelemetryKey, 0, int64(limit-1)).Result()
	if err != nil {
		return nil
	}
	out := make([]PowTelemetryEntry, 0, len(raws))
	for _, s := range raws {
		var e PowTelemetryEntry
		if json.Unmarshal([]byte(s), &e) == nil {
			out = append(out, e)
		}
	}
	return out
}

func trackPowSwarmVibo(ctx context.Context, ip, ua string, in SilentPoWIntegrityInput) (fpSig string, swarmSubs int64, ratioSubs int64) {
	dpr10 := int(in.DPR*10 + 0.5)
	if dpr10 <= 0 {
		dpr10 = 10
	}
	glNorm := strings.ToLower(strings.TrimSpace(in.WebGL))
	if len(glNorm) > 64 {
		glNorm = glNorm[:64]
	}
	tzNorm := strings.ToLower(strings.TrimSpace(in.Timezone))
	rawFP := fmt.Sprintf("%s|%dx%d|%dx%d|%dx%d|%dx%d|%d|%d|%s|%s|%d",
		uaFingerprint(ua), in.ScreenW, in.ScreenH, in.AvailW, in.AvailH, in.OuterW, in.OuterH, in.InnerW, in.InnerH, dpr10, in.Cores, glNorm, tzNorm, in.Plugins)
	s1 := sha256.Sum256([]byte(rawFP))
	fpSig = hex.EncodeToString(s1[:8])

	rawRatio := fmt.Sprintf("%s|%dx%d|%dx%d|%dx%d|%s",
		uaFingerprint(ua), in.ScreenW, in.ScreenH, in.AvailW, in.AvailH, in.OuterW, in.OuterH, glNorm)
	s2 := sha256.Sum256([]byte(rawRatio))
	ratioSig := hex.EncodeToString(s2[:8])

	rdb := config.GetRedis()
	if rdb == nil || !isPublicShieldIP(ip) {
		return fpSig, 1, 1
	}
	sub := ipSubnetBucket(ip)
	if sub == "" {
		sub = ip
	}
	c, cancel := context.WithTimeout(ctx, 180*time.Millisecond)
	defer cancel()
	fpKey := shieldSwarmFPPrefix + fpSig
	ratioKey := shieldRatioFPPrefix + ratioSig
	pipe := rdb.Pipeline()
	pipe.SAdd(c, fpKey, sub)
	pipe.Expire(c, fpKey, 4*time.Hour)
	fpCmd := pipe.SCard(c, fpKey)
	pipe.SAdd(c, ratioKey, sub)
	pipe.Expire(c, ratioKey, 4*time.Hour)
	ratioCmd := pipe.SCard(c, ratioKey)
	if _, err := pipe.Exec(c); err == nil {
		return fpSig, fpCmd.Val(), ratioCmd.Val()
	}
	return fpSig, 1, 1
}

// EvaluatePoWSilentIntegrity mirrors vibocnc's battle-tested 7-layer verification:
// real buyers (desktop, zoomed desktop, iPhone/Android) pass silently; script solvers,
// image-disabled Playwright, OS/GPU/Client-Hints spoofers, impossible window geometry,
// cloud headless farms, and rotating-proxy fingerprint swarms get clean 403 + X-Ray telemetry.
func EvaluatePoWSilentIntegrity(ctx context.Context, in SilentPoWIntegrityInput) (rejectReason string, entry PowTelemetryEntry) {
	badgeServerOK := HasPowBadgeHit(ctx, in.Nonce)
	fpSig, swarmSubs, ratioSubs := trackPowSwarmVibo(ctx, in.IP, in.UA, in)
	dpr10 := int(in.DPR*10 + 0.5)
	if dpr10 <= 0 {
		dpr10 = 10
	}
	entry = PowTelemetryEntry{
		Timestamp:     time.Now().UTC().Format(time.RFC3339),
		IP:            in.IP,
		Subnet:        ipSubnetBucket(in.IP),
		UA:            truncateShieldStr(in.UA, 180),
		SecChUA:       truncateShieldStr(in.SecChUA, 120),
		SecChPlatform: truncateShieldStr(in.SecChPlatform, 32),
		Platform:      truncateShieldStr(in.Platform, 32),
		Screen:        fmt.Sprintf("%dx%d", in.ScreenW, in.ScreenH),
		Avail:         fmt.Sprintf("%dx%d", in.AvailW, in.AvailH),
		Outer:         fmt.Sprintf("%dx%d", in.OuterW, in.OuterH),
		Inner:         fmt.Sprintf("%dx%d", in.InnerW, in.InnerH),
		DPR:           dpr10,
		Cores:         in.Cores,
		TimeZone:      truncateShieldStr(in.Timezone, 48),
		Plugins:       in.Plugins,
		FinePointer:   in.FinePointer,
		NotifTrap:     in.NotifTrap,
		HasChrome:     in.HasChromeObj,
		ImgClient:     in.ImgOk,
		ImgServer:     badgeServerOK,
		ExtRef:        in.HasExternalRef,
		SolveMs:       in.SolveMs,
		WebGL:         truncateShieldStr(in.WebGL, 96),
		WebGLVendor:   truncateShieldStr(in.WebGLVendor, 64),
		FPSig:         fpSig,
		SwarmSubnets:  swarmSubs,
		RatioSubnets:  ratioSubs,
	}

	secSite := strings.ToLower(strings.TrimSpace(in.SecFetchSite))
	origin := strings.ToLower(strings.TrimSpace(in.Origin))
	ref := strings.ToLower(strings.TrimSpace(in.Referer))
	host := strings.ToLower(strings.TrimSpace(in.Host))
	sameHostOrigin := host != "" && (strings.HasPrefix(origin, "https://"+host) || strings.HasPrefix(origin, "http://"+host) || strings.HasPrefix(ref, "https://"+host+"/") || strings.HasPrefix(ref, "http://"+host+"/"))
	sameOriginHeader := secSite == "same-origin" || (secSite == "" && sameHostOrigin)

	isMob := IsMobilePhoneUA(in.UA)
	isDesktop := in.ScreenW >= 800 && !isMob
	uLow := strings.ToLower(in.UA)
	isChromeDesktop := isDesktop && strings.Contains(uLow, "chrome/") && !strings.Contains(uLow, "firefox") && !strings.Contains(uLow, "edg/") && !strings.Contains(uLow, "opr/")
	isLinuxDesktop := isDesktop && strings.Contains(uLow, "x11; linux") && !strings.Contains(uLow, "android")
	isCloudFarm := IsConfirmedHeadlessFarmIP(in.IP)
	hasRealGPU := IsRealHardwareGPU(in.WebGL)
	tzLow := strings.ToLower(strings.TrimSpace(in.Timezone))

	noTaskbar := isDesktop && in.AvailH > 0 && in.AvailW > 0 && in.AvailH == in.ScreenH && in.AvailW == in.ScreenW
	noBrowserChrome := isDesktop && in.OuterH > 0 && in.InnerH > 0 && in.OuterH == in.InnerH && in.OuterW == in.InnerW
	impossibleGeom := isDesktop &&
		((in.ScreenH > 0 && in.OuterH > in.ScreenH+48 && in.InnerH > in.ScreenH) ||
			(in.OuterW > 0 && in.OuterH > 0 && in.InnerW > in.OuterW+64 && in.InnerH > in.OuterH+64 && !hasRealGPU))
	impossibleFloatingChrome := isDesktop && in.OuterH > 0 && in.InnerH > 0 &&
		in.OuterH == in.InnerH &&
		((in.ScreenW > 0 && in.OuterW > 0 && in.OuterW < in.ScreenW-24) ||
			(in.ScreenH > 0 && in.OuterH < in.ScreenH-24))

	mobileDesktopMismatch := false
	if isMob && in.ScreenW > 0 {
		minDim := in.ScreenW
		if in.ScreenH > 0 && in.ScreenH < minDim {
			minDim = in.ScreenH
		}
		if (in.ScreenW >= 1024 && minDim >= 600) || (in.TouchPoints == 0 && in.ScreenW >= 800) {
			mobileDesktopMismatch = true
		}
	}

	switch {
	case !sameOriginHeader || strings.TrimSpace(in.AcceptLanguage) == "":
		rejectReason = "pow_non_browser_origin"
	case in.ScreenW < 240 || in.ScreenH < 240:
		rejectReason = "pow_missing_or_zero_viewport"
	case isDesktop && in.OuterW < 240:
		rejectReason = "pow_zero_outer_width"
	case isDesktop && in.OuterW > in.ScreenW+128:
		rejectReason = "pow_inconsistent_viewport"
	case in.Webdriver || in.Headless || strings.Contains(strings.ToLower(in.SecChUA), "headlesschrome"):
		rejectReason = "pow_headless_webdriver"
	case in.SoftWebGL || IsSoftwareHeadlessGPU(in.WebGL, in.WebGLVendor):
		rejectReason = "pow_software_gpu"
	case in.OuterZero:
		rejectReason = "pow_zero_outer"
	case detectOSPlatformMismatchVibo(in.UA, in.SecChPlatform, in.Platform):
		rejectReason = "pow_os_platform_mismatch"
	case detectOSGPUMismatchVibo(in.UA, in.WebGL):
		rejectReason = "pow_os_gpu_mismatch"
	case detectSecChUAMismatchVibo(in.UA, in.SecChUA):
		rejectReason = "pow_sec_ch_ua_mismatch"
	case mobileDesktopMismatch:
		rejectReason = "pow_mobile_desktop_mismatch"
	case impossibleGeom:
		rejectReason = "pow_impossible_window_geometry"
	case impossibleFloatingChrome:
		rejectReason = "pow_impossible_floating_chrome"
	case in.NotifTrap == 1:
		rejectReason = "pow_notification_headless_trap"
	case isChromeDesktop && !in.HasChromeObj && (in.AvailH > 0 || in.InnerH > 0):
		rejectReason = "pow_chrome_missing_object"
	case !badgeServerOK:
		rejectReason = "pow_images_disabled"
	case IsOddRandomizedDesktopWidth(in.ScreenW) && !hasRealGPU:
		rejectReason = "pow_odd_random_viewport"
	case isCloudFarm && isDesktop && (noBrowserChrome || noTaskbar || !hasRealGPU || in.Plugins == 0 || in.FinePointer == 0):
		rejectReason = "pow_cloud_headless_browser"
	case noTaskbar && noBrowserChrome && (isLinuxDesktop || !hasRealGPU || in.Plugins == 0 || in.FinePointer == 0 || tzLow == "utc" || tzLow == "etc/utc" || (strings.TrimSpace(in.SecChUA) == "" && isChromeDesktop) || swarmSubs >= 3):
		rejectReason = "pow_headless_zero_chrome"
	case !in.HasExternalRef && isDesktop:
		if hit, key := IsBotFingerprintCluster(ctx, in.Country, in.ScreenW, in.ScreenH, in.OSName, in.Language); hit {
			rejectReason = "pow_fp_cluster_" + key
		} else if hit, reason := TrackAndCheckCrossIPFingerprintCluster(ctx, in.IP, in.Country, in.ScreenW, in.ScreenH, in.OSName, in.Language, "/shield/pow/verify"); hit {
			rejectReason = "pow_" + reason
		} else if swarmSubs >= 6 {
			rejectReason = fmt.Sprintf("pow_fingerprint_swarm_%d", swarmSubs)
		} else if ratioSubs >= 10 && (!hasRealGPU || noTaskbar || noBrowserChrome || in.ImgOk == 0 || isLinuxDesktop || swarmSubs >= 4) {
			rejectReason = fmt.Sprintf("pow_ratio_swarm_%d", ratioSubs)
		} else if ratioSubs >= 14 {
			rejectReason = fmt.Sprintf("pow_ratio_swarm_hard_%d", ratioSubs)
		}
	}

	entry.Passed = rejectReason == ""
	entry.Reason = rejectReason
	if entry.Passed {
		entry.Reason = "passed"
	}
	return rejectReason, entry
}
