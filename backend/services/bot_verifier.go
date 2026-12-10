package services

import (
	"context"
	"encoding/json"
	"io"
	"log"
	"net"
	"net/http"
	"net/netip"
	"strings"
	"sync"
	"time"

	"fanuc-backend/config"
)

type botCIDRFeed struct {
	Family string
	URL    string
}

var officialBotFeeds = []botCIDRFeed{
	{Family: "google", URL: "https://developers.google.com/static/search/apis/ipranges/googlebot.json"},
	{Family: "google", URL: "https://developers.google.com/static/search/apis/ipranges/special-crawlers.json"},
	{Family: "google", URL: "https://developers.google.com/static/search/apis/ipranges/user-triggered-fetchers.json"},
	{Family: "bing", URL: "https://www.bing.com/toolbox/bingbot.json"},
	{Family: "apple", URL: "https://search.developer.apple.com/applebot.json"},
	{Family: "openai", URL: "https://openai.com/gptbot.json"},
	{Family: "openai", URL: "https://openai.com/searchbot.json"},
	{Family: "openai", URL: "https://openai.com/chatgpt-user.json"},
	{Family: "perplexity", URL: "https://www.perplexity.ai/perplexitybot.json"},
	{Family: "perplexity", URL: "https://www.perplexity.ai/perplexity-user.json"},
}

var botPTRSuffixes = map[string][]string{
	"google":     {".googlebot.com", ".google.com", ".googleusercontent.com"},
	"bing":       {".search.msn.com"},
	"apple":      {".applebot.apple.com"},
	"baidu":      {".crawl.baidu.com", ".crawl.baidu.jp"},
	"yandex":     {".yandex.ru", ".yandex.net", ".yandex.com"},
	"duckduckgo": {".duckduckgo.com"},
	"amazon":     {".crawl.amazonbot.amazon"},
}

var staticOfficialBotCIDRs = map[string][]string{
	"meta": {
		"2a03:2880::/32",
		"31.13.24.0/21", "31.13.64.0/18", "57.141.0.0/16", "57.144.0.0/14",
		"66.220.144.0/20", "69.63.176.0/20", "69.171.224.0/19",
		"157.240.0.0/16", "173.252.64.0/18", "185.60.216.0/22",
	},
	"cloudflare_ai": {
		"104.28.0.0/16", "172.64.0.0/13", "173.245.48.0/20",
		"103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22",
		"141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20",
		"188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17",
		"162.158.0.0/15", "104.16.0.0/13", "104.24.0.0/14", "131.0.72.0/22",
		"2400:cb00::/32", "2606:4700::/32", "2803:f800::/32",
		"2405:b500::/32", "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32",
	},
	"duckduckgo": {
		"20.191.45.212/32", "40.88.21.235/32", "40.76.173.151/32", "40.76.163.7/32",
		"20.185.79.47/32", "52.142.26.175/32", "20.185.79.15/32", "52.142.24.149/32",
		"40.76.162.208/32", "40.76.163.23/32", "40.76.162.191/32", "40.76.162.247/32",
		"52.143.133.195/32", "20.193.45.20/32", "40.76.163.23/32", "40.76.173.151/32",
	},
}

var staticOfficialBotPrefixes map[string][]netip.Prefix

func init() {
	staticOfficialBotPrefixes = make(map[string][]netip.Prefix, len(staticOfficialBotCIDRs))
	for fam, list := range staticOfficialBotCIDRs {
		for _, cidr := range list {
			if p, err := netip.ParsePrefix(cidr); err == nil {
				staticOfficialBotPrefixes[fam] = append(staticOfficialBotPrefixes[fam], p)
			}
		}
	}
}

const botCIDRRedisKey = "bot_verifier:cidrs:v1"

type botCIDRSnapshot struct {
	UpdatedAt time.Time           `json:"updated_at"`
	Families  map[string][]string `json:"families"`
}

var botVerifierState = struct {
	sync.RWMutex
	prefixes   map[string][]netip.Prefix
	rawCounts  map[string]int
	lastSyncAt time.Time
	lastError  string
}{
	prefixes:  make(map[string][]netip.Prefix),
	rawCounts: make(map[string]int),
}

type fcrdnsCacheEntry struct {
	verified bool
	expires  time.Time
}

var fcrdnsMemCache = struct {
	sync.Mutex
	items map[string]fcrdnsCacheEntry
}{items: make(map[string]fcrdnsCacheEntry)}

