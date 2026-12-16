package domain

import (
	"errors"
	"time"
)

type VehicleCategory string

const (
	CategoryBerline VehicleCategory = "BERLINE"
	CategorySUV     VehicleCategory = "SUV_4X4"
	CategoryPickUp  VehicleCategory = "PICKUP"
	CategoryMoto    VehicleCategory = "MOTO"
	CategoryMinicar VehicleCategory = "MINICAR"
)

type TicketStatus string

const (
	StatusWaiting    TicketStatus = "EN_ATTENTE"
	StatusWashing    TicketStatus = "EN_LAVAGE"
	StatusDrying     TicketStatus = "FINITION"
	StatusReadyToPay TicketStatus = "PRET_A_ENCAISSER"
	StatusPaidCash   TicketStatus = "PAYE_ESPECES"
	StatusCancelled  TicketStatus = "ANNULE"
)

var (
	ErrInvalidTransition = errors.New("transition de statut non autorisee")
	ErrBayOccupied       = errors.New("la baie selectionnee est deja occupee")
	ErrCashClosed        = errors.New("la caisse especes doit etre ouverte")
	ErrInsufficientCash  = errors.New("montant recu inferieur au montant du")
)

type WashBay struct {
	ID              string `json:"id"`
	Name            string `json:"name"`
	BayType         string `json:"bay_type"`
	Status          string `json:"status"` // LIBRE, OCCUPEE, MAINTENANCE
	CurrentTicketID string `json:"current_ticket_id,omitempty"`
}

type ServicePackage struct {
	ID              string                  `json:"id"`
	Name            string                  `json:"name"`
	Description     string                  `json:"description"`
	DurationMinutes int                     `json:"duration_minutes"`
	CommissionRate  float64                 `json:"commission_rate"`
	PricesFCFA      map[VehicleCategory]int `json:"prices_fcfa"`
	ShampooML       int                     `json:"shampoo_ml"`
	WaxML           int                     `json:"wax_ml"`
	RimCleanerML    int                     `json:"rim_cleaner_ml"`
}

type Washer struct {
	ID            string `json:"id"`
	FullName      string `json:"full_name"`
	Phone         string `json:"phone"`
	Specialty     string `json:"specialty"`
	Status        string `json:"status"` // DISPONIBLE, EN_POSTE, REPOS
	DailyAdvances int    `json:"daily_advances_fcfa"`
}

type WashTicket struct {
	TenantID           string          `json:"tenant_id,omitempty"`
	StationID          string          `json:"station_id,omitempty"`
	ID                 string          `json:"id"`
	TicketNumber       string          `json:"ticket_number"`
	LicensePlate       string          `json:"license_plate"`
	VehicleModel       string          `json:"vehicle_model"`
	Category           VehicleCategory `json:"category"`
	ClientName         string          `json:"client_name"`
	ClientPhone        string          `json:"client_phone"`
	PackageID          string          `json:"package_id"`
	PackageName        string          `json:"package_name"`
	ExtraOptions       []string        `json:"extra_options"`
	BayID              string          `json:"bay_id,omitempty"`
	WasherID           string          `json:"washer_id,omitempty"`
	Status             TicketStatus    `json:"status"`
	BasePriceFCFA      int             `json:"base_price_fcfa"`
	OptionsPriceFCFA   int             `json:"options_price_fcfa"`
	DiscountFCFA       int             `json:"discount_fcfa"`
	TotalFCFA          int             `json:"total_fcfa"`
	IsLoyaltyFree      bool            `json:"is_loyalty_free"`
	CashReceivedFCFA   int             `json:"cash_received_fcfa"`
	ChangeReturnedFCFA int             `json:"change_returned_fcfa"`
	WasherCommission   int             `json:"washer_commission_fcfa"`
	CreatedAt          time.Time       `json:"created_at"`
	StartedAt          *time.Time      `json:"started_at,omitempty"`
	PaidAt             *time.Time      `json:"paid_at,omitempty"`
}

type CashRegisterSession struct {
	ID               string     `json:"id"`
	OpenedAt         time.Time  `json:"opened_at"`
	ClosedAt         *time.Time `json:"closed_at,omitempty"`
	OpeningFloatFCFA int        `json:"opening_float_fcfa"`
	TotalCashInFCFA  int        `json:"total_cash_in_fcfa"`
	TotalCashOutFCFA int        `json:"total_cash_out_fcfa"`
	ExpectedCashFCFA int        `json:"expected_cash_fcfa"`
	CountedCashFCFA  *int       `json:"counted_cash_fcfa,omitempty"`
	VarianceFCFA     *int       `json:"variance_fcfa,omitempty"`
	Status           string     `json:"status"` // OUVERTE, CLOTUREE
}

type CashExpense struct {
	ID          string    `json:"id"`
	SessionID   string    `json:"session_id"`
	Category    string    `json:"category"` // PRODUITS, CARBURANT_GROUPE, EAU_SODECI, AVANCE_LAVEUR, DIVERS
	Description string    `json:"description"`
	AmountFCFA  int       `json:"amount_fcfa"`
	CreatedAt   time.Time `json:"created_at"`
}

type InventoryItem struct {
	ID           string  `json:"id"`
	Name         string  `json:"name"`
	Unit         string  `json:"unit"`
	Quantity     float64 `json:"quantity"`
	MinThreshold float64 `json:"min_threshold"`
	UnitCostFCFA int     `json:"unit_cost_fcfa"`
}

type CustomerLoyalty struct {
	LicensePlate string          `json:"license_plate"`
	ClientName   string          `json:"client_name"`
	ClientPhone  string          `json:"client_phone"`
	VehicleModel string          `json:"vehicle_model"`
	Category     VehicleCategory `json:"category"`
	WashCount    int             `json:"wash_count"`
	TotalSpent   int             `json:"total_spent_fcfa"`
	LastVisitAt  time.Time       `json:"last_visit_at"`
}

// CanTransition enforces strict ERP state machine transitions.
func CanTransition(from, to TicketStatus) bool {
	allowed := map[TicketStatus][]TicketStatus{
		StatusWaiting:    {StatusWashing, StatusCancelled},
		StatusWashing:    {StatusDrying, StatusReadyToPay, StatusCancelled},
		StatusDrying:     {StatusReadyToPay, StatusCancelled},
		StatusReadyToPay: {StatusPaidCash, StatusCancelled},
	}
	for _, candidate := range allowed[from] {
		if candidate == to {
			return true
		}
	}
	return false
}
