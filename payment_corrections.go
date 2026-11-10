package main

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/labstack/echo/v4"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func correctInitialPayment(db *gorm.DB, cfg config) echo.HandlerFunc {
	return func(c echo.Context) error {
		var input struct {
			Amount int64 `json:"amount"`
		}
		c.Request().Body = http.MaxBytesReader(c.Response(), c.Request().Body, 4096)
		decoder := json.NewDecoder(c.Request().Body)
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&input); err != nil {
			return echo.NewHTTPError(400, "مبلغ معتبر نیست.")
		}
		if err := decoder.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
			return echo.NewHTTPError(400, "اطلاعات معتبر نیست.")
		}
		admin := c.Get(adminContextKey).(*Admin)
		var id uint
		err := db.Transaction(func(tx *gorm.DB) error {
			order, err := findAdminOrder(tx.Clauses(clause.Locking{Strength: "UPDATE", Table: clause.Table{Name: "orders"}}), admin.ID, parseOrderID(c))
			if err != nil {
				return err
			}
			id = order.ID
			if input.Amount <= 0 || input.Amount > order.Amount {
				return echo.NewHTTPError(400, "مبلغ دریافتی معتبر نیست.")
			}
			if order.CustomerSubmittedAt == nil || order.ReceiptFilePath == "" || order.ReceiptRejectionReason != "" || order.FinalReceiptFilePath != "" || order.FinalPaymentConfirmedAt != nil || (order.Status != waitingPaymentStatus && order.Status != "paid" && order.Status != "preparing" && order.Status != "shipped") || (input.Amount == order.Amount && order.FinalPaymentRequestedAt != nil) {
				return echo.NewHTTPError(409, "امکان اصلاح پرداخت وجود ندارد.")
			}
			var initial *int64
			if input.Amount < order.Amount {
				initial = &input.Amount
			}
			previousAmount := order.InitialPaymentAmount
			updates := map[string]any{"initial_payment_amount": initial}
			if err := tx.Model(&order).Updates(updates).Error; err != nil {
				return err
			}
			return recordPilotEvent(tx, PilotEvent{EventName: "initial_payment_corrected", OrderID: &order.ID, ShopID: &order.ShopID, AdminID: &admin.ID}, map[string]any{"previousAmount": previousAmount, "amount": input.Amount})
		})
		if err != nil {
			return err
		}
		order, err := findAdminOrder(db, admin.ID, id)
		if err != nil {
			return err
		}
		return adminOrderResponse(c, cfg, order)
	}
}

func rejectReceipt(db *gorm.DB, cfg config, final bool) echo.HandlerFunc {
	return func(c echo.Context) error {
		var input struct {
			Reason string `json:"reason"`
		}
		c.Request().Body = http.MaxBytesReader(c.Response(), c.Request().Body, 4096)
		decoder := json.NewDecoder(c.Request().Body)
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&input); err != nil {
			return echo.NewHTTPError(400, "دلیل معتبر نیست.")
		}
		input.Reason = strings.TrimSpace(input.Reason)
		if len([]rune(input.Reason)) == 0 || len([]rune(input.Reason)) > 500 {
			return echo.NewHTTPError(400, "دلیل رد رسید را وارد کنید (حداکثر ۵۰۰ حرف).")
		}
		if err := decoder.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
			return echo.NewHTTPError(400, "اطلاعات معتبر نیست.")
		}
		admin := c.Get(adminContextKey).(*Admin)
		id := parseOrderID(c)
		err := db.Transaction(func(tx *gorm.DB) error {
			order, err := findAdminOrder(tx.Clauses(clause.Locking{Strength: "UPDATE", Table: clause.Table{Name: "orders"}}), admin.ID, id)
			if err != nil {
				return err
			}
			field, file := "receipt_rejection_reason", order.ReceiptFilePath
			if final {
				field, file = "final_receipt_rejection_reason", order.FinalReceiptFilePath
				if order.FinalPaymentConfirmedAt != nil || order.FinalPaymentRequestedAt == nil {
					return echo.NewHTTPError(409, "امکان رد رسید وجود ندارد.")
				}
			} else {
				var count int64
				if err := tx.Model(&OrderStatusHistory{}).Where("order_id = ? AND new_status = 'paid'", order.ID).Count(&count).Error; err != nil {
					return err
				}
				if order.Status != waitingPaymentStatus || count > 0 {
					return echo.NewHTTPError(409, "امکان رد رسید تأیید شده وجود ندارد.")
				}
			}
			if file == "" || order.Status == "cancelled" {
				return echo.NewHTTPError(409, "رسیدی برای بررسی وجود ندارد.")
			}
			if err := tx.Model(&order).Update(field, input.Reason).Error; err != nil {
				return err
			}
			return recordPilotEvent(tx, PilotEvent{EventName: "receipt_rejected", OrderID: &order.ID, ShopID: &order.ShopID, AdminID: &admin.ID}, map[string]any{"final": final, "receiptID": file, "reason": input.Reason})
		})
		if err != nil {
			return err
		}
		order, err := findAdminOrder(db, admin.ID, id)
		if err != nil {
			return err
		}
		return adminOrderResponse(c, cfg, order)
	}
}

func replaceInitialReceipt(db *gorm.DB, cfg config) echo.HandlerFunc {
	return func(c echo.Context) error {
		max := cfg.maxReceiptBytes
		if max <= 0 {
			max = 5 << 20
		}
		c.Request().Body = http.MaxBytesReader(c.Response(), c.Request().Body, max+(1<<20))
		if err := c.Request().ParseMultipartForm(1 << 20); err != nil {
			return echo.NewHTTPError(400, "تصویر رسید معتبر نیست.")
		}
		defer c.Request().MultipartForm.RemoveAll()
		files := c.Request().MultipartForm.File["receipt"]
		if len(files) != 1 {
			return echo.NewHTTPError(400, "یک تصویر رسید انتخاب کنید.")
		}
		receipt, err := prepareReceipt(cfg, files[0])
		if err != nil {
			return err
		}
		defer func() { receipt.discard() }()
		var updated Order
		err = db.Transaction(func(tx *gorm.DB) error {
			order, err := findPublicOrder(tx.Clauses(clause.Locking{Strength: "UPDATE"}), c.Param("token"))
			if err != nil {
				return err
			}
			if order.Status != waitingPaymentStatus || order.ReceiptRejectionReason == "" {
				return echo.NewHTTPError(409, "امکان جایگزینی رسید وجود ندارد.")
			}
			if err := receipt.commit(); err != nil {
				return err
			}
			previousReceiptID := order.ReceiptFilePath
			if err := tx.Model(&order).Updates(map[string]any{"receipt_file_path": receipt.storedName, "receipt_rejection_reason": ""}).Error; err != nil {
				return err
			}
			if err := recordPilotEvent(tx, PilotEvent{EventName: "receipt_replaced", OrderID: &order.ID, ShopID: &order.ShopID}, map[string]any{"previousReceiptID": previousReceiptID, "receiptID": receipt.storedName}); err != nil {
				return err
			}
			updated, err = findPublicOrder(tx, c.Param("token"))
			return err
		})
		if err != nil {
			return err
		}
		receipt = nil
		return publicOrderResponse(c, http.StatusOK, updated)
	}
}

func parseOrderID(c echo.Context) uint {
	id, _ := strconv.ParseUint(c.Param("orderID"), 10, 64)
	return uint(id)
}
