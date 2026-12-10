package controllers

import (
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"fanuc-backend/config"
	"fanuc-backend/models"
	"fanuc-backend/services"

	"github.com/gin-gonic/gin"
)

// Public: GET & POST /api/v1/public/email/unsubscribe?token=...
// Supports both user browser click and RFC 8058 One-Click Unsubscribe POST.
func (ec *EmailController) Unsubscribe(c *gin.Context) {
	token := strings.TrimSpace(c.Query("token"))
	if token == "" {
		token = strings.TrimSpace(c.PostForm("token"))
	}
	email, campaignID, err := services.VerifyUnsubscribeToken(token)
	if err != nil {
		if c.Request.Method == http.MethodGet && strings.Contains(c.GetHeader("Accept"), "text/html") {
			c.Redirect(http.StatusFound, "/unsubscribe?status=invalid")
			return
		}
		c.JSON(http.StatusBadRequest, models.APIResponse{Success: false, Message: "Invalid unsubscribe link", Error: err.Error()})
		return
	}

	reason := "user_click"
	if c.Request.Method == http.MethodPost {
		reason = "one_click"
	}
	var cidPtr *uint
	if campaignID > 0 {
		cidPtr = &campaignID
	}
	db := config.GetDB()
	if err := services.RecordUnsubscribe(db, email, reason, cidPtr); err != nil {
		c.JSON(http.StatusInternalServerError, models.APIResponse{Success: false, Message: "Failed to record unsubscribe", Error: err.Error()})
		return
	}

	if c.Request.Method == http.MethodGet && strings.Contains(c.GetHeader("Accept"), "text/html") {
		c.Redirect(http.StatusFound, "/unsubscribe?status=ok&email="+url.QueryEscape(email))
		return
	}
	c.JSON(http.StatusOK, models.APIResponse{
		Success: true,
		Message: "You have been unsubscribed from marketing emails",
		Data:    gin.H{"email": email},
	})
}

type audiencePreviewRequest struct {
	Segment      string   `json:"segment"` // all_contacts | customers | paid_buyers | inquiry_leads | custom
	CustomEmails []string `json:"custom_emails"`
	Search       string   `json:"search"`
}

// Admin: POST /api/v1/admin/email/marketing/audience-preview
func (ec *EmailController) MarketingAudiencePreview(c *gin.Context) {
	var req audiencePreviewRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, models.APIResponse{Success: false, Message: "Invalid request", Error: err.Error()})
		return
	}
	db := config.GetDB()
	_, _, preview, err := services.ResolveMarketingAudience(db, req.Segment, req.CustomEmails, req.Search)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.APIResponse{Success: false, Message: "Failed to resolve audience", Error: err.Error()})
		return
	}
	c.JSON(http.StatusOK, models.APIResponse{Success: true, Message: "OK", Data: preview})
}

// Admin: GET /api/v1/admin/email/marketing/contacts?segment=all_contacts&search=...
func (ec *EmailController) MarketingContacts(c *gin.Context) {
	segment := c.DefaultQuery("segment", "all_contacts")
	search := c.Query("search")
	db := config.GetDB()
	sendable, skipped, preview, err := services.ResolveMarketingAudience(db, segment, nil, search)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.APIResponse{Success: false, Message: "Failed to load contacts", Error: err.Error()})
		return
	}
	all := append(sendable, skipped...)
	if len(all) > 500 {
		all = all[:500]
	}
	c.JSON(http.StatusOK, models.APIResponse{
		Success: true,
		Message: "OK",
		Data: gin.H{
			"contacts": all,
			"summary":  preview,
		},
	})
}

type createCampaignRequest struct {
	Name         string   `json:"name"`
	Subject      string   `json:"subject" binding:"required"`
	Preheader    string   `json:"preheader"`
	Segment      string   `json:"segment"` // all_contacts | customers | paid_buyers | inquiry_leads | custom
	CustomEmails []string `json:"custom_emails"`
	UTMCampaign  string   `json:"utm_campaign"`
	HTML         string   `json:"html" binding:"required"`
	Text         string   `json:"text"`
	TestTo       string   `json:"test_to"`
	Limit        int      `json:"limit"`
}

