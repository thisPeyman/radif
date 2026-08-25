package main

import (
	"net/http"
	"strings"
	"time"

	"github.com/labstack/echo/v4"
	"gorm.io/gorm"
)

var confirmedOrderStatuses = []string{"paid", "preparing", "shipped"}

type reportTopProduct struct {
	ID       uint   `json:"id"`
	Name     string `json:"name"`
	Quantity int64  `json:"quantity"`
}

type shopReportResponse struct {
	OrderCount          int64              `json:"orderCount"`
	ConfirmedOrderCount int64              `json:"confirmedOrderCount"`
	ConfirmedOrderValue int64              `json:"confirmedOrderValue"`
	AverageOrderValue   int64              `json:"averageOrderValue"`
	StatusCounts        map[string]int64   `json:"statusCounts"`
	TopProducts         []reportTopProduct `json:"topProducts"`
}

func shopReport(db *gorm.DB) echo.HandlerFunc {
	return func(c echo.Context) error {
		shop := c.Get(shopContextKey).(*Shop)
		from, to, ranged, err := reportRange(c)
		if err != nil {
			return err
		}
		orders := func(query *gorm.DB) *gorm.DB {
			query = query.Where("shop_id = ?", shop.ID)
			if ranged {
				query = query.Where("created_at >= ? AND created_at < ?", from, to)
			}
			return query
		}
		var summary struct {
			OrderCount          int64
			ConfirmedOrderCount int64
			ConfirmedOrderValue int64
		}
		if err := orders(db.Model(&Order{})).
			Select("COUNT(*) AS order_count, COUNT(*) FILTER (WHERE status IN ?) AS confirmed_order_count, COALESCE(SUM(amount) FILTER (WHERE status IN ?), 0) AS confirmed_order_value", confirmedOrderStatuses, confirmedOrderStatuses).
			Scan(&summary).Error; err != nil {
			return err
		}

		statusCounts := make(map[string]int64, len(validOrderStatuses))
		for status := range validOrderStatuses {
			statusCounts[status] = 0
		}
		var counts []struct {
			Status string
			Count  int64
		}
		if err := orders(db.Model(&Order{})).Select("status, COUNT(*) AS count").Group("status").Scan(&counts).Error; err != nil {
			return err
		}
		for _, count := range counts {
			statusCounts[count.Status] = count.Count
		}

		topProducts := make([]reportTopProduct, 0)
		products := db.Table("order_items").
			Select("products.id, products.name, SUM(order_items.quantity) AS quantity").
			Joins("JOIN orders ON orders.id = order_items.order_id").
			Joins("JOIN products ON products.id = order_items.product_id").
			Where("orders.shop_id = ? AND orders.status IN ?", shop.ID, confirmedOrderStatuses)
		if ranged {
			products = products.Where("orders.created_at >= ? AND orders.created_at < ?", from, to)
		}
		if err := products.
			Group("products.id, products.name").
			Order("quantity DESC, products.id ASC").
			Limit(5).
			Scan(&topProducts).Error; err != nil {
			return err
		}

		average := int64(0)
		if summary.ConfirmedOrderCount > 0 {
			average = summary.ConfirmedOrderValue / summary.ConfirmedOrderCount
		}
		return c.JSON(http.StatusOK, shopReportResponse{
			OrderCount:          summary.OrderCount,
			ConfirmedOrderCount: summary.ConfirmedOrderCount,
			ConfirmedOrderValue: summary.ConfirmedOrderValue,
			AverageOrderValue:   average,
			StatusCounts:        statusCounts,
			TopProducts:         topProducts,
		})
	}
}

func reportRange(c echo.Context) (time.Time, time.Time, bool, error) {
	fromValue, toValue := strings.TrimSpace(c.QueryParam("from")), strings.TrimSpace(c.QueryParam("to"))
	if fromValue == "" && toValue == "" {
		return time.Time{}, time.Time{}, false, nil
	}
	if fromValue == "" || toValue == "" {
		return time.Time{}, time.Time{}, false, echo.NewHTTPError(http.StatusBadRequest, "بازه گزارش معتبر نیست.")
	}
	location, err := time.LoadLocation("Asia/Tehran")
	if err != nil {
		location = iranTime
	}
	from, fromErr := time.ParseInLocation("2006-01-02", fromValue, location)
	to, toErr := time.ParseInLocation("2006-01-02", toValue, location)
	if fromErr != nil || toErr != nil || !from.Before(to) || to.After(from.AddDate(0, 0, 32)) {
		return time.Time{}, time.Time{}, false, echo.NewHTTPError(http.StatusBadRequest, "بازه گزارش معتبر نیست.")
	}
	return from, to, true, nil
}