type verifiedIPEntry struct {
	family  string
	expires time.Time
}

var verifiedIPMemCache = struct {
	sync.RWMutex
	items map[string]verifiedIPEntry
}{items: make(map[string]verifiedIPEntry)}

var botFeedHTTPClient = &http.Client{Timeout: 8 * time.Second}

// DetectClaimedBotFamily inspects User-Agent and returns (family, strictVerifiable).
// Families with official CIDR feeds or deterministic FCrDNS suffixes return strictVerifiable=true.
func DetectClaimedBotFamily(ua string) (string, bool) {
	u := strings.ToLower(strings.TrimSpace(ua))
	if u == "" {
		return "", false
	}
	switch {
	case strings.Contains(u, "googlebot") ||
		strings.Contains(u, "google-inspectiontool") ||
		strings.Contains(u, "storebot-google") ||
		strings.Contains(u, "googleother") ||
		strings.Contains(u, "google-extended") ||
		strings.Contains(u, "google-cloudvertexbot") ||
		strings.Contains(u, "adsbot-google"):
		return "google", true
	case strings.Contains(u, "bingbot") || strings.Contains(u, "adidxbot") || strings.Contains(u, "msnbot"):
		return "bing", true
	case strings.Contains(u, "applebot"):
		return "apple", true
	case strings.Contains(u, "gptbot") || strings.Contains(u, "oai-searchbot") || strings.Contains(u, "chatgpt-user"):
		return "openai", true
	case strings.Contains(u, "perplexitybot") || strings.Contains(u, "perplexity-user"):
		return "perplexity", true
	case strings.Contains(u, "baiduspider"):
		return "baidu", true
	case strings.Contains(u, "erniebot") || strings.Contains(u, "baidu-yunguance"):
		return "baidu", false
	case strings.Contains(u, "yandexbot") || strings.Contains(u, "yandeximages") || strings.Contains(u, "yandexmobilebot") || strings.Contains(u, "yandexrenderingbot"):
		return "yandex", true
	case strings.Contains(u, "duckduckbot"):
		return "duckduckgo", true
	case strings.Contains(u, "duckassistbot"):
		return "duckduckgo", false
	// Chinese AI & Search crawlers (soft-allow for dynamic cloud egress IPs -> 200 OK for GEO/SEO, still is_bot=1 in Analytics)
	case strings.Contains(u, "bytespider") || strings.Contains(u, "bytedance") || strings.Contains(u, "doubao") || strings.Contains(u, "tiktokspider") || strings.Contains(u, "toutiaospider") || strings.Contains(u, "coze"):
		return "doubao", false
	case strings.Contains(u, "deepseek"):
		return "deepseek", false
	case strings.Contains(u, "kimi") || strings.Contains(u, "moonshot"):
		return "kimi", false
	case strings.Contains(u, "qwen") || strings.Contains(u, "tongyi") || strings.Contains(u, "yisouspider") || strings.Contains(u, "quarkbot") || strings.Contains(u, "shenma"):
		return "qwen", false
	case strings.Contains(u, "yuanbao") || strings.Contains(u, "hunyuan") || strings.Contains(u, "sogou") || strings.Contains(u, "tencentbot") || strings.Contains(u, "wechat"):
		return "yuanbao", false
	case strings.Contains(u, "chatglm") || strings.Contains(u, "zhipu") || strings.Contains(u, "glm-bot"):
		return "zhipu", false
	case strings.Contains(u, "petalbot") || strings.Contains(u, "petalsearch") || strings.Contains(u, "pangubot"):
		return "huawei", false
	case strings.Contains(u, "360spider") || strings.Contains(u, "haosouspider") || strings.Contains(u, "namiai") ||
		strings.Contains(u, "metaso") || strings.Contains(u, "minimax") || strings.Contains(u, "hailuo") ||
		strings.Contains(u, "stepbot") || strings.Contains(u, "stepfun") || strings.Contains(u, "sparkbot") ||
		strings.Contains(u, "iflytek") || strings.Contains(u, "youdaobot"):
		return "cn_ai", false
	// Global AI & Ecosystem crawlers (soft-allow to maximize GEO citations)
	case strings.Contains(u, "claudebot") || strings.Contains(u, "anthropic-ai") || strings.Contains(u, "claude-web") || strings.Contains(u, "claude-user") || strings.Contains(u, "claude-searchbot"):
		return "anthropic", false
	case strings.Contains(u, "meta-webindexer") || strings.Contains(u, "meta-externalagent") || strings.Contains(u, "meta-externalfetcher") || strings.Contains(u, "facebookbot") || strings.Contains(u, "facebookexternalhit"):
		return "meta", true
	case strings.Contains(u, "amazonbot"):
		return "amazon", true
	case strings.Contains(u, "cloudflare-ai-search") || strings.Contains(u, "cloudflare-autorag"):
		return "cloudflare_ai", true
	case strings.Contains(u, "cohere-ai") || strings.Contains(u, "youbot") || strings.Contains(u, "mistralai") || strings.Contains(u, "diffbot") || strings.Contains(u, "twitterbot") || strings.Contains(u, "linkedinbot") || strings.Contains(u, "telegrambot") || strings.Contains(u, "whatsapp") || strings.Contains(u, "slackbot"):
		return "intl_ai", false
	default:
		return "", false
	}
}

