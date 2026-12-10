package controllers

import (
	"net/http"
	"strconv"
	"time"

	"fanuc-backend/config"
	"fanuc-backend/models"

	"github.com/gin-gonic/gin"
)

type DashboardController struct{}

func NewDashboardController() *DashboardController {
	return &DashboardController{}
}

type DashboardStats struct {
	TotalProducts      int64   `json:"total_products"`
	ActiveProducts     int64   `json:"active_products"`
	FeaturedProducts   int64   `json:"featured_products"`
	TotalCategories    int64   `json:"total_categories"`
	TotalOrders        int64   `json:"total_orders"`
	PendingOrders      int64   `json:"pending_orders"`
	CompletedOrders    int64   `json:"completed_orders"`
	MonthlyOrders      int64   `json:"monthly_orders"`
	TotalRevenue       float64 `json:"total_revenue"`
	MonthlyRevenue     float64 `json:"monthly_revenue"`
	TotalUsers         int64   `json:"total_users"`
	ActiveUsers        int64   `json:"active_users"`
	TotalBanners       int64   `json:"total_banners"`
	TotalPurchaseLinks int64   `json:"total_purchase_links"`
}

type RecentOrder struct {
	ID            uint      `json:"id"`
	OrderNumber   string    `json:"order_number"`
	CustomerName  string    `json:"customer_name"`
	CustomerEmail string    `json:"customer_email"`
	TotalAmount   float64   `json:"total_amount"`
	Status        string    `json:"status"`
	CreatedAt     time.Time `json:"created_at"`
}

type TopProduct struct {
	ID        uint    `json:"id"`
	Name      string  `json:"name"`
	SKU       string  `json:"sku"`
	Price     float64 `json:"price"`
	TotalSold int64   `json:"total_sold"`
	Revenue   float64 `json:"revenue"`
}

type RevenueData struct {
	Month   string  `json:"month"`
	Revenue float64 `json:"revenue"`
	Orders  int64   `json:"orders"`
}

// GetDashboardStats returns consolidated dashboard KPIs using conditional aggregation
// instead of 14 sequential full-table scans.
func (c *DashboardController) GetDashboardStats(ctx *gin.Context) {
	db := config.GetDB()
	now := time.Now()
	startOfMonth := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location())

	var stats DashboardStats

	// 1) Consolidated product counts (1 scan instead of 3)
	var prodAgg struct {
		Total    int64
		Active   int64
		Featured int64
	}
	if err := db.Raw(`
		SELECT
			COUNT(*) AS total,
			COALESCE(SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END), 0) AS active,
			COALESCE(SUM(CASE WHEN is_featured = 1 THEN 1 ELSE 0 END), 0) AS featured
		FROM products
	`).Scan(&prodAgg).Error; err != nil {
		ctx.JSON(http.StatusInternalServerError, models.APIResponse{Success: false, Message: "Failed to get products count", Error: err.Error()})
		return
	}
	stats.TotalProducts = prodAgg.Total
	stats.ActiveProducts = prodAgg.Active
	stats.FeaturedProducts = prodAgg.Featured

	// 2) Consolidated order & revenue aggregation (1 scan instead of 6)
	var ordAgg struct {
		PaidOrders     int64
		PendingOrders  int64
		MonthlyOrders  int64
		TotalRevenue   float64
		MonthlyRevenue float64
	}
	if err := db.Raw(`
		SELECT
			COALESCE(SUM(CASE WHEN payment_status = 'paid' AND status <> 'cancelled' THEN 1 ELSE 0 END), 0) AS paid_orders,
			COALESCE(SUM(CASE WHEN payment_status <> 'paid' AND status <> 'cancelled' THEN 1 ELSE 0 END), 0) AS pending_orders,
			COALESCE(SUM(CASE WHEN payment_status = 'paid' AND status <> 'cancelled' AND created_at >= ? THEN 1 ELSE 0 END), 0) AS monthly_orders,
			COALESCE(SUM(CASE WHEN payment_status = 'paid' AND status <> 'cancelled' THEN total_amount ELSE 0 END), 0) AS total_revenue,
			COALESCE(SUM(CASE WHEN payment_status = 'paid' AND status <> 'cancelled' AND created_at >= ? THEN total_amount ELSE 0 END), 0) AS monthly_revenue
		FROM orders
	`, startOfMonth, startOfMonth).Scan(&ordAgg).Error; err != nil {
		ctx.JSON(http.StatusInternalServerError, models.APIResponse{Success: false, Message: "Failed to get order statistics", Error: err.Error()})
		return
	}
	stats.TotalOrders = ordAgg.PaidOrders
	stats.CompletedOrders = ordAgg.PaidOrders
	stats.PendingOrders = ordAgg.PendingOrders
	stats.MonthlyOrders = ordAgg.MonthlyOrders
	stats.TotalRevenue = ordAgg.TotalRevenue
	stats.MonthlyRevenue = ordAgg.MonthlyRevenue

	// 3) Consolidated admin users counts (1 query instead of 2)
	var userAgg struct {
		Total  int64
		Active int64
	}
	if err := db.Raw(`
		SELECT
			COUNT(*) AS total,
			COALESCE(SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END), 0) AS active
		FROM admin_users
	`).Scan(&userAgg).Error; err != nil {
		ctx.JSON(http.StatusInternalServerError, models.APIResponse{Success: false, Message: "Failed to get users count", Error: err.Error()})
		return
	}
	stats.TotalUsers = userAgg.Total
	stats.ActiveUsers = userAgg.Active

	// 4) Lightweight small-table counts
	_ = db.Model(&models.Category{}).Count(&stats.TotalCategories).Error
	_ = db.Model(&models.Banner{}).Count(&stats.TotalBanners).Error
	_ = db.Model(&models.PurchaseLink{}).Count(&stats.TotalPurchaseLinks).Error

	ctx.JSON(http.StatusOK, models.APIResponse{
		Success: true,
		Message: "Dashboard statistics retrieved successfully",
		Data:    stats,
	})
}

