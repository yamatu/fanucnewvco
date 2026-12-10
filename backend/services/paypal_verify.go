package services

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"fanuc-backend/models"

	"gorm.io/gorm"
)

var paypalVerifyHTTPClient = &http.Client{Timeout: 12 * time.Second}

// VerifyPayPalOrderServerSide verifies a PayPal order against PayPal's REST API
// whenever PAYPAL_CLIENT_SECRET is configured in the environment.
// Returns (verifiedByAPI, err). If PAYPAL_CLIENT_SECRET is unset, returns (false, nil).
func VerifyPayPalOrderServerSide(ctx context.Context, db *gorm.DB, paypalOrderID string, expectedAmount float64, expectedCurrency string) (bool, error) {
	secret := strings.TrimSpace(os.Getenv("PAYPAL_CLIENT_SECRET"))
	if secret == "" {
		return false, nil
	}
	paypalOrderID = strings.TrimSpace(paypalOrderID)
	if paypalOrderID == "" {
		return false, errors.New("missing PayPal order ID")
	}

	var setting models.PayPalSetting
	if err := db.First(&setting, 1).Error; err != nil {
		return false, fmt.Errorf("failed to load PayPal settings: %w", err)
	}
	mode := strings.ToLower(strings.TrimSpace(setting.Mode))
	baseURL := "https://api-m.sandbox.paypal.com"
	clientID := strings.TrimSpace(setting.ClientIDSandbox)
	if mode == "live" {
		baseURL = "https://api-m.paypal.com"
		clientID = strings.TrimSpace(setting.ClientIDLive)
	}
	if envClientID := strings.TrimSpace(os.Getenv("PAYPAL_CLIENT_ID")); envClientID != "" {
		clientID = envClientID
	}
	if clientID == "" {
		return false, errors.New("PayPal client ID not configured")
	}

	// 1. Obtain OAuth2 access token
	form := url.Values{}
	form.Set("grant_type", "client_credentials")
	tokenReq, err := http.NewRequestWithContext(ctx, http.MethodPost, baseURL+"/v1/oauth2/token", strings.NewReader(form.Encode()))
	if err != nil {
		return false, err
	}
	tokenReq.SetBasicAuth(clientID, secret)
	tokenReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	tokenResp, err := paypalVerifyHTTPClient.Do(tokenReq)
	if err != nil {
		return false, fmt.Errorf("PayPal OAuth request failed: %w", err)
	}
	defer tokenResp.Body.Close()
	if tokenResp.StatusCode != http.StatusOK {
		return false, fmt.Errorf("PayPal OAuth returned HTTP %d", tokenResp.StatusCode)
	}
	var tokenBody struct {
		AccessToken string `json:"access_token"`
	}
	if err := json.NewDecoder(io.LimitReader(tokenResp.Body, 1<<20)).Decode(&tokenBody); err != nil || tokenBody.AccessToken == "" {
		return false, errors.New("invalid PayPal OAuth response")
	}

	// 2. Fetch order details from PayPal
	ordReq, err := http.NewRequestWithContext(ctx, http.MethodGet, baseURL+"/v2/checkout/orders/"+url.PathEscape(paypalOrderID), nil)
	if err != nil {
		return false, err
	}
	ordReq.Header.Set("Authorization", "Bearer "+tokenBody.AccessToken)
	ordResp, err := paypalVerifyHTTPClient.Do(ordReq)
	if err != nil {
		return false, fmt.Errorf("PayPal order lookup failed: %w", err)
	}
	defer ordResp.Body.Close()
	if ordResp.StatusCode != http.StatusOK {
		return false, fmt.Errorf("PayPal order lookup returned HTTP %d", ordResp.StatusCode)
	}

	var ppOrder struct {
		Status        string `json:"status"`
		PurchaseUnits []struct {
			Amount struct {
				CurrencyCode string `json:"currency_code"`
				Value        string `json:"value"`
			} `json:"amount"`
			Payments struct {
				Captures []struct {
					Status string `json:"status"`
					Amount struct {
						CurrencyCode string `json:"currency_code"`
						Value        string `json:"value"`
					} `json:"amount"`
				} `json:"captures"`
			} `json:"payments"`
		} `json:"purchase_units"`
	}
	if err := json.NewDecoder(io.LimitReader(ordResp.Body, 2<<20)).Decode(&ppOrder); err != nil {
		return false, fmt.Errorf("failed to parse PayPal order: %w", err)
	}
	if !strings.EqualFold(ppOrder.Status, "COMPLETED") {
		return false, fmt.Errorf("PayPal order status is %q, expected COMPLETED", ppOrder.Status)
	}

	var paidAmount float64
	var paidCurrency string
	for _, u := range ppOrder.PurchaseUnits {
		for _, cap := range u.Payments.Captures {
			if strings.EqualFold(cap.Status, "COMPLETED") {
				if v, err := strconv.ParseFloat(strings.TrimSpace(cap.Amount.Value), 64); err == nil {
					paidAmount += v
					if paidCurrency == "" {
						paidCurrency = cap.Amount.CurrencyCode
					}
				}
			}
		}
	}
	if paidAmount <= 0 && len(ppOrder.PurchaseUnits) > 0 {
		if v, err := strconv.ParseFloat(strings.TrimSpace(ppOrder.PurchaseUnits[0].Amount.Value), 64); err == nil {
			paidAmount = v
			paidCurrency = ppOrder.PurchaseUnits[0].Amount.CurrencyCode
		}
	}
	if expectedCurrency != "" && paidCurrency != "" && !strings.EqualFold(paidCurrency, expectedCurrency) {
		return false, fmt.Errorf("PayPal currency mismatch: got %s, expected %s", paidCurrency, expectedCurrency)
	}
	if math.Abs(paidAmount-expectedAmount) > 0.02 {
		return false, fmt.Errorf("PayPal amount mismatch: got %.2f, expected %.2f", paidAmount, expectedAmount)
	}
	return true, nil
}
