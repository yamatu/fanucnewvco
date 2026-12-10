package models

import "time"

// EmailUnsubscribe tracks emails that opted out of promotional campaigns
// (RFC 8058 / CAN-SPAM / GDPR suppression list).
type EmailUnsubscribe struct {
	ID               uint      `json:"id" gorm:"primaryKey"`
	Email            string    `json:"email" gorm:"size:255;uniqueIndex;not null"`
	Reason           string    `json:"reason" gorm:"size:64;not null;default:'user_click'"`
	SourceCampaignID *uint     `json:"source_campaign_id" gorm:"index"`
	CreatedAt        time.Time `json:"created_at"`
}

// EmailCampaign persists each promotional campaign and its real-time send counters.
type EmailCampaign struct {
	ID              uint       `json:"id" gorm:"primaryKey"`
	Name            string     `json:"name" gorm:"size:255;not null"`
	Subject         string     `json:"subject" gorm:"size:500;not null"`
	Preheader       string     `json:"preheader" gorm:"size:500;default:''"`
	Segment         string     `json:"segment" gorm:"size:64;not null;default:'all_contacts'"`
	UTMCampaign     string     `json:"utm_campaign" gorm:"size:160;default:''"`
	HTMLContent     string     `json:"html_content" gorm:"type:mediumtext;not null"`
	TextContent     string     `json:"text_content" gorm:"type:mediumtext;not null"`
	Status          string     `json:"status" gorm:"size:32;not null;default:'queued';index"`
	TotalRecipients int        `json:"total_recipients" gorm:"not null;default:0"`
	SentCount       int        `json:"sent_count" gorm:"not null;default:0"`
	FailedCount     int        `json:"failed_count" gorm:"not null;default:0"`
	SkippedCount    int        `json:"skipped_count" gorm:"not null;default:0"`
	CreatedBy       string     `json:"created_by" gorm:"size:120;default:''"`
	StartedAt       *time.Time `json:"started_at"`
	CompletedAt     *time.Time `json:"completed_at"`
	CreatedAt       time.Time  `json:"created_at" gorm:"index"`
	UpdatedAt       time.Time  `json:"updated_at"`
}

// EmailCampaignRecipient records per-recipient delivery outcomes for a campaign.
type EmailCampaignRecipient struct {
	ID                uint       `json:"id" gorm:"primaryKey"`
	CampaignID        uint       `json:"campaign_id" gorm:"not null;index:idx_ecr_campaign_status"`
	Email             string     `json:"email" gorm:"size:255;not null;index"`
	FullName          string     `json:"full_name" gorm:"size:255;default:''"`
	Company           string     `json:"company" gorm:"size:255;default:''"`
	Source            string     `json:"source" gorm:"size:32;not null;default:'customer'"`
	Status            string     `json:"status" gorm:"size:32;not null;default:'pending';index:idx_ecr_campaign_status"`
	ProviderMessageID string     `json:"provider_message_id" gorm:"size:255;default:''"`
	ErrorMessage      string     `json:"error_message" gorm:"size:512;default:''"`
	SentAt            *time.Time `json:"sent_at"`
	CreatedAt         time.Time  `json:"created_at"`
}
