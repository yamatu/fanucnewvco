package services

import (
	"errors"

	"fanuc-backend/models"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// FinalizeOrderPayment persists a payment and stock changes as a single unit.
func FinalizeOrderPayment(db *gorm.DB, orderID uint, paymentID, method string, transaction *models.PaymentTransaction) error {
	return db.Transaction(func(tx *gorm.DB) error {
		var order models.Order
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&order, orderID).Error; err != nil {
			return err
		}
		if order.PaymentStatus == "paid" {
			if order.PaymentID == paymentID && paymentID != "" {
				return nil
			}
			return errors.New("order already paid")
		}
		if order.Status == "cancelled" {
			return errors.New("order cancelled")
		}
		var items []models.OrderItem
		if err := tx.Where("order_id = ?", order.ID).Order("product_id ASC").Find(&items).Error; err != nil {
			return err
		}
		if len(items) == 0 {
			return errors.New("order has no items")
		}
		for _, item := range items {
			if item.Quantity < 1 {
				return errors.New("invalid order quantity")
			}
			result := tx.Model(&models.Product{}).
				Where("id = ? AND stock_quantity >= ?", item.ProductID, item.Quantity).
				UpdateColumn("stock_quantity", gorm.Expr("stock_quantity - ?", item.Quantity))
			if result.Error != nil {
				return result.Error
			}
			if result.RowsAffected != 1 {
				return errors.New("insufficient product stock")
			}
		}
		transaction.OrderID = order.ID
		if err := tx.Create(transaction).Error; err != nil {
			return err
		}
		return tx.Model(&order).Updates(map[string]interface{}{
			"payment_status": "paid", "payment_id": paymentID,
			"payment_method": method, "status": "confirmed",
		}).Error
	})
}