func loadBotCIDRsFromRedis() {
	rdb := config.GetRedis()
	if rdb == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	raw, err := rdb.Get(ctx, botCIDRRedisKey).Bytes()
	if err != nil || len(raw) == 0 {
		return
	}
	var snap botCIDRSnapshot
	if err := json.Unmarshal(raw, &snap); err != nil {
		return
	}
	parsed := make(map[string][]netip.Prefix, len(snap.Families))
	counts := make(map[string]int, len(snap.Families))
	for fam, list := range snap.Families {
		for _, cidr := range list {
			if p, err := netip.ParsePrefix(cidr); err == nil {
				parsed[fam] = append(parsed[fam], p)
			}
		}
		counts[fam] = len(parsed[fam])
	}
	if len(parsed) == 0 {
		return
	}
	botVerifierState.Lock()
	botVerifierState.prefixes = parsed
	botVerifierState.rawCounts = counts
	botVerifierState.lastSyncAt = snap.UpdatedAt
	botVerifierState.Unlock()
}

// SyncOfficialBotCIDRs fetches official search/AI bot IP JSON feeds gently (sequentially)
// and updates memory + Redis. Never wipes previously valid CIDRs on transient network errors.
func SyncOfficialBotCIDRs(ctx context.Context) map[string]int {
	collected := make(map[string][]string)
	seenPerFam := make(map[string]map[string]struct{})
	var errs []string

	for _, feed := range officialBotFeeds {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, feed.URL, nil)
		if err != nil {
			errs = append(errs, feed.Family+": "+err.Error())
			continue
		}
		req.Header.Set("User-Agent", "VcocncBotVerifier/1.0 (+https://www.vcocncspare.com)")
		resp, err := botFeedHTTPClient.Do(req)
		if err != nil {
			errs = append(errs, feed.Family+": "+err.Error())
			continue
		}
		body, readErr := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
		_ = resp.Body.Close()
		if readErr != nil || resp.StatusCode != http.StatusOK {
			errs = append(errs, feed.Family+": http "+resp.Status)
			continue
		}
		var doc struct {
			Prefixes []struct {
				IPv4Prefix string `json:"ipv4Prefix"`
				IPv6Prefix string `json:"ipv6Prefix"`
			} `json:"prefixes"`
		}
		if err := json.Unmarshal(body, &doc); err != nil {
			errs = append(errs, feed.Family+": json parse error")
			continue
		}
		if seenPerFam[feed.Family] == nil {
			seenPerFam[feed.Family] = make(map[string]struct{})
		}
		for _, item := range doc.Prefixes {
			for _, raw := range []string{strings.TrimSpace(item.IPv4Prefix), strings.TrimSpace(item.IPv6Prefix)} {
				if raw == "" {
					continue
				}
				if _, err := netip.ParsePrefix(raw); err != nil {
					continue
				}
				if _, dup := seenPerFam[feed.Family][raw]; dup {
					continue
				}
				seenPerFam[feed.Family][raw] = struct{}{}
				collected[feed.Family] = append(collected[feed.Family], raw)
			}
		}
	}

	now := time.Now().UTC()
	botVerifierState.Lock()
	for fam, list := range collected {
		if len(list) == 0 {
			continue // fail-safe: never overwrite with empty list
		}
		parsed := make([]netip.Prefix, 0, len(list))
		for _, cidr := range list {
			if p, err := netip.ParsePrefix(cidr); err == nil {
				parsed = append(parsed, p)
			}
		}
		if len(parsed) > 0 {
			botVerifierState.prefixes[fam] = parsed
			botVerifierState.rawCounts[fam] = len(parsed)
		}
	}
	if len(collected) > 0 {
		botVerifierState.lastSyncAt = now
	}
	if len(errs) > 0 {
		botVerifierState.lastError = strings.Join(errs, "; ")
	} else {
		botVerifierState.lastError = ""
	}
	// Prepare snapshot for Redis
	snap := botCIDRSnapshot{
		UpdatedAt: botVerifierState.lastSyncAt,
		Families:  make(map[string][]string, len(botVerifierState.prefixes)),
	}
	countsCopy := make(map[string]int, len(botVerifierState.rawCounts))
	for fam, prefList := range botVerifierState.prefixes {
		countsCopy[fam] = len(prefList)
		strs := make([]string, 0, len(prefList))
		for _, p := range prefList {
			strs = append(strs, p.String())
		}
		snap.Families[fam] = strs
	}
	botVerifierState.Unlock()

	if rdb := config.GetRedis(); rdb != nil && len(snap.Families) > 0 {
		if b, err := json.Marshal(snap); err == nil {
			rctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			_ = rdb.Set(rctx, botCIDRRedisKey, b, 48*time.Hour).Err()
			cancel()
		}
	}
	log.Printf("bot_verifier: synced official CIDRs: %v", countsCopy)
	return countsCopy
}

