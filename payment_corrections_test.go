package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestPaymentCorrectionsAndReplacement(t *testing.T) {
	db, e, cfg, _ := newAuthTestServer(t)
	cookie := loginCookie(t, e)
	var product Product
	if err := db.First(&product).Error; err != nil {
		t.Fatal(err)
	}
	created := request(e, http.MethodPost, "/api/orders", fmt.Sprintf(`{"createKey":"correction","shopId":%d,"items":[{"productId":%d,"quantity":1}],"amount":10000000,"estimatedDeliveryDate":%q}`, product.ShopID, product.ID, time.Now().AddDate(0, 0, 7).Format("2006-01-02")), testOrigin, cookie)
	if created.Code != 201 {
		t.Fatal(created.Body.String())
	}
	var result struct {
		ID          uint
		CustomerURL string
	}
	if err := json.Unmarshal(created.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	pub := "/api" + strings.TrimPrefix(result.CustomerURL, testOrigin)
	png := append([]byte("\x89PNG\r\n\x1a\n"), bytes.Repeat([]byte{0}, 32)...)
	check := func(code int, responseCode int, body string) {
		t.Helper()
		if code != responseCode {
			t.Fatalf("want %d got %d: %s", code, responseCode, body)
		}
	}
	baseForAccess := fmt.Sprintf("/api/orders/%d", result.ID)
	for _, suffix := range []string{"initial-payment/amount", "receipt/reject", "final-payment/receipt/reject"} {
		r := request(e, "POST", baseForAccess+"/"+suffix, `{"amount":3000000,"reason":"bad"}`, testOrigin, nil)
		check(401, r.Code, r.Body.String())
		r = request(e, "POST", baseForAccess+"/"+suffix, `{}`, "https://wrong.example", cookie)
		check(403, r.Code, r.Body.String())
	}
	upload := multipartRequest(e, "POST", pub+"/details", validCustomerFields(), "a.png", png)
	check(200, upload.Code, upload.Body.String())
	var original Order
	db.First(&original, result.ID)
	base := fmt.Sprintf("/api/orders/%d", result.ID)
	reject := request(e, "POST", base+"/receipt/reject", `{"reason":"تصویر اشتباه است"}`, testOrigin, cookie)
	check(200, reject.Code, reject.Body.String())
	public := request(e, "GET", pub, "", "", nil)
	if !strings.Contains(public.Body.String(), `"receiptReplacementAllowed":true`) || strings.Contains(public.Body.String(), original.ReceiptFilePath) {
		t.Fatal(public.Body.String())
	}
	queue := request(e, "GET", fmt.Sprintf("/api/shops/%d/work-queue", product.ShopID), "", "", cookie)
	if strings.Contains(queue.Body.String(), `"action":"review_initial_payment"`) {
		t.Fatal(queue.Body.String())
	}
	blocked := request(e, "PATCH", base, `{"status":"paid"}`, testOrigin, cookie)
	check(409, blocked.Code, blocked.Body.String())
	replacement := multipartRequest(e, "POST", pub+"/receipt", nil, "b.png", png)
	check(200, replacement.Code, replacement.Body.String())
	duplicate := multipartRequest(e, "POST", pub+"/receipt", nil, "b.png", png)
	check(409, duplicate.Code, duplicate.Body.String())
	if _, err := os.Stat(filepath.Join(cfg.receiptDir, original.ReceiptFilePath)); err != nil {
		t.Fatal(err)
	}
	for _, amount := range []int{0, -1, 10000001} {
		r := request(e, "POST", base+"/initial-payment/amount", fmt.Sprintf(`{"amount":%d}`, amount), testOrigin, cookie)
		check(400, r.Code, r.Body.String())
	}
	confirm := request(e, "POST", base+"/initial-payment/amount", `{"amount":5000000}`, testOrigin, cookie)
	check(200, confirm.Code, confirm.Body.String())
	if !strings.Contains(confirm.Body.String(), `"status":"waiting_payment"`) {
		t.Fatal("amount correction confirmed payment: " + confirm.Body.String())
	}
	var paidCount int64
	if err := db.Model(&OrderStatusHistory{}).Where("order_id = ? AND new_status = 'paid'", result.ID).Count(&paidCount).Error; err != nil {
		t.Fatal(err)
	}
	if paidCount != 0 {
		t.Fatal("amount correction added paid history")
	}
	unconfirmed := request(e, "POST", base+"/final-payment/request", "", testOrigin, cookie)
	check(409, unconfirmed.Code, unconfirmed.Body.String())
	paymentConfirmation := request(e, "PATCH", base, `{"status":"paid"}`, testOrigin, cookie)
	check(200, paymentConfirmation.Code, paymentConfirmation.Body.String())
	preparing := request(e, "PATCH", base, `{"status":"preparing"}`, testOrigin, cookie)
	check(200, preparing.Code, preparing.Body.String())
	final := request(e, "POST", base+"/final-payment/request", "", testOrigin, cookie)
	check(200, final.Code, final.Body.String())
	correction := request(e, "POST", base+"/initial-payment/amount", `{"amount":3000000}`, testOrigin, cookie)
	check(200, correction.Code, correction.Body.String())
	if !strings.Contains(correction.Body.String(), `"finalPaymentAmount":7000000`) || !strings.Contains(correction.Body.String(), `"status":"preparing"`) {
		t.Fatal(correction.Body.String())
	}
	finalUpload := multipartRequest(e, "POST", pub+"/final-payment/receipt", nil, "c.png", png)
	check(200, finalUpload.Code, finalUpload.Body.String())
	rejected := request(e, "POST", base+"/final-payment/receipt/reject", `{"reason":"ناخوانا"}`, testOrigin, cookie)
	check(200, rejected.Code, rejected.Body.String())
	blocked = request(e, "POST", base+"/final-payment/confirm", "", testOrigin, cookie)
	check(409, blocked.Code, blocked.Body.String())
	blocked = request(e, "POST", base+"/initial-payment/amount", `{"amount":2000000}`, testOrigin, cookie)
	check(409, blocked.Code, blocked.Body.String())
	replacement = multipartRequest(e, "POST", pub+"/final-payment/receipt", nil, "d.png", png)
	check(200, replacement.Code, replacement.Body.String())
	final = request(e, "POST", base+"/final-payment/confirm", "", testOrigin, cookie)
	check(200, final.Code, final.Body.String())
	rejected = request(e, "POST", base+"/final-payment/receipt/reject", `{"reason":"bad"}`, testOrigin, cookie)
	check(409, rejected.Code, rejected.Body.String())
}
