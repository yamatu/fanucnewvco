package services

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"html"
	"log"
	"net/mail"
	"net/url"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"fanuc-backend/models"

	"gorm.io/gorm"
)

type AudienceContact struct {
	Email        string `json:"email"`
	FullName     string `json:"full_name"`
	Company      string `json:"company"`
	Source       string `json:"source"` // customer | order | contact | custom
	Unsubscribed bool   `json:"unsubscribed"`
}

type AudiencePreview struct {
	Segment             string            `json:"segment"`
	TotalMatched        int               `json:"total_matched"`
	Sendable            int               `json:"sendable"`
	UnsubscribedSkipped int               `json:"unsubscribed_skipped"`
	BySource            map[string]int    `json:"by_source"`
	Sample              []AudienceContact `json:"sample"`
}

func marketingHMACSecret() []byte {
	s := strings.TrimSpace(os.Getenv("JWT_SECRET"))
	if s == "" {
		s = strings.TrimSpace(os.Getenv("SETTINGS_ENCRYPTION_KEY"))
	}
	if s == "" {
		s = "vcocnc-marketing-fallback-key"
	}
	sum := sha256.Sum256([]byte("vcocnc:unsub:" + s))
	return sum[:]
}

// GenerateUnsubscribeToken produces a tamper-proof URL-safe RFC 8058 unsubscribe token.
func GenerateUnsubscribeToken(email string, campaignID uint) string {
	clean := strings.ToLower(strings.TrimSpace(email))
	payload := fmt.Sprintf("%s|%d", clean, campaignID)
	mac := hmac.New(sha256.New, marketingHMACSecret())
	_, _ = mac.Write([]byte(payload))
	sig := mac.Sum(nil)[:16]
	raw := payload + "|" + base64.RawURLEncoding.EncodeToString(sig)
	return base64.RawURLEncoding.EncodeToString([]byte(raw))
}

// VerifyUnsubscribeToken validates an unsubscribe token and returns (email, campaignID).
func VerifyUnsubscribeToken(token string) (string, uint, error) {
	decoded, err := base64.RawURLEncoding.DecodeString(strings.TrimSpace(token))
	if err != nil {
		return "", 0, errors.New("invalid unsubscribe token")
	}
	parts := strings.Split(string(decoded), "|")
	if len(parts) != 3 {
		return "", 0, errors.New("malformed unsubscribe token")
	}
	email := strings.ToLower(strings.TrimSpace(parts[0]))
	cid64, err := strconv.ParseUint(parts[1], 10, 64)
	if err != nil || email == "" {
		return "", 0, errors.New("invalid unsubscribe payload")
	}
	providedSig, err := base64.RawURLEncoding.DecodeString(parts[2])
	if err != nil {
		return "", 0, errors.New("invalid signature encoding")
	}
	payload := fmt.Sprintf("%s|%d", email, cid64)
	mac := hmac.New(sha256.New, marketingHMACSecret())
	_, _ = mac.Write([]byte(payload))
	expectedSig := mac.Sum(nil)[:16]
	if !hmac.Equal(providedSig, expectedSig) {
		return "", 0, errors.New("invalid unsubscribe signature")
	}
	return email, uint(cid64), nil
}

func BuildUnsubscribeURL(email string, campaignID uint) string {
	tok := GenerateUnsubscribeToken(email, campaignID)
	return getSiteURLForPurge() + "/api/v1/public/email/unsubscribe?token=" + url.QueryEscape(tok)
}

func RecordUnsubscribe(db *gorm.DB, email, reason string, campaignID *uint) error {
	clean := strings.ToLower(strings.TrimSpace(email))
	if clean == "" {
		return errors.New("email is required")
	}
	if _, err := mail.ParseAddress(clean); err != nil {
		return errors.New("invalid email address")
	}
	if reason == "" {
		reason = "user_click"
	}
	var existing models.EmailUnsubscribe
	if err := db.Where("email = ?", clean).First(&existing).Error; err == nil {
		return nil // already suppressed
	}
	rec := models.EmailUnsubscribe{
		Email:            clean,
		Reason:           reason,
		SourceCampaignID: campaignID,
	}
	return db.Create(&rec).Error
}