func StartBotVerifierScheduler() {
	loadBotCIDRsFromRedis()
	go func() {
		// Initial gentle sync 3 seconds after boot so startup is instantaneous
		time.Sleep(3 * time.Second)
		ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
		SyncOfficialBotCIDRs(ctx)
		cancel()

		ticker := time.NewTicker(6 * time.Hour)
		defer ticker.Stop()
		for range ticker.C {
			c2, cancel2 := context.WithTimeout(context.Background(), 45*time.Second)
			SyncOfficialBotCIDRs(c2)
			cancel2()
		}
	}()
}

type BotVerifierStatus struct {
	LastSyncAt   *time.Time     `json:"last_sync_at"`
	PrefixCounts map[string]int `json:"prefix_counts"`
	TotalCIDRs   int            `json:"total_cidrs"`
	LastError    string         `json:"last_error,omitempty"`
}

func GetBotVerifierStatus() BotVerifierStatus {
	botVerifierState.RLock()
	defer botVerifierState.RUnlock()
	counts := make(map[string]int, len(botVerifierState.rawCounts))
	total := 0
	for k, v := range botVerifierState.rawCounts {
		counts[k] = v
		total += v
	}
	var ts *time.Time
	if !botVerifierState.lastSyncAt.IsZero() {
		t := botVerifierState.lastSyncAt
		ts = &t
	}
	return BotVerifierStatus{
		LastSyncAt:   ts,
		PrefixCounts: counts,
		TotalCIDRs:   total,
		LastError:    botVerifierState.lastError,
	}
}

func matchOfficialCIDR(family string, addr netip.Addr) (matched bool, hasFeed bool) {
	if slist := staticOfficialBotPrefixes[family]; len(slist) > 0 {
		hasFeed = true
		for _, p := range slist {
			if p.Contains(addr) {
				return true, true
			}
		}
	}
	botVerifierState.RLock()
	list := botVerifierState.prefixes[family]
	botVerifierState.RUnlock()
	if len(list) > 0 {
		hasFeed = true
		for _, p := range list {
			if p.Contains(addr) {
				return true, true
			}
		}
	}
	return false, hasFeed
}

