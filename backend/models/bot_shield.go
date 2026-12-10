package models

import "time"

// BotShieldSetting stores pure-code anti-scraper & verified SEO/GEO bot rules.
type BotShieldSetting struct {
	ID                    uint      `json:"id" gorm:"column:id;primaryKey"`
	Enabled               bool      `json:"enabled" gorm:"column:enabled;not null;default:true"`
	BlockFakeBots         bool      `json:"block_fake_bots" gorm:"column:block_fake_bots;not null;default:true"`
	PoWEnabled            bool      `json:"pow_enabled" gorm:"column:pow_enabled;not null;default:true"`
	PoWDifficulty         int       `json:"pow_difficulty" gorm:"column:pow_difficulty;not null;default:16"`
	PoWTTLMinutes         int       `json:"pow_ttl_minutes" gorm:"column:pow_ttl_minutes;not null;default:45"`
	StrictCatalogPoW      bool      `json:"strict_catalog_pow" gorm:"column:strict_catalog_pow;not null;default:true"`
	ForceGlobalPoW        bool      `json:"force_global_pow" gorm:"column:force_global_pow;not null;default:true"`
	HoneypotEnabled       bool      `json:"honeypot_enabled" gorm:"column:honeypot_enabled;not null;default:true"`
	HoneypotBanHours      int       `json:"honeypot_ban_hours" gorm:"column:honeypot_ban_hours;not null;default:24"`
	PublicAPIMaxPageSize  int       `json:"public_api_max_page_size" gorm:"column:public_api_max_page_size;not null;default:48"`
	DeepPageThreshold     int       `json:"deep_page_threshold" gorm:"column:deep_page_threshold;not null;default:5"`
	SubnetRateLimitPerMin int       `json:"subnet_rate_limit_per_min" gorm:"column:subnet_rate_limit_per_min;not null;default:120"`
	UpdatedAt             time.Time `json:"updated_at" gorm:"column:updated_at"`
}
