package repository

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/ivoirewash/erp-backend/internal/domain"
	"github.com/jackc/pgx/v5/pgxpool"
)

type SupabaseRepo struct {
	pool *pgxpool.Pool
}

func NewSupabaseRepo(pool *pgxpool.Pool) *SupabaseRepo {
	return &SupabaseRepo{pool: pool}
}

func (r *SupabaseRepo) GetTicketByID(ctx context.Context, id string) (*domain.WashTicket, error) {
	row := r.pool.QueryRow(ctx, `
		SELECT id, ticket_number, license_plate, vehicle_model, category, client_name, client_phone,
		       package_id, package_name, extra_options, COALESCE(bay_id, ''), COALESCE(washer_id::text, ''),
		       status, base_price_fcfa, options_price_fcfa, discount_fcfa, total_fcfa, is_loyalty_free,
		       cash_received_fcfa, change_returned_fcfa, washer_commission_fcfa, created_at, started_at, paid_at
		FROM wash_tickets WHERE id = $1
	`, id)

	var t domain.WashTicket
	var optsRaw []byte
	err := row.Scan(
		&t.ID, &t.TicketNumber, &t.LicensePlate, &t.VehicleModel, &t.Category,
		&t.ClientName, &t.ClientPhone, &t.PackageID, &t.PackageName, &optsRaw,
		&t.BayID, &t.WasherID, &t.Status, &t.BasePriceFCFA, &t.OptionsPriceFCFA,
		&t.DiscountFCFA, &t.TotalFCFA, &t.IsLoyaltyFree, &t.CashReceivedFCFA,
		&t.ChangeReturnedFCFA, &t.WasherCommission, &t.CreatedAt, &t.StartedAt, &t.PaidAt,
	)
	if err != nil {
		return nil, fmt.Errorf("ticket introuvable: %w", err)
	}
	_ = json.Unmarshal(optsRaw, &t.ExtraOptions)
	return &t, nil
}

func (r *SupabaseRepo) SaveTicket(ctx context.Context, t *domain.WashTicket) error {
	optsRaw, _ := json.Marshal(t.ExtraOptions)
	_, err := r.pool.Exec(ctx, `
		INSERT INTO wash_tickets (
			id, ticket_number, license_plate, vehicle_model, category, client_name, client_phone,
			package_id, package_name, extra_options, bay_id, washer_id, status,
			base_price_fcfa, options_price_fcfa, discount_fcfa, total_fcfa, is_loyalty_free,
			cash_received_fcfa, change_returned_fcfa, washer_commission_fcfa, created_at, started_at, paid_at
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NULLIF($11,''),NULLIF($12,'')::uuid,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)
		ON CONFLICT (id) DO UPDATE SET
			bay_id = EXCLUDED.bay_id,
			washer_id = EXCLUDED.washer_id,
			status = EXCLUDED.status,
			cash_received_fcfa = EXCLUDED.cash_received_fcfa,
			change_returned_fcfa = EXCLUDED.change_returned_fcfa,
			started_at = EXCLUDED.started_at,
			paid_at = EXCLUDED.paid_at
	`,
		t.ID, t.TicketNumber, t.LicensePlate, t.VehicleModel, t.Category, t.ClientName, t.ClientPhone,
		t.PackageID, t.PackageName, optsRaw, t.BayID, t.WasherID, t.Status,
		t.BasePriceFCFA, t.OptionsPriceFCFA, t.DiscountFCFA, t.TotalFCFA, t.IsLoyaltyFree,
		t.CashReceivedFCFA, t.ChangeReturnedFCFA, t.WasherCommission, t.CreatedAt, t.StartedAt, t.PaidAt,
	)
	return err
}

func (r *SupabaseRepo) GetBayByID(ctx context.Context, id string) (*domain.WashBay, error) {
	row := r.pool.QueryRow(ctx, `SELECT id, name, bay_type, status, COALESCE(current_ticket_id::text, '') FROM wash_bays WHERE id = $1`, id)
	var b domain.WashBay
	if err := row.Scan(&b.ID, &b.Name, &b.BayType, &b.Status, &b.CurrentTicketID); err != nil {
		return nil, err
	}
	return &b, nil
}