// Admin: POST /api/v1/admin/email/marketing/campaigns
func (ec *EmailController) CreateMarketingCampaign(c *gin.Context) {
	var req createCampaignRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, models.APIResponse{Success: false, Message: "Invalid request", Error: err.Error()})
		return
	}

	db := config.GetDB()
	setting, err := services.GetOrCreateEmailSetting(db)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.APIResponse{Success: false, Message: "Failed to load email settings", Error: err.Error()})
		return
	}
	if !setting.Enabled || !setting.MarketingEnabled {
		c.JSON(http.StatusBadRequest, models.APIResponse{Success: false, Message: "Email marketing is disabled in Settings"})
		return
	}

	// Test send mode: renders full personalization, preheader, UTM, and RFC 8058 unsubscribe headers
	if testTo := strings.ToLower(strings.TrimSpace(req.TestTo)); testTo != "" {
		unsubURL := services.BuildUnsubscribeURL(testTo, 0)
		htmlBody, textBody := services.PersonalizeMarketingContent(
			req.HTML,
			req.Text,
			req.Preheader,
			req.UTMCampaign,
			services.AudienceContact{Email: testTo, FullName: "Test Recipient", Company: "Vcocnc Test", Source: "test"},
			unsubURL,
		)
		headers := map[string]string{
			"X-Entity-Ref-ID":       "marketing-test",
			"List-Unsubscribe":      fmt.Sprintf("<%s>", unsubURL),
			"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
		}
		if err := services.SendEmail(db, services.EmailSendOptions{
			To:      testTo,
			Subject: "[TEST] " + req.Subject,
			HTML:    htmlBody,
			Text:    textBody,
			Headers: headers,
		}); err != nil {
			c.JSON(http.StatusBadRequest, models.APIResponse{Success: false, Message: "Failed to send test email", Error: err.Error()})
			return
		}
		c.JSON(http.StatusOK, models.APIResponse{Success: true, Message: "Test email sent to " + testTo})
		return
	}

	sendable, skipped, _, err := services.ResolveMarketingAudience(db, req.Segment, req.CustomEmails, "")
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.APIResponse{Success: false, Message: "Failed to resolve audience", Error: err.Error()})
		return
	}
	if len(sendable) == 0 {
		c.JSON(http.StatusBadRequest, models.APIResponse{Success: false, Message: "No sendable recipients found for this segment (all matched contacts may have unsubscribed)"})
		return
	}
	if req.Limit > 0 && req.Limit < len(sendable) {
		sendable = sendable[:req.Limit]
	}

	campName := strings.TrimSpace(req.Name)
	if campName == "" {
		campName = strings.TrimSpace(req.Subject)
	}
	if len(campName) > 250 {
		campName = campName[:250]
	}
	seg := strings.ToLower(strings.TrimSpace(req.Segment))
	if seg == "" {
		seg = "all_contacts"
	}
	createdBy := ""
	if u, ok := c.Get("username"); ok {
		createdBy, _ = u.(string)
	}

	camp := models.EmailCampaign{
		Name:            campName,
		Subject:         strings.TrimSpace(req.Subject),
		Preheader:       strings.TrimSpace(req.Preheader),
		Segment:         seg,
		UTMCampaign:     strings.TrimSpace(req.UTMCampaign),
		HTMLContent:     req.HTML,
		TextContent:     req.Text,
		Status:          "queued",
		TotalRecipients: len(sendable) + len(skipped),
		SkippedCount:    len(skipped),
		CreatedBy:       createdBy,
	}
	if err := db.Create(&camp).Error; err != nil {
		c.JSON(http.StatusInternalServerError, models.APIResponse{Success: false, Message: "Failed to create campaign", Error: err.Error()})
		return
	}

	recs := make([]models.EmailCampaignRecipient, 0, len(sendable)+len(skipped))
	for _, contact := range sendable {
		recs = append(recs, models.EmailCampaignRecipient{
			CampaignID: camp.ID,
			Email:      contact.Email,
			FullName:   contact.FullName,
			Company:    contact.Company,
			Source:     contact.Source,
			Status:     "pending",
		})
	}
	for _, contact := range skipped {
		recs = append(recs, models.EmailCampaignRecipient{
			CampaignID:   camp.ID,
			Email:        contact.Email,
			FullName:     contact.FullName,
			Company:      contact.Company,
			Source:       contact.Source,
			Status:       "skipped_unsubscribed",
			ErrorMessage: "unsubscribed prior to send",
		})
	}
	if len(recs) > 0 {
		if err := db.CreateInBatches(&recs, 200).Error; err != nil {
			c.JSON(http.StatusInternalServerError, models.APIResponse{Success: false, Message: "Failed to queue campaign recipients", Error: err.Error()})
			return
		}
	}

	services.LaunchCampaignAsync(db, camp.ID)

	c.JSON(http.StatusOK, models.APIResponse{
		Success: true,
		Message: fmt.Sprintf("Campaign queued for %d recipients (%d unsubscribed skipped)", len(sendable), len(skipped)),
		Data:    camp,
	})
}

// Admin: GET /api/v1/admin/email/marketing/campaigns
func (ec *EmailController) ListMarketingCampaigns(c *gin.Context) {
	db := config.GetDB()
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "30"))
	if limit <= 0 || limit > 100 {
		limit = 30
	}
	var campaigns []models.EmailCampaign
	if err := db.Select("id, name, subject, preheader, segment, utm_campaign, status, total_recipients, sent_count, failed_count, skipped_count, created_by, started_at, completed_at, created_at").
		Order("id DESC").
		Limit(limit).
		Find(&campaigns).Error; err != nil {
		c.JSON(http.StatusInternalServerError, models.APIResponse{Success: false, Message: "Failed to load campaigns", Error: err.Error()})
		return
	}
	c.JSON(http.StatusOK, models.APIResponse{Success: true, Message: "OK", Data: campaigns})
}

