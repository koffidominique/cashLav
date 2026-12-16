package service

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/ivoirewash/erp-backend/internal/auth"
	"github.com/ivoirewash/erp-backend/internal/domain"
)

type Repository interface {
	GetTicketByID(ctx context.Context, id string) (*domain.WashTicket, error)
	SaveTicket(ctx context.Context, t *domain.WashTicket) error
	GetBayByID(ctx context.Context, id string) (*domain.WashBay, error)
	SaveBay(ctx context.Context, b *domain.WashBay) error
	GetPackageByID(ctx context.Context, id string) (*domain.ServicePackage, error)
	GetOpenCashSession(ctx context.Context) (*domain.CashRegisterSession, error)
	SaveCashSession(ctx context.Context, s *domain.CashRegisterSession) error
	SaveCashExpense(ctx context.Context, e *domain.CashExpense) error
	UpsertCustomerLoyalty(ctx context.Context, plate, name, phone, model string, cat domain.VehicleCategory, spent int, freeUsed bool) (*domain.CustomerLoyalty, error)
	GetCustomerLoyalty(ctx context.Context, plate string) (*domain.CustomerLoyalty, error)
	DeductInventory(ctx context.Context, shampooML, waxML, rimML int) error
}

type CarWashService struct {
	repo Repository
}

func NewCarWashService(repo Repository) *CarWashService {
	return &CarWashService{repo: repo}
}

type CreateTicketInput struct {
	LicensePlate string
	VehicleModel string
	Category     domain.VehicleCategory
	ClientName   string
	ClientPhone  string
	PackageID    string
	ExtraOptions []string
	OptionsPrice int
	BayID        string
	WasherID     string
}

func (s *CarWashService) CreateTicket(ctx context.Context, in CreateTicketInput) (*domain.WashTicket, error) {
	pkg, err := s.repo.GetPackageByID(ctx, in.PackageID)
	if err != nil {
		return nil, fmt.Errorf("formule introuvable: %w", err)
	}

	plate := strings.ToUpper(strings.TrimSpace(in.LicensePlate))
	basePrice := pkg.PricesFCFA[in.Category]
	if basePrice == 0 {
		basePrice = pkg.PricesFCFA[domain.CategoryBerline]
	}

	// Loyalty rule: every 10th wash (washCount % 10 == 9) gets base wash free!
	loyalty, _ := s.repo.GetCustomerLoyalty(ctx, plate)
	isFree := false
	discount := 0
	if loyalty != nil && loyalty.WashCount > 0 && loyalty.WashCount%10 == 9 {
		isFree = true
		discount = basePrice
	}

	total := (basePrice - discount) + in.OptionsPrice
	if total < 0 {
		total = 0
	}

	now := time.Now().UTC()
	status := domain.StatusWaiting
	var startedAt *time.Time

	if in.BayID != "" {
		bay, err := s.repo.GetBayByID(ctx, in.BayID)
		if err != nil {
			return nil, err
		}
		if bay.Status != "LIBRE" {
			return nil, domain.ErrBayOccupied
		}
		status = domain.StatusWashing
		startedAt = &now
	}

	ticketID := uuid.NewString()
	identity, _ := auth.FromContext(ctx)
	ticket := &domain.WashTicket{
		TenantID: identity.TenantID, StationID: identity.StationID,
		ID:               ticketID,
		TicketNumber:     fmt.Sprintf("IW-%s", strings.ToUpper(ticketID[:6])),
		LicensePlate:     plate,
		VehicleModel:     in.VehicleModel,
		Category:         in.Category,
		ClientName:       in.ClientName,
		ClientPhone:      in.ClientPhone,
		PackageID:        pkg.ID,
		PackageName:      pkg.Name,
		ExtraOptions:     in.ExtraOptions,
		BayID:            in.BayID,
		WasherID:         in.WasherID,
		Status:           status,
		BasePriceFCFA:    basePrice,
		OptionsPriceFCFA: in.OptionsPrice,
		DiscountFCFA:     discount,
		TotalFCFA:        total,
		IsLoyaltyFree:    isFree,
		WasherCommission: int(float64(basePrice+in.OptionsPrice) * pkg.CommissionRate),
		CreatedAt:        now,
		StartedAt:        startedAt,
	}

	if err := s.repo.SaveTicket(ctx, ticket); err != nil {
		return nil, err
	}

	if in.BayID != "" {
		bay, _ := s.repo.GetBayByID(ctx, in.BayID)
		bay.Status = "OCCUPEE"
		bay.CurrentTicketID = ticket.ID
		_ = s.repo.SaveBay(ctx, bay)
	}

	return ticket, nil
}

// CheckoutCash processes strictly cash-only payment (no online/mobile money).
func (s *CarWashService) CheckoutCash(ctx context.Context, ticketID string, cashReceivedFCFA int) (*domain.WashTicket, error) {
	session, err := s.repo.GetOpenCashSession(ctx)
	if err != nil || session == nil || session.Status != "OUVERTE" {
		return nil, domain.ErrCashClosed
	}

	ticket, err := s.repo.GetTicketByID(ctx, ticketID)
	if err != nil {
		return nil, err
	}

	if !domain.CanTransition(ticket.Status, domain.StatusPaidCash) {
		return nil, domain.ErrInvalidTransition
	}

	if cashReceivedFCFA < ticket.TotalFCFA {
		return nil, domain.ErrInsufficientCash
	}

	now := time.Now().UTC()
	ticket.Status = domain.StatusPaidCash
	ticket.CashReceivedFCFA = cashReceivedFCFA
	ticket.ChangeReturnedFCFA = cashReceivedFCFA - ticket.TotalFCFA
	ticket.PaidAt = &now

	if err := s.repo.SaveTicket(ctx, ticket); err != nil {
		return nil, err
	}

	// Free up bay if still attached
	if ticket.BayID != "" {
		if bay, err := s.repo.GetBayByID(ctx, ticket.BayID); err == nil && bay.CurrentTicketID == ticket.ID {
			bay.Status = "LIBRE"
			bay.CurrentTicketID = ""
			_ = s.repo.SaveBay(ctx, bay)
		}
	}

	// Update cash register totals
	session.TotalCashInFCFA += ticket.TotalFCFA
	session.ExpectedCashFCFA = session.OpeningFloatFCFA + session.TotalCashInFCFA - session.TotalCashOutFCFA
	_ = s.repo.SaveCashSession(ctx, session)

	// Deduct consumables and update loyalty card
	if pkg, err := s.repo.GetPackageByID(ctx, ticket.PackageID); err == nil {
		_ = s.repo.DeductInventory(ctx, pkg.ShampooML, pkg.WaxML, pkg.RimCleanerML)
	}
	_, _ = s.repo.UpsertCustomerLoyalty(
		ctx,
		ticket.LicensePlate,
		ticket.ClientName,
		ticket.ClientPhone,
		ticket.VehicleModel,
		ticket.Category,
		ticket.TotalFCFA,
		ticket.IsLoyaltyFree,
	)

	return ticket, nil
}