func (r *SupabaseRepo) SaveBay(ctx context.Context, b *domain.WashBay) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE wash_bays SET status = $2, current_ticket_id = NULLIF($3, '')::uuid, updated_at = NOW() WHERE id = $1
	`, b.ID, b.Status, b.CurrentTicketID)
	return err
}

func (r *SupabaseRepo) GetPackageByID(ctx context.Context, id string) (*domain.ServicePackage, error) {
	row := r.pool.QueryRow(ctx, `
		SELECT id, name, description, duration_minutes, commission_rate, prices_fcfa, shampoo_ml, wax_ml, rim_cleaner_ml
		FROM service_packages WHERE id = $1
	`, id)
	var p domain.ServicePackage
	var pricesRaw []byte
	if err := row.Scan(&p.ID, &p.Name, &p.Description, &p.DurationMinutes, &p.CommissionRate, &pricesRaw, &p.ShampooML, &p.WaxML, &p.RimCleanerML); err != nil {
		return nil, err
	}
	_ = json.Unmarshal(pricesRaw, &p.PricesFCFA)
	return &p, nil
}

func (r *SupabaseRepo) GetOpenCashSession(ctx context.Context) (*domain.CashRegisterSession, error) {
	row := r.pool.QueryRow(ctx, `
		SELECT id, opened_at, closed_at, opening_float_fcfa, total_cash_in_fcfa, total_cash_out_fcfa,
		       expected_cash_fcfa, counted_cash_fcfa, variance_fcfa, status
		FROM cash_sessions WHERE status = 'OUVERTE' ORDER BY opened_at DESC LIMIT 1
	`)
	var s domain.CashRegisterSession
	if err := row.Scan(&s.ID, &s.OpenedAt, &s.ClosedAt, &s.OpeningFloatFCFA, &s.TotalCashInFCFA, &s.TotalCashOutFCFA, &s.ExpectedCashFCFA, &s.CountedCashFCFA, &s.VarianceFCFA, &s.Status); err != nil {
		return nil, err
	}
	return &s, nil
}

func (r *SupabaseRepo) SaveCashSession(ctx context.Context, s *domain.CashRegisterSession) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE cash_sessions
		SET total_cash_in_fcfa = $2, total_cash_out_fcfa = $3, expected_cash_fcfa = $4,
		    counted_cash_fcfa = $5, variance_fcfa = $6, closed_at = $7, status = $8
		WHERE id = $1
	`, s.ID, s.TotalCashInFCFA, s.TotalCashOutFCFA, s.ExpectedCashFCFA, s.CountedCashFCFA, s.VarianceFCFA, s.ClosedAt, s.Status)
	return err
}

func (r *SupabaseRepo) SaveCashExpense(ctx context.Context, e *domain.CashExpense) error {
	_, err := r.pool.Exec(ctx, `
		INSERT INTO cash_expenses (id, session_id, category, description, amount_fcfa, created_at)
		VALUES ($1, $2, $3, $4, $5, $6)
	`, e.ID, e.SessionID, e.Category, e.Description, e.AmountFCFA, e.CreatedAt)
	return err
}

func (r *SupabaseRepo) GetCustomerLoyalty(ctx context.Context, plate string) (*domain.CustomerLoyalty, error) {
	row := r.pool.QueryRow(ctx, `
		SELECT license_plate, client_name, client_phone, vehicle_model, category, wash_count, total_spent_fcfa, last_visit_at
		FROM customers_loyalty WHERE license_plate = $1
	`, plate)
	var c domain.CustomerLoyalty
	if err := row.Scan(&c.LicensePlate, &c.ClientName, &c.ClientPhone, &c.VehicleModel, &c.Category, &c.WashCount, &c.TotalSpent, &c.LastVisitAt); err != nil {
		return nil, err
	}
	return &c, nil
}

func (r *SupabaseRepo) UpsertCustomerLoyalty(ctx context.Context, plate, name, phone, model string, cat domain.VehicleCategory, spent int, freeUsed bool) (*domain.CustomerLoyalty, error) {
	_, err := r.pool.Exec(ctx, `
		INSERT INTO customers_loyalty (license_plate, client_name, client_phone, vehicle_model, category, wash_count, total_spent_fcfa, last_visit_at)
		VALUES ($1, $2, $3, $4, $5, 1, $6, NOW())
		ON CONFLICT (license_plate) DO UPDATE SET
			client_name = EXCLUDED.client_name,
			client_phone = EXCLUDED.client_phone,
			vehicle_model = EXCLUDED.vehicle_model,
			wash_count = customers_loyalty.wash_count + 1,
			total_spent_fcfa = customers_loyalty.total_spent_fcfa + $6,
			last_visit_at = NOW()
	`, plate, name, phone, model, cat, spent)
	if err != nil {
		return nil, err
	}
	return r.GetCustomerLoyalty(ctx, plate)
}

func (r *SupabaseRepo) DeductInventory(ctx context.Context, shampooML, waxML, rimML int) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE inventory_items SET quantity = GREATEST(0, quantity - CASE id
			WHEN 'inv-shampoo' THEN $1::numeric / 1000.0
			WHEN 'inv-wax' THEN $2::numeric / 1000.0
			WHEN 'inv-rim' THEN $3::numeric / 1000.0
			ELSE 0 END
		), updated_at = NOW()
	`, shampooML, waxML, rimML)
	return err
}