func verifyFCrDNS(ctx context.Context, family, ipStr string) (verified bool, resolved bool) {
	suffixes := botPTRSuffixes[family]
	if len(suffixes) == 0 {
		return false, false
	}
	cacheKey := family + "|" + ipStr
	now := time.Now()

	// 1. In-memory micro-cache
	fcrdnsMemCache.Lock()
	if len(fcrdnsMemCache.items) > 4000 {
		for k, v := range fcrdnsMemCache.items {
			if now.After(v.expires) {
				delete(fcrdnsMemCache.items, k)
			}
		}
	}
	if ent, ok := fcrdnsMemCache.items[cacheKey]; ok && now.Before(ent.expires) {
		fcrdnsMemCache.Unlock()
		return ent.verified, true
	}
	fcrdnsMemCache.Unlock()

	// 2. Redis 24h cache
	redisKey := "bot_verifier:fcrdns:" + family + ":" + ipStr
	if rdb := config.GetRedis(); rdb != nil {
		rctx, rcancel := context.WithTimeout(ctx, 150*time.Millisecond)
		val, err := rdb.Get(rctx, redisKey).Result()
		rcancel()
		if err == nil && (val == "1" || val == "0") {
			ok := val == "1"
			fcrdnsMemCache.Lock()
			fcrdnsMemCache.items[cacheKey] = fcrdnsCacheEntry{verified: ok, expires: now.Add(10 * time.Minute)}
			fcrdnsMemCache.Unlock()
			return ok, true
		}
	}

	// 3. Live FCrDNS (reverse PTR -> suffix check -> forward A/AAAA check) with strict 1.5s timeout
	dctx, dcancel := context.WithTimeout(ctx, 1500*time.Millisecond)
	defer dcancel()
	resolver := &net.Resolver{}
	names, err := resolver.LookupAddr(dctx, ipStr)
	if err != nil {
		// Distinguish DNS timeout vs authoritative NXDOMAIN
		if ne, ok := err.(net.Error); ok && ne.Timeout() {
			return false, false // fail-open on timeout
		}
		storeFCrDNSCache(cacheKey, redisKey, false)
		return false, true
	}

	okMatch := false
	for _, rawHost := range names {
		host := strings.TrimSuffix(strings.ToLower(strings.TrimSpace(rawHost)), ".")
		matchedSuffix := false
		for _, suf := range suffixes {
			if strings.HasSuffix(host, suf) {
				matchedSuffix = true
				break
			}
		}
		if !matchedSuffix {
			continue
		}
		addrs, err := resolver.LookupHost(dctx, host)
		if err != nil {
			continue
		}
		for _, a := range addrs {
			if a == ipStr {
				okMatch = true
				break
			}
		}
		if okMatch {
			break
		}
	}

	storeFCrDNSCache(cacheKey, redisKey, okMatch)
	return okMatch, true
}

func storeFCrDNSCache(cacheKey, redisKey string, ok bool) {
	ttl := 24 * time.Hour
	val := "1"
	if !ok {
		ttl = 2 * time.Hour
		val = "0"
	}
	fcrdnsMemCache.Lock()
	fcrdnsMemCache.items[cacheKey] = fcrdnsCacheEntry{verified: ok, expires: time.Now().Add(10 * time.Minute)}
	fcrdnsMemCache.Unlock()

	var fam, ipStr string
	if ok {
		if parts := strings.SplitN(cacheKey, "|", 2); len(parts) == 2 {
			fam, ipStr = parts[0], parts[1]
			verifiedIPMemCache.Lock()
			if len(verifiedIPMemCache.items) > 4000 {
				now := time.Now()
				for k, v := range verifiedIPMemCache.items {
					if now.After(v.expires) {
						delete(verifiedIPMemCache.items, k)
					}
				}
			}
			verifiedIPMemCache.items[ipStr] = verifiedIPEntry{family: fam, expires: time.Now().Add(20 * time.Minute)}
			verifiedIPMemCache.Unlock()
		}
	}

	if rdb := config.GetRedis(); rdb != nil {
		rctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
		_ = rdb.Set(rctx, redisKey, val, ttl).Err()
		if ok && ipStr != "" && fam != "" {
			_ = rdb.Set(rctx, "bot_verifier:verified_ip:"+ipStr, fam, 24*time.Hour).Err()
		}
		cancel()
	}
}