func (c *DashboardController) GetRecentOrders(ctx *gin.Context) {
	db := config.GetDB()
	limitStr := ctx.DefaultQuery("limit", "5")
	limit, err := strconv.Atoi(limitStr)
	if err != nil || limit <= 0 || limit > 50 {
		limit = 5
	}
	includePending := ctx.DefaultQuery("include_pending", "false") == "true"

	var orders []models.Order
	q := db.Select("id, order_number, customer_name, customer_email, total_amount, status, created_at").
		Order("created_at DESC").
		Limit(limit)
	if !includePending {
		q = q.Where("payment_status = ?", "paid").Where("status <> ?", "cancelled")
	}
	if err := q.Find(&orders).Error; err != nil {
		ctx.JSON(http.StatusInternalServerError, models.APIResponse{Success: false, Message: "Failed to get recent orders", Error: err.Error()})
		return
	}

	recentOrders := make([]RecentOrder, len(orders))
	for i, order := range orders {
		recentOrders[i] = RecentOrder{
			ID:            order.ID,
			OrderNumber:   order.OrderNumber,
			CustomerName:  order.CustomerName,
			CustomerEmail: order.CustomerEmail,
			TotalAmount:   order.TotalAmount,
			Status:        order.Status,
			CreatedAt:     order.CreatedAt,
		}
	}

	ctx.JSON(http.StatusOK, models.APIResponse{
		Success: true,
		Message: "Recent orders retrieved successfully",
		Data:    recentOrders,
	})
}