// Admin: GET /api/v1/admin/email/marketing/campaigns/:id
func (ec *EmailController) GetMarketingCampaign(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil || id == 0 {
		c.JSON(http.StatusBadRequest, models.APIResponse{Success: false, Message: "Invalid campaign ID"})
		return
	}
	db := config.GetDB()
	var camp models.EmailCampaign
	if err := db.First(&camp, id).Error; err != nil {
		c.JSON(http.StatusNotFound, models.APIResponse{Success: false, Message: "Campaign not found"})
		return
	}
	var recipients []models.EmailCampaignRecipient
	_ = db.Where("campaign_id = ?", camp.ID).Order("id ASC").Limit(500).Find(&recipients).Error
	c.JSON(http.StatusOK, models.APIResponse{
		Success: true,
		Message: "OK",
		Data: gin.H{
			"campaign":   camp,
			"recipients": recipients,
		},
	})
}

// Admin: POST /api/v1/admin/email/marketing/campaigns/:id/retry-failed
func (ec *EmailController) RetryMarketingCampaignFailed(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil || id == 0 {
		c.JSON(http.StatusBadRequest, models.APIResponse{Success: false, Message: "Invalid campaign ID"})
		return
	}
	db := config.GetDB()
	var camp models.EmailCampaign
	if err := db.First(&camp, id).Error; err != nil {
		c.JSON(http.StatusNotFound, models.APIResponse{Success: false, Message: "Campaign not found"})
		return
	}
	res := db.Model(&models.EmailCampaignRecipient{}).
		Where("campaign_id = ? AND status = ?", camp.ID, "failed").
		Updates(map[string]any{"status": "pending", "error_message": ""})
	if res.Error != nil {
		c.JSON(http.StatusInternalServerError, models.APIResponse{Success: false, Message: "Failed to reset recipients", Error: res.Error.Error()})
		return
	}
	if res.RowsAffected == 0 {
		c.JSON(http.StatusBadRequest, models.APIResponse{Success: false, Message: "No failed recipients to retry"})
		return
	}
	_ = db.Model(&models.EmailCampaign{}).Where("id = ?", camp.ID).Updates(map[string]any{
		"status":       "queued",
		"failed_count": 0,
	}).Error
	services.LaunchCampaignAsync(db, camp.ID)
	c.JSON(http.StatusOK, models.APIResponse{
		Success: true,
		Message: fmt.Sprintf("Retrying %d failed recipients", res.RowsAffected),
		Data:    gin.H{"retrying": res.RowsAffected},
	})
}

// Admin: GET /api/v1/admin/email/marketing/unsubscribes
func (ec *EmailController) ListEmailUnsubscribes(c *gin.Context) {
	db := config.GetDB()
	var list []models.EmailUnsubscribe
	if err := db.Order("id DESC").Limit(500).Find(&list).Error; err != nil {
		c.JSON(http.StatusInternalServerError, models.APIResponse{Success: false, Message: "Failed to load unsubscribes", Error: err.Error()})
		return
	}
	c.JSON(http.StatusOK, models.APIResponse{Success: true, Message: "OK", Data: list})
}

// Admin: POST /api/v1/admin/email/marketing/unsubscribes
func (ec *EmailController) AddEmailUnsubscribe(c *gin.Context) {
	var req struct {
		Email  string `json:"email" binding:"required,email"`
		Reason string `json:"reason"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, models.APIResponse{Success: false, Message: "Invalid email address", Error: err.Error()})
		return
	}
	reason := strings.TrimSpace(req.Reason)
	if reason == "" {
		reason = "admin_manual"
	}
	if err := services.RecordUnsubscribe(config.GetDB(), req.Email, reason, nil); err != nil {
		c.JSON(http.StatusBadRequest, models.APIResponse{Success: false, Message: err.Error()})
		return
	}
	c.JSON(http.StatusOK, models.APIResponse{Success: true, Message: "Added to suppression list"})
}

// Admin: DELETE /api/v1/admin/email/marketing/unsubscribes/:id
func (ec *EmailController) RemoveEmailUnsubscribe(c *gin.Context) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil || id == 0 {
		c.JSON(http.StatusBadRequest, models.APIResponse{Success: false, Message: "Invalid ID"})
		return
	}
	if err := config.GetDB().Delete(&models.EmailUnsubscribe{}, id).Error; err != nil {
		c.JSON(http.StatusInternalServerError, models.APIResponse{Success: false, Message: "Failed to remove unsubscribe", Error: err.Error()})
		return
	}
	c.JSON(http.StatusOK, models.APIResponse{Success: true, Message: "Removed from suppression list"})
}