func GetUnsubscribedSet(db *gorm.DB) map[string]bool {
	out := make(map[string]bool)
	var rows []struct{ Email string }
	if err := db.Model(&models.EmailUnsubscribe{}).Select("email").Find(&rows).Error; err == nil {
		for _, r := range rows {
			if e := strings.ToLower(strings.TrimSpace(r.Email)); e != "" {
				out[e] = true
			}
		}
	}
	return out
}

func parseCustomEmails(raw []string) []AudienceContact {
	seen := make(map[string]bool)
	out := make([]AudienceContact, 0)
	splitter := regexp.MustCompile(`[\s,;]+`)
	for _, entry := range raw {
		for _, tok := range splitter.Split(strings.TrimSpace(entry), -1) {
			tok = strings.ToLower(strings.TrimSpace(tok))
			if tok == "" || seen[tok] {
				continue
			}
			if _, err := mail.ParseAddress(tok); err != nil {
				continue
			}
			seen[tok] = true
			out = append(out, AudienceContact{Email: tok, Source: "custom"})
		}
	}
	return out
}

// ResolveMarketingAudience builds a deduplicated recipient list for the selected segment,
// enriched with contact metadata and filtered against the suppression list.
func ResolveMarketingAudience(db *gorm.DB, segment string, customEmails []string, search string) ([]AudienceContact, []AudienceContact, AudiencePreview, error) {
	seg := strings.ToLower(strings.TrimSpace(segment))
	if seg == "" {
		seg = "all_contacts"
	}
	unsubSet := GetUnsubscribedSet(db)
	byEmail := make(map[string]AudienceContact)

	upsert := func(c AudienceContact) {
		e := strings.ToLower(strings.TrimSpace(c.Email))
		if e == "" {
			return
		}
		if _, err := mail.ParseAddress(e); err != nil {
			return
		}
		c.Email = e
		c.FullName = strings.TrimSpace(c.FullName)
		c.Company = strings.TrimSpace(c.Company)
		c.Unsubscribed = unsubSet[e]
		if prev, ok := byEmail[e]; ok {
			if prev.FullName == "" && c.FullName != "" {
				prev.FullName = c.FullName
			}
			if prev.Company == "" && c.Company != "" {
				prev.Company = c.Company
			}
			byEmail[e] = prev
			return
		}
		byEmail[e] = c
	}

	loadCustomers := func() {
		var rows []struct {
			Email    string
			FullName string
			Company  string
		}
		_ = db.Model(&models.Customer{}).
			Select("email, full_name, company").
			Where("is_active = ? AND email <> ''", true).
			Order("id DESC").
			Scan(&rows).Error
		for _, r := range rows {
			upsert(AudienceContact{Email: r.Email, FullName: r.FullName, Company: r.Company, Source: "customer"})
		}
	}

	loadPaidBuyers := func() {
		var rows []struct {
			CustomerEmail string
			CustomerName  string
		}
		_ = db.Model(&models.Order{}).
			Select("customer_email, customer_name").
			Where("customer_email <> '' AND payment_status = ? AND status <> ?", "paid", "cancelled").
			Order("id DESC").
			Scan(&rows).Error
		for _, r := range rows {
			upsert(AudienceContact{Email: r.CustomerEmail, FullName: r.CustomerName, Source: "order"})
		}
	}

	loadAllOrderEmails := func() {
		var rows []struct {
			CustomerEmail string
			CustomerName  string
		}
		_ = db.Model(&models.Order{}).
			Select("customer_email, customer_name").
			Where("customer_email <> ''").
			Order("id DESC").
			Scan(&rows).Error
		for _, r := range rows {
			upsert(AudienceContact{Email: r.CustomerEmail, FullName: r.CustomerName, Source: "order"})
		}
	}

	loadInquiryLeads := func() {
		var rows []struct {
			Email   string
			Name    string
			Company string
		}
		_ = db.Table("contact_messages").
			Select("email, name, company").
			Where("email <> ''").
			Order("id DESC").
			Scan(&rows).Error
		for _, r := range rows {
			upsert(AudienceContact{Email: r.Email, FullName: r.Name, Company: r.Company, Source: "contact"})
		}
	}

	switch seg {
	case "customers":
		loadCustomers()
	case "paid_buyers":
		loadPaidBuyers()
	case "inquiry_leads":
		loadInquiryLeads()
	case "custom":
		// Enrich custom emails with known names/companies from CRM tables
		loadCustomers()
		loadAllOrderEmails()
		loadInquiryLeads()
		known := make(map[string]AudienceContact, len(byEmail))
		for k, v := range byEmail {
			known[k] = v
		}
		byEmail = make(map[string]AudienceContact)
		for _, c := range parseCustomEmails(customEmails) {
			if k, ok := known[c.Email]; ok {
				c.FullName = k.FullName
				c.Company = k.Company
				c.Source = k.Source
			}
			upsert(c)
		}
	default: // all_contacts
		loadCustomers()
		loadAllOrderEmails()
		loadInquiryLeads()
	}

	q := strings.ToLower(strings.TrimSpace(search))
	all := make([]AudienceContact, 0, len(byEmail))
	for _, c := range byEmail {
		if q != "" {
			if !strings.Contains(strings.ToLower(c.Email), q) &&
				!strings.Contains(strings.ToLower(c.FullName), q) &&
				!strings.Contains(strings.ToLower(c.Company), q) {
				continue
			}
		}
		all = append(all, c)
	}
	sort.Slice(all, func(i, j int) bool { return all[i].Email < all[j].Email })

	sendable := make([]AudienceContact, 0, len(all))
	skipped := make([]AudienceContact, 0)
	bySource := map[string]int{}
	for _, c := range all {
		bySource[c.Source]++
		if c.Unsubscribed {
			skipped = append(skipped, c)
		} else {
			sendable = append(sendable, c)
		}
	}

	sampleN := 20
	if len(sendable) < sampleN {
		sampleN = len(sendable)
	}
	preview := AudiencePreview{
		Segment:             seg,
		TotalMatched:        len(all),
		Sendable:            len(sendable),
		UnsubscribedSkipped: len(skipped),
		BySource:            bySource,
		Sample:              sendable[:sampleN],
	}
	return sendable, skipped, preview, nil
}

