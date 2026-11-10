package main

import "time"

type Admin struct {
	ID           uint   `gorm:"primaryKey"`
	Name         string `gorm:"not null"`
	Login        string `gorm:"not null;uniqueIndex"`
	PasswordHash string `gorm:"not null"`
	Mobile       string
	Active       bool `gorm:"not null"`
	CreatedAt    time.Time
}

type Session struct {
	TokenHash string `gorm:"primaryKey"`
	AdminID   uint   `gorm:"not null;index"`
	Admin     Admin
	ExpiresAt time.Time `gorm:"not null;index"`
	CreatedAt time.Time
}

type AdminShop struct {
	AdminID   uint `gorm:"primaryKey"`
	ShopID    uint `gorm:"primaryKey"`
	CreatedAt time.Time
}

type Shop struct {
	ID                   uint   `gorm:"primaryKey"`
	Name                 string `gorm:"not null"`
	LogoPath             string
	ShortDescription     string
	PaymentCardNumber    string `gorm:"not null"`
	PaymentIBAN          string `gorm:"column:payment_iban;not null"`
	PaymentInstructions  string `gorm:"not null"`
	InstagramUsername    string `gorm:"not null"`
	WhatsAppNumber       string `gorm:"column:whatsapp_number;not null"`
	SupportChannel       string `gorm:"not null"`
	ShareMessageTemplate string `gorm:"not null"`
	PaymentCards         []ShopPaymentCard
	Active               bool `gorm:"not null;index"`
	TrialEndsAt          *time.Time
	PaidThrough          *time.Time `gorm:"type:date"`
	SubscriptionMode     string     `gorm:"not null"`
	CreatedAt            time.Time
	UpdatedAt            time.Time
}

type OTPChallenge struct {
	ID            uint      `gorm:"primaryKey"`
	Mobile        string    `gorm:"not null;index"`
	Purpose       string    `gorm:"not null"`
	CodeHash      string    `gorm:"not null"`
	ExpiresAt     time.Time `gorm:"not null"`
	SentAt        time.Time `gorm:"not null"`
	Attempts      int       `gorm:"not null"`
	InvalidatedAt *time.Time
	CreatedAt     time.Time
}

type ShopPaymentCard struct {
	ID                  uint   `gorm:"primaryKey"`
	ShopID              uint   `gorm:"not null;uniqueIndex:idx_shop_payment_cards_shop_number"`
	CardNumber          string `gorm:"not null;uniqueIndex:idx_shop_payment_cards_shop_number"`
	IBAN                string `gorm:"column:iban;not null"`
	PaymentInstructions string `gorm:"not null"`
	CreatedAt           time.Time
	UpdatedAt           time.Time
}

type Product struct {
	ID               uint `gorm:"primaryKey"`
	ShopID           uint `gorm:"not null;uniqueIndex:idx_products_shop_name"`
	Shop             Shop
	Name             string `gorm:"not null;uniqueIndex:idx_products_shop_name"`
	MainImagePath    string `gorm:"not null"`
	DefaultPrice     int64  `gorm:"not null"`
	ShortDescription string
	Active           bool `gorm:"not null;index"`
	CreatedAt        time.Time
	UpdatedAt        time.Time
}

type Order struct {
	ReceiptRejectionReason         string
	FinalReceiptRejectionReason    string
	ID                             uint   `gorm:"primaryKey"`
	CreateKey                      string `gorm:"not null;uniqueIndex"`
	CreateFingerprint              string `gorm:"not null"`
	SecretToken                    string `gorm:"not null;uniqueIndex"`
	ShopID                         uint   `gorm:"not null;index"`
	Shop                           Shop
	PaymentCardNumber              string
	PaymentIBAN                    string `gorm:"column:payment_iban"`
	PaymentInstructions            string
	Items                          []OrderItem
	History                        []OrderStatusHistory
	Amount                         int64 `gorm:"not null"`
	OriginalAmount                 *int64
	InitialPaymentAmount           *int64
	EstimatedDeliveryDate          string `gorm:"not null"`
	SalesChannel                   string `gorm:"not null;default:instagram"`
	ConversationReference          string
	InternalNote                   string
	CustomerFullName               string
	CustomerMobile                 string
	CustomerAddress                string
	CustomerPostalCode             string
	CustomerNote                   string
	ReceiptFilePath                string
	FinalPaymentRequestedAt        *time.Time
	FinalPaymentCardNumber         string
	FinalPaymentIBAN               string `gorm:"column:final_payment_iban"`
	FinalPaymentInstructions       string
	FinalReceiptFilePath           string
	FinalPaymentConfirmedAt        *time.Time
	FinalPaymentConfirmedByAdminID *uint
	FinalPaymentConfirmedByAdmin   *Admin `gorm:"foreignKey:FinalPaymentConfirmedByAdminID"`
	Status                         string `gorm:"not null;index"`
	ShipmentTrackingCode           string
	CustomerSubmittedAt            *time.Time
	CreatedAt                      time.Time
	UpdatedAt                      time.Time
}

type OrderItem struct {
	ID        uint `gorm:"primaryKey"`
	OrderID   uint `gorm:"not null;uniqueIndex:idx_order_items_order_product"`
	Order     Order
	ProductID uint `gorm:"not null;uniqueIndex:idx_order_items_order_product"`
	Product   Product
	Quantity  int   `gorm:"not null"`
	UnitPrice int64 `gorm:"not null"`
	CreatedAt time.Time
}

type OrderStatusHistory struct {
	ID               uint `gorm:"primaryKey"`
	OrderID          uint `gorm:"not null;index"`
	Order            Order
	PreviousStatus   string
	NewStatus        string `gorm:"not null"`
	ChangedByAdminID *uint
	ChangedByAdmin   *Admin `gorm:"foreignKey:ChangedByAdminID"`
	CreatedAt        time.Time
}

type PilotEvent struct {
	ID        uint   `gorm:"primaryKey"`
	EventName string `gorm:"not null;index"`
	OrderID   *uint  `gorm:"index"`
	Order     *Order
	AdminID   *uint `gorm:"index"`
	Admin     *Admin
	ShopID    *uint `gorm:"index"`
	Shop      *Shop
	EventKey  *string
	Metadata  string `gorm:"type:text"`
	CreatedAt time.Time
}