func (c *DashboardController) GetTopProducts(ctx *gin.Context) {
	db := config.GetDB()
	limitStr := ctx.DefaultQuery("limit", "5")
	limit, err := strconv.Atoi(limitStr)
	if err != nil || limit <= 0 || limit > 50 {
		limit = 5
	}
	daysStr := ctx.DefaultQuery("days", "30")
	days, err := strconv.Atoi(daysStr)
	if err != nil || days < 0 || days > 3650 {
		days = 30
	}
	var since time.Time
	if days > 0 {
		since = time.Now().AddDate(0, 0, -days)
	}

	topProducts := []TopProduct{}
	query := db.Table("order_items").
		Select(
			"products.id AS id, products.name AS name, products.sku AS sku, products.price AS price, "+
				"COALESCE(SUM(order_items.quantity), 0) AS total_sold, "+
				"COALESCE(SUM(order_items.total_price), 0) AS revenue",
		).
		Joins("JOIN orders ON orders.id = order_items.order_id").
		Joins("JOIN products ON products.id = order_items.product_id").
		Where("orders.payment_status = ?", "paid").
		Where("orders.status <> ?", "cancelled")
	if days > 0 {
		query = query.Where("orders.created_at >= ?", since)
	}
	if err := query.
		Group("products.id, products.name, products.sku, products.price").
		Order("total_sold DESC, revenue DESC").
		Limit(limit).
		Scan(&topProducts).Error; err != nil {
		ctx.JSON(http.StatusInternalServerError, models.APIResponse{Success: false, Message: "Failed to get top products", Error: err.Error()})
		return
	}

	ctx.JSON(http.StatusOK, models.APIResponse{
		Success: true,
		Message: "Top products retrieved successfully",
		Data:    topProducts,
	})
}

// GetRevenueData returns time-bucketed revenue in 1 grouped SQL query
// (previously ran 60 sequential SQL queries for the 30-day default window).
func (c *DashboardController) GetRevenueData(ctx *gin.Context) {
	db := config.GetDB()
	period := ctx.DefaultQuery("period", "month")
	now := time.Now()

	type bucketRow struct {
		Bucket  string  `gorm:"column:bucket"`
		Revenue float64 `gorm:"column:revenue"`
		Orders  int64   `gorm:"column:orders"`
	}

	var rows []bucketRow
	revenueData := make([]RevenueData, 0, 30)

	switch period {
	case "year":
		startMonth := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location()).AddDate(0, -11, 0)
		_ = db.Raw(`
			SELECT DATE_FORMAT(created_at, '%Y-%m') AS bucket,
			       COALESCE(SUM(total_amount), 0) AS revenue,
			       COUNT(*) AS orders
			FROM orders
			WHERE payment_status = 'paid' AND status <> 'cancelled' AND created_at >= ?
			GROUP BY bucket
		`, startMonth).Scan(&rows).Error

		byBucket := make(map[string]bucketRow, len(rows))
		for _, r := range rows {
			byBucket[r.Bucket] = r
		}
		for i := 11; i >= 0; i-- {
			d := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location()).AddDate(0, -i, 0)
			key := d.Format("2006-01")
			r := byBucket[key]
			revenueData = append(revenueData, RevenueData{
				Month:   d.Format("Jan 2006"),
				Revenue: r.Revenue,
				Orders:  r.Orders,
			})
		}
	default:
		days := 30
		if period == "week" {
			days = 7
		}
		startDay := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location()).AddDate(0, 0, -(days - 1))
		_ = db.Raw(`
			SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS bucket,
			       COALESCE(SUM(total_amount), 0) AS revenue,
			       COUNT(*) AS orders
			FROM orders
			WHERE payment_status = 'paid' AND status <> 'cancelled' AND created_at >= ?
			GROUP BY bucket
		`, startDay).Scan(&rows).Error

		byBucket := make(map[string]bucketRow, len(rows))
		for _, r := range rows {
			byBucket[r.Bucket] = r
		}
		for i := days - 1; i >= 0; i-- {
			d := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location()).AddDate(0, 0, -i)
			key := d.Format("2006-01-02")
			r := byBucket[key]
			revenueData = append(revenueData, RevenueData{
				Month:   d.Format("Jan 02"),
				Revenue: r.Revenue,
				Orders:  r.Orders,
			})
		}
	}

	ctx.JSON(http.StatusOK, models.APIResponse{
		Success: true,
		Message: "Revenue data retrieved successfully",
		Data:    revenueData,
	})
}