var hrefAttrRe = regexp.MustCompile(`(?i)(href\s*=\s*["'])(https?://[^"']+)(["'])`)

func appendUTMsToSiteLinks(htmlBody, utmCampaign string) string {
	slug := strings.TrimSpace(utmCampaign)
	if slug == "" {
		return htmlBody
	}
	return hrefAttrRe.ReplaceAllStringFunc(htmlBody, func(match string) string {
		sub := hrefAttrRe.FindStringSubmatch(match)
		if len(sub) != 4 {
			return match
		}
		rawURL := sub[2]
		if strings.Contains(rawURL, "/unsubscribe") || strings.Contains(rawURL, "utm_source=") {
			return match
		}
		u, err := url.Parse(rawURL)
		if err != nil {
			return match
		}
		host := strings.ToLower(u.Hostname())
		if !strings.Contains(host, "vcocncspare.com") {
			return match
		}
		q := u.Query()
		q.Set("utm_source", "email")
		q.Set("utm_medium", "campaign")
		q.Set("utm_campaign", slug)
		u.RawQuery = q.Encode()
		return sub[1] + u.String() + sub[3]
	})
}

func htmlToPlainFallback(h string) string {
	tagRe := regexp.MustCompile(`<[^>]+>`)
	s := strings.ReplaceAll(h, "<br>", "\n")
	s = strings.ReplaceAll(s, "<br/>", "\n")
	s = strings.ReplaceAll(s, "<br />", "\n")
	s = strings.ReplaceAll(s, "</p>", "\n\n")
	s = strings.ReplaceAll(s, "</tr>", "\n")
	s = tagRe.ReplaceAllString(s, " ")
	s = html.UnescapeString(s)
	spaceRe := regexp.MustCompile(`[ \t]{2,}`)
	s = spaceRe.ReplaceAllString(s, " ")
	return strings.TrimSpace(s)
}

