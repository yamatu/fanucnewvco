package services

import (
	"testing"

	"fanuc-backend/models"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func paymentTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	sqlDB, _ := db.DB()
	sqlDB.SetMaxOpenConns(1)
	t.Cleanup(func() { sqlDB.Close() })
	for _, sql := range []string{
		"CREATE TABLE products (id INTEGER PRIMARY KEY, stock_quantity INTEGER)",
		"CREATE TABLE orders (id INTEGER PRIMARY KEY, payment_status TEXT, payment_id TEXT, payment_method TEXT, status TEXT, updated_at DATETIME)",
		"CREATE TABLE order_items (id INTEGER PRIMARY KEY, order_id INTEGER, product_id INTEGER, quantity INTEGER)",
		"CREATE TABLE payment_transactions (id INTEGER PRIMARY KEY, order_id INTEGER, transaction_id TEXT UNIQUE, payment_method TEXT, amount REAL, currency TEXT, status TEXT, payer_id TEXT, payer_email TEXT, payment_data TEXT, created_at DATETIME, updated_at DATETIME)",
	} {
		if err := db.Exec(sql).Error; err != nil {
			t.Fatal(err)
		}
	}
	return db
}

func TestFinalizeOrderPaymentAtomicity(t *testing.T) {
	db := paymentTestDB(t)
	db.Exec("INSERT INTO products VALUES (1, 5), (2, 1)")
	db.Exec("INSERT INTO orders (id, payment_status, status) VALUES (1, 'pending', 'pending')")
	db.Exec("INSERT INTO order_items VALUES (1, 1, 1, 2), (2, 1, 2, 2)")
	payment := func() error {
		return FinalizeOrderPayment(db, 1, "test-payment", "paypal", &models.PaymentTransaction{TransactionID: "test-capture", PaymentMethod: "paypal", Status: "completed"})
	}
	if payment() == nil {
		t.Fatal("insufficient stock must fail")
	}
	var stock int
	db.Raw("SELECT stock_quantity FROM products WHERE id = 1").Scan(&stock)
	if stock != 5 {
		t.Fatalf("stock changed after rollback: %d", stock)
	}
	var count int64
	db.Model(&models.PaymentTransaction{}).Count(&count)
	if count != 0 {
		t.Fatal("failed payment persisted")
	}
	db.Exec("UPDATE products SET stock_quantity = 3 WHERE id = 2")
	if err := payment(); err != nil {
		t.Fatal(err)
	}
	if err := payment(); err != nil {
		t.Fatalf("retry should succeed: %v", err)
	}
	db.Raw("SELECT stock_quantity FROM products WHERE id = 1").Scan(&stock)
	if stock != 3 {
		t.Fatalf("stock deducted more than once: %d", stock)
	}
	db.Model(&models.PaymentTransaction{}).Count(&count)
	if count != 1 {
		t.Fatalf("duplicate transaction persisted: %d", count)
	}
	db.Exec("INSERT INTO orders (id, payment_status, status) VALUES (2, 'pending', 'pending')")
	db.Exec("INSERT INTO order_items VALUES (3, 2, 1, 1)")
	err := FinalizeOrderPayment(db, 2, "another-payment", "paypal", &models.PaymentTransaction{TransactionID: "test-capture", PaymentMethod: "paypal", Status: "completed"})
	if err == nil {
		t.Fatal("duplicate capture must fail")
	}
	db.Raw("SELECT stock_quantity FROM products WHERE id = 1").Scan(&stock)
	if stock != 3 {
		t.Fatalf("stock changed after transaction conflict: %d", stock)
	}
}