// MatchAnyOfficialBotIP checks if ipStr belongs to ANY official search/AI bot CIDR
// (Google/Bing/Apple/OpenAI/Perplexity) or positively cached FCrDNS bot IP (Baidu/Yandex/DuckDuckGo).
// Used by Analytics so JS-executing crawlers (e.g. Googlebot WRS) never inflate human unique visitors.
func MatchAnyOfficialBotIP(ctx context.Context, ipStr string) (string, bool) {
	addr, err := netip.ParseAddr(strings.TrimSpace(ipStr))
	if err != nil || addr.IsLoopback() || addr.IsPrivate() {
		return "", false
	}

	for fam, list := range staticOfficialBotPrefixes {
		for _, p := range list {
			if p.Contains(addr) {
				return fam, true
			}
		}
	}
	botVerifierState.RLock()
	for fam, list := range botVerifierState.prefixes {
		for _, p := range list {
			if p.Contains(addr) {
				botVerifierState.RUnlock()
				return fam, true
			}
		}
	}
	botVerifierState.RUnlock()

	keyIP := addr.String()
	now := time.Now()
	verifiedIPMemCache.RLock()
	if ent, ok := verifiedIPMemCache.items[keyIP]; ok && now.Before(ent.expires) {
		verifiedIPMemCache.RUnlock()
		return ent.family, true
	}
	verifiedIPMemCache.RUnlock()

	if rdb := config.GetRedis(); rdb != nil {
		rctx, cancel := context.WithTimeout(ctx, 120*time.Millisecond)
		fam, err := rdb.Get(rctx, "bot_verifier:verified_ip:"+keyIP).Result()
		cancel()
		if err == nil && fam != "" {
			verifiedIPMemCache.Lock()
			verifiedIPMemCache.items[keyIP] = verifiedIPEntry{family: fam, expires: now.Add(20 * time.Minute)}
			verifiedIPMemCache.Unlock()
			return fam, true
		}
	}
	return "", false
}

// VerifyClaimedBot returns (family, verdict) where verdict is one of:
//   - "none": UA does not claim to be a known official search/AI bot
//   - "verified": IP verified via official CIDR feed or FCrDNS
//   - "fake": UA claims to be an official bot, but IP FAILED official CIDR / FCrDNS verification
//   - "unverified_soft": soft allow (non-deterministic bot like Anthropic or transient cold start/DNS timeout)
func VerifyClaimedBot(ctx context.Context, ua, ipStr string) (string, string) {
	family, strict := DetectClaimedBotFamily(ua)
	if family == "" {
		return "", "none"
	}
	if !strict {
		return family, "unverified_soft"
	}
	addr, err := netip.ParseAddr(strings.TrimSpace(ipStr))
	if err != nil {
		return family, "unverified_soft"
	}
	// Never treat loopback/private internal test calls as verified unless explicitly public IP
	if addr.IsLoopback() || addr.IsPrivate() {
		return family, "unverified_soft"
	}

	// 1. Official CIDR check (<0.01ms)
	matched, hasFeed := matchOfficialCIDR(family, addr)
	if matched {
		return family, "verified"
	}

	// 2. FCrDNS fallback / primary for Baidu, Yandex, DuckDuckGo (or newly added Google/Bing/Apple ranges)
	if _, hasPTR := botPTRSuffixes[family]; hasPTR {
		ok, resolved := verifyFCrDNS(ctx, family, addr.String())
		if ok {
			return family, "verified"
		}
		if resolved {
			return family, "fake"
		}
		// DNS timed out: if we had a fresh CIDR feed and IP wasn't in it, treat as fake; else fail open
		if hasFeed {
			return family, "fake"
		}
		return family, "unverified_soft"
	}

	// 3. CIDR-only bots (OpenAI, Perplexity): only return "fake" if we actually have a loaded CIDR feed!
	if hasFeed {
		return family, "fake"
	}
	return family, "unverified_soft"
}


var blockedCommercialBotTokens = []string{
	"serankingbacklinksbot",
	"seranking",
	"keenablebot",
	"epochal-search",
	"ahrefsbot",
	"semrushbot",
	"mj12bot",
	"dotbot",
	"blexbot",
	"barkrowler",
	"dataforseobot",
	"megaindex",
	"rogerbot",
	"turnitin",
	"imagesiftbot",
	"omgili",
	"webmeup",
	"zoominfobot",
	"ltx71",
	"seekport",
	"censysinspect",
	"zgrab",
	"masscan",
	"httrack",
	"nuclei",
	"sqlmap",
	"nikto",
}

// IsBlockedCommercialBot identifies zero-SEO-value commercial SEO/backlink/data-broker
// scrapers that should receive immediate 403 instead of consuming SSR/API resources.
func IsBlockedCommercialBot(ua string) (bool, string) {
	u := strings.ToLower(strings.TrimSpace(ua))
	if u == "" {
		return false, ""
	}
	for _, tok := range blockedCommercialBotTokens {
		if strings.Contains(u, tok) {
			return true, tok
		}
	}
	return false, ""
}