// PersonalizeMarketingContent renders recipient variables, optional preheader,
// UTM tracking parameters, and a guaranteed CAN-SPAM / GDPR unsubscribe link.
func PersonalizeMarketingContent(rawHTML, rawText, preheader, utmCampaign string, recipient AudienceContact, unsubURL string) (string, string) {
	siteURL := getSiteURLForPurge()
	displayName := strings.TrimSpace(recipient.FullName)
	if displayName == "" {
		displayName = "Valued Partner"
	}
	company := strings.TrimSpace(recipient.Company)

	applyVars := func(input string, escapeForHTML bool) string {
		dn, em, co := displayName, recipient.Email, company
		if escapeForHTML {
			dn = html.EscapeString(dn)
			em = html.EscapeString(em)
			co = html.EscapeString(co)
		}
		r := strings.NewReplacer(
			"{{full_name}}", dn,
			"{{name}}", dn,
			"{{email}}", em,
			"{{company}}", co,
			"{{site_url}}", siteURL,
			"{{unsubscribe_url}}", unsubURL,
		)
		return r.Replace(input)
	}

	renderedHTML := rawHTML
	hasUnsubPlaceholder := strings.Contains(renderedHTML, "{{unsubscribe_url}}")
	renderedHTML = applyVars(renderedHTML, true)
	renderedHTML = appendUTMsToSiteLinks(renderedHTML, utmCampaign)

	// Inject preheader preview text right after <body> if provided and not already present
	if ph := strings.TrimSpace(preheader); ph != "" && !strings.Contains(renderedHTML, html.EscapeString(ph)) {
		snippet := fmt.Sprintf(`<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">%s&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>`, html.EscapeString(ph))
		if idx := strings.Index(strings.ToLower(renderedHTML), "<body"); idx >= 0 {
			if closeIdx := strings.Index(renderedHTML[idx:], ">"); closeIdx >= 0 {
				pos := idx + closeIdx + 1
				renderedHTML = renderedHTML[:pos] + snippet + renderedHTML[pos:]
			}
		} else {
			renderedHTML = snippet + renderedHTML
		}
	}

	// Guarantee visible CAN-SPAM / GDPR compliance unsubscribe footer
	if !hasUnsubPlaceholder && !strings.Contains(renderedHTML, unsubURL) {
		footer := fmt.Sprintf(
			`<div style="max-width:640px;margin:16px auto 0 auto;padding:12px 16px;text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.6;color:#71717a;">`+
				`You are receiving this email from Vcocnc Spare Parts because you registered, ordered, or inquired on <a href="%s" style="color:#52525b;">www.vcocncspare.com</a>.<br/>`+
				`<a href="%s" style="color:#52525b;text-decoration:underline;">Unsubscribe from marketing emails</a>`+
				`</div>`,
			siteURL, unsubURL,
		)
		if idx := strings.LastIndex(strings.ToLower(renderedHTML), "</body>"); idx >= 0 {
			renderedHTML = renderedHTML[:idx] + footer + renderedHTML[idx:]
		} else {
			renderedHTML += footer
		}
	}

	renderedText := strings.TrimSpace(rawText)
	if renderedText == "" {
		renderedText = htmlToPlainFallback(renderedHTML)
	} else {
		renderedText = applyVars(renderedText, false)
	}
	if !strings.Contains(renderedText, unsubURL) {
		renderedText += "\n\n---\nUnsubscribe: " + unsubURL
	}
	return renderedHTML, renderedText
}

// LaunchCampaignAsync dispatches pending campaign recipients in a background goroutine
// paced at ~2 emails/sec to stay safely inside Resend/SMTP rate limits and VPS resource budgets.
func LaunchCampaignAsync(db *gorm.DB, campaignID uint) {
	go func() {
		defer func() {
			if r := recover(); r != nil {
				log.Printf("email campaign %d panic recovered: %v", campaignID, r)
			}
		}()

		var camp models.EmailCampaign
		if err := db.First(&camp, campaignID).Error; err != nil {
			return
		}
		setting, err := GetOrCreateEmailSetting(db)
		if err != nil || !setting.Enabled || !setting.MarketingEnabled {
			now := time.Now()
			_ = db.Model(&models.EmailCampaign{}).Where("id = ?", campaignID).Updates(map[string]any{
				"status":       "failed",
				"completed_at": &now,
			}).Error
			return
		}

		now := time.Now()
		_ = db.Model(&models.EmailCampaign{}).Where("id = ?", campaignID).Updates(map[string]any{
			"status":     "sending",
			"started_at": &now,
		}).Error

		var recipients []models.EmailCampaignRecipient
		if err := db.Where("campaign_id = ? AND status = ?", campaignID, "pending").Order("id ASC").Find(&recipients).Error; err != nil {
			return
		}

		for i, rec := range recipients {
			// Re-check suppression list right before sending (handles mid-campaign opt-outs)
			var unsub models.EmailUnsubscribe
			if err := db.Select("id").Where("email = ?", rec.Email).First(&unsub).Error; err == nil {
				_ = db.Model(&models.EmailCampaignRecipient{}).Where("id = ?", rec.ID).Updates(map[string]any{
					"status":        "skipped_unsubscribed",
					"error_message": "recipient unsubscribed",
				}).Error
				_ = db.Model(&models.EmailCampaign{}).Where("id = ?", campaignID).
					UpdateColumn("skipped_count", gorm.Expr("skipped_count + 1")).Error
				continue
			}

			unsubURL := BuildUnsubscribeURL(rec.Email, campaignID)
			contact := AudienceContact{
				Email:    rec.Email,
				FullName: rec.FullName,
				Company:  rec.Company,
				Source:   rec.Source,
			}
			htmlBody, textBody := PersonalizeMarketingContent(
				camp.HTMLContent,
				camp.TextContent,
				camp.Preheader,
				camp.UTMCampaign,
				contact,
				unsubURL,
			)
			subj := strings.NewReplacer(
				"{{full_name}}", func() string {
					if strings.TrimSpace(rec.FullName) != "" {
						return strings.TrimSpace(rec.FullName)
					}
					return "Valued Partner"
				}(),
				"{{company}}", strings.TrimSpace(rec.Company),
			).Replace(camp.Subject)

			listUnsub := fmt.Sprintf("<%s>", unsubURL)
			if strings.TrimSpace(setting.ReplyTo) != "" {
				listUnsub = fmt.Sprintf("<%s>, <mailto:%s?subject=unsubscribe>", unsubURL, strings.TrimSpace(setting.ReplyTo))
			}
			headers := map[string]string{
				"X-Entity-Ref-ID":       fmt.Sprintf("campaign:%d:%d", campaignID, rec.ID),
				"List-Unsubscribe":      listUnsub,
				"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
				"Precedence":            "bulk",
			}

			msgID, sendErr := SendEmailWithResult(db, EmailSendOptions{
				To:      rec.Email,
				Subject: subj,
				HTML:    htmlBody,
				Text:    textBody,
				Headers: headers,
			})
			sentTime := time.Now()
			if sendErr != nil {
				errMsg := sendErr.Error()
				if len(errMsg) > 500 {
					errMsg = errMsg[:500]
				}
				_ = db.Model(&models.EmailCampaignRecipient{}).Where("id = ?", rec.ID).Updates(map[string]any{
					"status":        "failed",
					"error_message": errMsg,
				}).Error
				_ = db.Model(&models.EmailCampaign{}).Where("id = ?", campaignID).
					UpdateColumn("failed_count", gorm.Expr("failed_count + 1")).Error
			} else {
				_ = db.Model(&models.EmailCampaignRecipient{}).Where("id = ?", rec.ID).Updates(map[string]any{
					"status":              "sent",
					"provider_message_id": msgID,
					"error_message":       "",
					"sent_at":             &sentTime,
				}).Error
				_ = db.Model(&models.EmailCampaign{}).Where("id = ?", campaignID).
					UpdateColumn("sent_count", gorm.Expr("sent_count + 1")).Error
			}

			// Pace at ~2 emails/sec to respect Resend API limits & avoid server load spikes
			if i < len(recipients)-1 {
				time.Sleep(500 * time.Millisecond)
			}
		}

		// Recalculate exact final counts and status
		var counts []struct {
			Status string
			Cnt    int
		}
		_ = db.Model(&models.EmailCampaignRecipient{}).
			Select("status, COUNT(*) AS cnt").
			Where("campaign_id = ?", campaignID).
			Group("status").
			Scan(&counts).Error
		sentTotal, failedTotal, skippedTotal := 0, 0, 0
		for _, r := range counts {
			switch r.Status {
			case "sent":
				sentTotal = r.Cnt
			case "failed":
				failedTotal = r.Cnt
			case "skipped_unsubscribed":
				skippedTotal = r.Cnt
			}
		}
		finalStatus := "completed"
		if failedTotal > 0 && sentTotal == 0 {
			finalStatus = "failed"
		} else if failedTotal > 0 {
			finalStatus = "partial"
		}
		doneAt := time.Now()
		_ = db.Model(&models.EmailCampaign{}).Where("id = ?", campaignID).Updates(map[string]any{
			"status":        finalStatus,
			"sent_count":    sentTotal,
			"failed_count":  failedTotal,
			"skipped_count": skippedTotal,
			"completed_at":  &doneAt,
		}).Error
	}()
}
