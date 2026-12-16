package handlers

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math/rand"
	"net/http"
	"net/mail"
	"regexp"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/ivoirewash/erp-backend/internal/auth"
	"github.com/ivoirewash/erp-backend/internal/domain"
)

type FeatureHandler struct{ db *sql.DB }

func NewFeatureHandler(db *sql.DB) *FeatureHandler { return &FeatureHandler{db: db} }

// beginTxWithScope ouvre une transaction en y posant le contexte RLS
// app.tenant_id / app.station_id (claims du JWT) via set_config(..., true).
// Les politiques RLS (erp_claim_tenant_id/erp_claim_station_id) retombent sur
// ces réglages quand auth.jwt() est absent, comme c'est le cas pour l'API Go.
// Un rôle DB sans BYPASSRLS obtient ainsi le périmètre correct dans la
// transaction ; les filtres explicites tenant/station dans les requêtes
// restent la première barrière et ne doivent pas être retirés.
func (h *FeatureHandler) beginTxWithScope(ctx context.Context, id auth.Identity) (*sql.Tx, error) {
	tx, err := h.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	if _, err = tx.ExecContext(ctx, `SELECT set_config('app.tenant_id', $1, true), set_config('app.station_id', $2, true)`, id.TenantID, id.StationID); err != nil {
		_ = tx.Rollback()
		return nil, err
	}
	return tx, nil
}

func canManageTenantMembers(role string) bool {
	return role == "OWNER" || role == "TENANT_ADMIN"
}

func canViewTenantMembers(role string) bool {
	return canManageTenantMembers(role) || role == "MANAGER" || role == "SUPERADMIN"
}

func (h *FeatureHandler) RegisterRoutes(r chi.Router) {
	r.Get("/workspace", h.Workspace)
	r.Get("/sms/config", h.Config)
	r.Put("/sms/config", h.Config)
	r.Get("/sms/logs", h.Logs)
	r.Post("/sms/send", h.Send)
	r.Get("/planning/shifts", h.Shifts)
	r.Put("/planning/shifts", h.Shift)
	r.Post("/planning/rotate", h.Rotate)
	r.Post("/planning/leaves", h.Leave)
	r.Patch("/planning/leaves/{id}", h.Review)
	r.Get("/planning/leaves", h.Leaves)
	r.Patch("/washers/{id}/role", h.Role)
	r.Patch("/orders/{id}/status", h.OrderStatus)
	r.Post("/orders", h.CreateOrder)
	r.Post("/cash/open", h.CashOpen)
	r.Post("/cash/payments", h.CashPayment)
	r.Post("/cash/refunds", h.CashRefund)
	r.Post("/cash/expenses", h.CashExpense)
	r.Post("/cash/washer-payouts", h.CashWasherPayouts)
	r.Post("/cash/close", h.CashClose)
	r.Get("/cash/closures-history", h.CashClosuresHistory)
	r.Post("/stations", h.CreateStation)
	r.Patch("/bays/{id}", h.UpdateBayStatus)
	r.Post("/washers", h.CreateWasher)
	r.Patch("/washers/{id}/status", h.UpdateWasherStatus)
	r.Post("/inventory/{id}/restock", h.InventoryRestock)
	r.Post("/inventory/{id}/consume", h.InventoryConsume)
	r.Patch("/inventory/{id}/threshold", h.InventoryThreshold)
	r.Patch("/settings/company", h.SettingsCompany)
	r.Post("/settings/bays", h.SettingsCreateBay)
	r.Patch("/settings/bays/{id}", h.SettingsUpdateBay)
	r.Put("/settings/tariffs", h.SettingsTariffs)
	r.Post("/reset-demo", h.ResetDemo)
	r.Get("/members", h.ListMembers)
	r.Post("/members", h.CreateMember)
	r.Patch("/members/{id}", h.UpdateMember)
	r.Get("/members/{id}/permissions", h.MemberPermissions)
	r.Put("/members/{id}/permissions", h.UpdateMemberPermissions)
	r.Get("/permissions", h.ListPermissions)
	r.Get("/roles", h.ListRoles)
	r.Post("/roles", h.CreateRole)
	r.Get("/vehicle-categories", h.ListVehicleCategories)
	r.Post("/vehicle-categories", h.CreateVehicleCategory)
	r.Patch("/vehicle-categories/{id}", h.UpdateVehicleCategory)
	r.Get("/services", h.ListServices)
	r.Post("/services", h.CreateService)
	r.Patch("/services/{id}", h.UpdateService)
	r.Get("/customers", h.ListCustomers)
	r.Post("/customers", h.CreateCustomer)
	r.Patch("/customers/{id}", h.UpdateCustomer)
	r.Get("/vehicles", h.ListVehicles)
	r.Post("/vehicles", h.CreateVehicle)
	r.Patch("/vehicles/{id}", h.UpdateVehicle)
	r.Get("/wash-orders", h.ListWashOrders)
	r.Post("/wash-orders", h.CreateWashOrder)
	r.Patch("/wash-orders/{id}", h.UpdateWashOrder)
	r.Get("/subscription", h.GetSubscription)
	r.Get("/analytics/overview", h.AnalyticsOverview)
	r.Get("/events", h.AnalyticsEvents)
	r.Post("/subscription/requests", h.CreateSubscriptionRequest)
	r.Post("/subscription/renewal-requests", h.CreateSubscriptionRenewalRequest)
	r.Post("/subscription/upgrade-requests", h.CreateSubscriptionUpgradeRequest)
	r.Post("/support/tickets", h.CreateSupportTicket)
	r.Get("/support/tickets", h.ListSupportTickets)
}

// RegisterAdminRoutes mounts only platform-wide operations. The router that calls
// this method must apply the SuperAdmin authentication middleware.
func (h *FeatureHandler) RegisterAdminRoutes(r chi.Router) {
	r.Get("/overview", h.AdminOverview)
	r.Get("/tenants", h.AdminListTenants)
	r.Post("/tenants", h.CreateTenantAdmin)
	r.Patch("/tenants/{id}/status", h.SetTenantStatus)
	r.Patch("/tenants/{id}/plan", h.SetTenantPlan)
	r.Get("/plans", h.AdminListPlans)
	r.Put("/plans/{code}", h.UpdatePlanConfig)
	r.Patch("/plans/{id}", h.AdminUpdatePlan)
	r.Post("/subscription-payments", h.RecordSubscriptionPayment)
	r.Get("/subscription-requests", h.AdminListSubscriptionRequests)
	r.Post("/subscription-requests/{id}/approve", h.AdminApproveSubscriptionRequest)
	r.Post("/subscription-requests/{id}/reject", h.AdminRejectSubscriptionRequest)
	r.Post("/subscriptions/{id}/renew", h.AdminRenewSubscription)
	r.Patch("/subscriptions/{id}/plan", h.AdminChangeSubscriptionPlan)
	r.Get("/support/tickets", h.AdminListSupportTickets)
	r.Post("/support/tickets/{id}/messages", h.AdminAddSupportMessage)
}
func reply(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
func fail(w http.ResponseWriter, status int, err error) {
	reply(w, status, map[string]string{"error": err.Error()})
}
func decodeBody(w http.ResponseWriter, r *http.Request, v any) bool {
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		fail(w, 400, errors.New("payload JSON invalide"))
		return false
	}
	return true
}
func (h *FeatureHandler) scope(w http.ResponseWriter, r *http.Request) (auth.Identity, string, string, bool) {
	id, ok := auth.FromContext(r.Context())
	if !ok {
		fail(w, 401, errors.New("Authentification requise"))
		return id, "", "", false
	}
	if h.db == nil {
		fail(w, 503, errors.New("PostgreSQL non configuré"))
		return id, "", "", false
	}
	// Les routes SuperAdmin ne portent pas de station ou tenant dans les claims.
	// Elles sont déjà isolées sous /api/v1/admin par le middleware dédié.
	if id.Role == "SUPERADMIN" {
		return id, "", "", true
	}
	tenant, station, err := id.Scope(r.Header.Get("X-Tenant-Id"), r.Header.Get("X-Station-Id"))
	if err != nil {
		fail(w, 403, err)
		return id, "", "", false
	}
	if _, err = uuid.Parse(tenant); err != nil {
		fail(w, 400, errors.New("Identifiant entreprise invalide"))
		return id, "", "", false
	}
	if _, err = uuid.Parse(station); err != nil {
		fail(w, 400, errors.New("Identifiant station invalide"))
		return id, "", "", false
	}
	var exists bool
	if err = h.db.QueryRowContext(r.Context(), `SELECT EXISTS(SELECT 1 FROM stations s JOIN tenants t ON t.id=s.tenant_id WHERE s.id=$1 AND s.tenant_id=$2 AND s.is_active AND t.status<>'SUSPENDED')`, station, tenant).Scan(&exists); err != nil {
		fail(w, 503, errors.New("Base de données indisponible"))
		return id, "", "", false
	}
	if !exists {
		fail(w, 403, errors.New("Station inactive ou entreprise suspendue/introuvable"))
		return id, "", "", false
	}
	return id, tenant, station, true
}

type SMSConfig struct {
	TenantID string `json:"tenantId"`
	Enabled  bool   `json:"enabled"`
	Provider string `json:"provider"`
	Sender   string `json:"senderId"`
	Template string `json:"templateText"`
	Cost     int    `json:"costPerSmsFCFA"`
	Failure  int    `json:"simulateFailureRatePercent"`
	Updated  string `json:"updatedAt"`
}

func defaultConfig(tenant string) SMSConfig {
	return SMSConfig{tenant, true, "ORANGE_CI_SMS", "IVOIREWASH", domain.DefaultSMSTemplate, 25, 0, time.Now().UTC().Format(time.RFC3339)}
}
func (h *FeatureHandler) config(ctx context.Context, tenant string) (SMSConfig, error) {
	return h.configOn(ctx, h.db, tenant)
}
func (h *FeatureHandler) configOn(ctx context.Context, exec sqlExecutor, tenant string) (SMSConfig, error) {
	c := defaultConfig(tenant)
	var updated time.Time
	err := exec.QueryRowContext(ctx, `SELECT enabled,provider,sender_id,template_text,cost_per_sms_fcfa,simulate_failure_rate_percent,updated_at FROM sms_gateway_configs WHERE tenant_id=$1`, tenant).Scan(&c.Enabled, &c.Provider, &c.Sender, &c.Template, &c.Cost, &c.Failure, &updated)
	if errors.Is(err, sql.ErrNoRows) {
		return c, nil
	}
	if err != nil {
		return c, err
	}
	c.Updated = updated.UTC().Format(time.RFC3339)
	return c, nil
}
func (h *FeatureHandler) Config(w http.ResponseWriter, r *http.Request) {
	id, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	c, err := h.config(r.Context(), tenant)
	if err != nil {
		fail(w, 500, err)
		return
	}
	if r.Method == "GET" {
		reply(w, 200, c)
		return
	}
	if !h.requirePermission(w, id, PermSMSManage) {
		return
	}
	var in struct {
		Enabled  *bool   `json:"enabled"`
		Provider *string `json:"provider"`
		Sender   *string `json:"senderId"`
		Template *string `json:"templateText"`
		Cost     *int    `json:"costPerSmsFCFA"`
		Failure  *int    `json:"simulateFailureRatePercent"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	if in.Enabled != nil {
		c.Enabled = *in.Enabled
	}
	if in.Provider != nil {
		if !domain.ValidProvider(*in.Provider) {
			fail(w, 400, errors.New("Passerelle invalide"))
			return
		}
		c.Provider = *in.Provider
	}
	if in.Sender != nil {
		sender := strings.ToUpper(strings.TrimSpace(*in.Sender))
		if !regexp.MustCompile(`^[A-Z0-9_-]{1,11}$`).MatchString(sender) {
			fail(w, 400, errors.New("Sender ID invalide (11 caractères max)"))
			return
		}
		c.Sender = sender
	}
	if in.Template != nil {
		if strings.TrimSpace(*in.Template) == "" || len([]rune(*in.Template)) > 500 {
			fail(w, 400, errors.New("Modèle SMS vide ou supérieur à 500 caractères"))
			return
		}
		c.Template = strings.TrimSpace(*in.Template)
	}
	if in.Cost != nil {
		if *in.Cost < 0 {
			fail(w, 400, errors.New("Coût invalide"))
			return
		}
		c.Cost = *in.Cost
	}
	if in.Failure != nil {
		if *in.Failure < 0 || *in.Failure > 100 {
			fail(w, 400, errors.New("Taux d’échec invalide"))
			return
		}
		c.Failure = *in.Failure
	}
	_, err = h.db.ExecContext(r.Context(), `INSERT INTO sms_gateway_configs(tenant_id,enabled,provider,sender_id,template_text,cost_per_sms_fcfa,simulate_failure_rate_percent,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,NOW()) ON CONFLICT(tenant_id) DO UPDATE SET enabled=EXCLUDED.enabled,provider=EXCLUDED.provider,sender_id=EXCLUDED.sender_id,template_text=EXCLUDED.template_text,cost_per_sms_fcfa=EXCLUDED.cost_per_sms_fcfa,simulate_failure_rate_percent=EXCLUDED.simulate_failure_rate_percent,updated_at=NOW()`, tenant, c.Enabled, c.Provider, c.Sender, c.Template, c.Cost, c.Failure)
	if err != nil {
		fail(w, 500, err)
		return
	}
	c, err = h.config(r.Context(), tenant)
	if err != nil {
		fail(w, 500, err)
		return
	}
	reply(w, 200, c)
}

type SMSLog struct {
	ID           string  `json:"id"`
	TenantID     string  `json:"tenantId"`
	StationID    string  `json:"stationId"`
	TicketID     *string `json:"ticketId,omitempty"`
	TicketNumber string  `json:"ticketNumber,omitempty"`
	Plate        string  `json:"licensePlate,omitempty"`
	Client       string  `json:"clientName"`
	Phone        string  `json:"recipientPhone"`
	Carrier      string  `json:"carrierLabel"`
	Provider     string  `json:"provider"`
	Sender       string  `json:"senderId"`
	Body         string  `json:"messageBody"`
	Trigger      string  `json:"triggerType"`
	Status       string  `json:"status"`
	Gateway      string  `json:"gatewayMessageId"`
	Receipt      string  `json:"deliveryReceiptCode"`
	Latency      int     `json:"latencyMs"`
	Cost         int     `json:"costFCFA"`
	Error        string  `json:"errorReason,omitempty"`
	Actor        string  `json:"triggeredBy"`
	Created      string  `json:"createdAt"`
}

const logSelect = `SELECT id::text,tenant_id::text,station_id::text,ticket_id::text,COALESCE(ticket_number,''),COALESCE(license_plate,''),client_name,recipient_phone,carrier_label,provider,sender_id,message_body,trigger_type,status,gateway_message_id,delivery_receipt_code,latency_ms,cost_fcfa,COALESCE(error_reason,''),triggered_by,created_at FROM sms_message_logs`

func scanLog(row interface{ Scan(...any) error }) (SMSLog, error) {
	var l SMSLog
	var created time.Time
	err := row.Scan(&l.ID, &l.TenantID, &l.StationID, &l.TicketID, &l.TicketNumber, &l.Plate, &l.Client, &l.Phone, &l.Carrier, &l.Provider, &l.Sender, &l.Body, &l.Trigger, &l.Status, &l.Gateway, &l.Receipt, &l.Latency, &l.Cost, &l.Error, &l.Actor, &created)
	l.Created = created.UTC().Format(time.RFC3339)
	return l, err
}
func (h *FeatureHandler) Logs(w http.ResponseWriter, r *http.Request) {
	_, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	rows, err := h.db.QueryContext(r.Context(), logSelect+` WHERE tenant_id=$1 AND station_id=$2 ORDER BY created_at DESC LIMIT 60`, tenant, station)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	logs := []SMSLog{}
	for rows.Next() {
		l, err := scanLog(rows)
		if err != nil {
			fail(w, 500, err)
			return
		}
		logs = append(logs, l)
	}
	reply(w, 200, logs)
}

type sqlExecutor interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

type sqlQueryExecutor interface {
	sqlExecutor
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
}

func (h *FeatureHandler) dispatch(ctx context.Context, tenant, station, actor string, c SMSConfig, phone, client, body, trigger string, ticket *Ticket) (SMSLog, error) {
	return h.dispatchOn(ctx, h.db, tenant, station, actor, c, phone, client, body, trigger, ticket)
}
func (h *FeatureHandler) dispatchOn(ctx context.Context, exec sqlExecutor, tenant, station, actor string, c SMSConfig, phone, client, body, trigger string, ticket *Ticket) (SMSLog, error) {
	l := SMSLog{ID: uuid.NewString(), TenantID: tenant, StationID: station, Client: client, Phone: phone, Provider: c.Provider, Sender: c.Sender, Body: strings.TrimSpace(body), Trigger: trigger, Status: "DELIVERED", Latency: 190 + rand.Intn(240), Actor: actor, Created: time.Now().UTC().Format(time.RFC3339)}
	if ticket != nil {
		l.TicketID = &ticket.ID
		l.TicketNumber = ticket.Number
		l.Plate = ticket.Plate
	}
	normalized, carrier, valid := domain.NormalizeIvorianPhone(phone)
	l.Phone = normalized
	l.Carrier = carrier
	if valid {
		l.Phone = normalized
	} else {
		l.Error = "Numéro mobile Côte d’Ivoire invalide (10 chiffres après +225, préfixes 01/05/07)."
		l.Receipt = "ERR_INVALID_MSISDN"
		l.Status = "FAILED"
	}
	if valid && rand.Intn(100) < c.Failure {
		l.Error = "Délai de réponse dépassé sur la passerelle opérateur CI (simulation)."
		l.Receipt = "ERR_CARRIER_TIMEOUT"
		l.Status = "FAILED"
	}
	if l.Status == "DELIVERED" {
		l.Receipt = "DELIVRD"
		l.Cost = c.Cost
	}
	prefix := map[string]string{"ORANGE_CI_SMS": "OCI", "MTN_CI_SMS": "MTNCI", "MOOV_CI_SMS": "MOOV", "LAFRICAINEMOBILE_CI": "AFMOB"}[c.Provider]
	l.Gateway = fmt.Sprintf("%s-%s-%s", prefix, time.Now().Format("20060102"), strings.ToUpper(l.ID[:8]))
	_, err := exec.ExecContext(ctx, `INSERT INTO sms_message_logs(id,tenant_id,station_id,ticket_id,ticket_number,license_plate,client_name,recipient_phone,carrier_label,provider,sender_id,message_body,trigger_type,status,gateway_message_id,delivery_receipt_code,latency_ms,cost_fcfa,error_reason,triggered_by,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,NULLIF($19,''),$20,$21) ON CONFLICT DO NOTHING`, l.ID, tenant, station, l.TicketID, l.TicketNumber, l.Plate, l.Client, l.Phone, l.Carrier, l.Provider, l.Sender, l.Body, l.Trigger, l.Status, l.Gateway, l.Receipt, l.Latency, l.Cost, l.Error, l.Actor, l.Created)
	if err != nil {
		return l, err
	}
	if trigger == "AUTO_VEHICLE_READY" && ticket != nil {
		existing, e := scanLog(exec.QueryRowContext(ctx, logSelect+` WHERE tenant_id=$1 AND ticket_id=$2 AND trigger_type='AUTO_VEHICLE_READY'`, tenant, ticket.ID))
		if e == nil {
			return existing, nil
		}
		if !errors.Is(e, sql.ErrNoRows) {
			return l, e
		}
	}
	return l, nil
}
func (h *FeatureHandler) Send(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	var in struct {
		Ticket  string `json:"ticketId"`
		Phone   string `json:"recipientPhone"`
		Client  string `json:"clientName"`
		Body    string `json:"customMessage"`
		Trigger string `json:"triggerType"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	if in.Trigger == "" {
		in.Trigger = "MANUAL_RESEND"
	}
	if in.Trigger != "MANUAL_RESEND" && in.Trigger != "GATEWAY_TEST" {
		fail(w, 400, errors.New("Type d’envoi invalide"))
		return
	}
	c, err := h.config(r.Context(), tenant)
	if err != nil {
		fail(w, 500, err)
		return
	}
	var ticket *Ticket
	if in.Ticket != "" {
		ticket, err = h.ticket(r.Context(), tenant, station, in.Ticket)
		if err != nil {
			fail(w, 404, errors.New("Ticket introuvable"))
			return
		}
		if ticket.Status != "FINITION" && ticket.Status != "PRET_A_ENCAISSER" && ticket.Status != "PAYE_ESPECES" {
			fail(w, 409, errors.New("Le véhicule doit être prêt"))
			return
		}
		if in.Phone == "" {
			in.Phone = ticket.Phone
		}
		if in.Client == "" {
			in.Client = ticket.Client
		}
		if in.Body == "" {
			in.Body = domain.RenderSMS(c.Template, map[string]string{"client": ticket.Client, "modele": ticket.Model, "plaque": ticket.Plate, "station": ticket.Station, "ticket": ticket.Number, "montant": domain.FormatFCFA(ticket.Total)})
		}
	} else {
		if in.Phone == "" {
			fail(w, 400, errors.New("Numéro destinataire requis"))
			return
		}
		if in.Client == "" {
			in.Client = "Test Passerelle CI"
		}
		if in.Body == "" {
			in.Body = "[TEST PASSERELLE CI] Simulation locale"
		}
		in.Trigger = "GATEWAY_TEST"
	}
	log, err := h.dispatch(r.Context(), tenant, station, id.Email, c, in.Phone, in.Client, in.Body, in.Trigger, ticket)
	if err != nil {
		fail(w, 500, err)
		return
	}
	reply(w, 201, log)
}

type Ticket struct {
	ID, Number, Plate, Model, Client, Phone, Station, Status, Bay, Washer string
	Category                                                               string `json:"-"`
	Total                                                                  int
}

func (h *FeatureHandler) ticket(ctx context.Context, tenant, station, id string) (*Ticket, error) {
	var t Ticket
	err := h.db.QueryRowContext(ctx, `SELECT t.id::text,t.ticket_number,t.license_plate,t.vehicle_model,t.category,t.client_name,t.client_phone,s.name,t.status,t.total_fcfa,COALESCE(t.bay_id,''),COALESCE(t.washer_id::text,'') FROM wash_tickets t JOIN stations s ON s.id=t.station_id WHERE t.id=$1 AND t.tenant_id=$2 AND t.station_id=$3`, id, tenant, station).Scan(&t.ID, &t.Number, &t.Plate, &t.Model, &t.Category, &t.Client, &t.Phone, &t.Station, &t.Status, &t.Total, &t.Bay, &t.Washer)
	return &t, err
}
func (h *FeatureHandler) OrderStatus(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	var in struct {
		Status string `json:"status"`
		Bay    string `json:"bayId"`
		Washer string `json:"washerId"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	tx, err := h.beginTxWithScope(r.Context(), id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()
	var t Ticket
	err = tx.QueryRowContext(r.Context(), `SELECT t.id::text,t.ticket_number,t.license_plate,t.vehicle_model,t.category,t.client_name,t.client_phone,s.name,t.status,t.total_fcfa,COALESCE(t.bay_id,''),COALESCE(t.washer_id::text,'') FROM wash_tickets t JOIN stations s ON s.id=t.station_id WHERE t.id=$1 AND t.tenant_id=$2 AND t.station_id=$3 FOR UPDATE OF t`, chi.URLParam(r, "id"), tenant, station).Scan(&t.ID, &t.Number, &t.Plate, &t.Model, &t.Category, &t.Client, &t.Phone, &t.Station, &t.Status, &t.Total, &t.Bay, &t.Washer)
	if err != nil {
		fail(w, 404, errors.New("Ticket introuvable"))
		return
	}
	previousStatus := t.Status
	if t.Status == in.Status {
		_ = tx.Commit()
		existing, e := scanLog(h.db.QueryRowContext(r.Context(), logSelect+` WHERE tenant_id=$1 AND ticket_id=$2 AND trigger_type='AUTO_VEHICLE_READY'`, tenant, t.ID))
		if e == nil {
			reply(w, 200, map[string]any{"ticket": t, "smsLog": existing})
		} else {
			reply(w, 200, map[string]any{"ticket": t, "smsLog": nil})
		}
		return
	}
	if !domain.CanTransition(domain.TicketStatus(t.Status), domain.TicketStatus(in.Status)) {
		fail(w, 409, errors.New("Transition interdite"))
		return
	}
	if in.Status == "EN_LAVAGE" {
		bay := in.Bay
		if bay == "" {
			bay = t.Bay
		}
		if bay == "" {
			fail(w, 409, errors.New("Veuillez sélectionner une baie libre"))
			return
		}
		var free bool
		if err = tx.QueryRowContext(r.Context(), `SELECT status='LIBRE' FROM wash_bays WHERE id=$1 AND tenant_id=$2 AND station_id=$3 FOR UPDATE`, bay, tenant, station).Scan(&free); err != nil || !free {
			fail(w, 409, errors.New("Baie indisponible"))
			return
		}
		if _, err = tx.ExecContext(r.Context(), `UPDATE wash_bays SET status='OCCUPEE',current_ticket_id=$1,updated_at=NOW() WHERE id=$2 AND tenant_id=$3 AND station_id=$4`, t.ID, bay, tenant, station); err != nil {
			fail(w, 500, err)
			return
		}
		t.Bay = bay
		if in.Washer != "" {
			var exists bool
			if err = tx.QueryRowContext(r.Context(), `SELECT EXISTS(SELECT 1 FROM washers WHERE id=$1 AND tenant_id=$2 AND station_id=$3)`, in.Washer, tenant, station).Scan(&exists); err != nil || !exists {
				fail(w, 404, errors.New("Laveur introuvable"))
				return
			}
			t.Washer = in.Washer
		}
		if t.Washer != "" {
			if _, err = tx.ExecContext(r.Context(), `UPDATE washers SET status='EN_POSTE' WHERE id=$1 AND tenant_id=$2 AND station_id=$3`, t.Washer, tenant, station); err != nil {
				fail(w, 500, err)
				return
			}
		}
	}
	if (in.Status == "PRET_A_ENCAISSER" || in.Status == "ANNULE") && t.Bay != "" {
		if _, err = tx.ExecContext(r.Context(), `UPDATE wash_bays SET status='LIBRE',current_ticket_id=NULL,updated_at=NOW() WHERE id=$1 AND tenant_id=$2 AND station_id=$3 AND current_ticket_id=$4`, t.Bay, tenant, station, t.ID); err != nil {
			fail(w, 500, err)
			return
		}
	}
	if (in.Status == "PRET_A_ENCAISSER" || in.Status == "ANNULE") && t.Washer != "" {
		if _, err = tx.ExecContext(r.Context(), `UPDATE washers SET status='DISPONIBLE' WHERE id=$1 AND tenant_id=$2 AND station_id=$3 AND NOT EXISTS(SELECT 1 FROM wash_tickets WHERE washer_id=$1 AND tenant_id=$2 AND station_id=$3 AND id<>$4 AND status IN ('EN_LAVAGE','FINITION'))`, t.Washer, tenant, station, t.ID); err != nil {
			fail(w, 500, err)
			return
		}
	}
	if _, err = tx.ExecContext(r.Context(), `UPDATE wash_tickets SET status=$1,started_at=CASE WHEN $1='EN_LAVAGE' THEN NOW() ELSE started_at END,bay_id=NULLIF($5,''),washer_id=NULLIF($6,'')::uuid WHERE id=$2 AND tenant_id=$3 AND station_id=$4`, in.Status, t.ID, tenant, station, t.Bay, t.Washer); err != nil {
		fail(w, 500, err)
		return
	}
	t.Status = in.Status
	var log *SMSLog
	if in.Status == "FINITION" || (in.Status == "PRET_A_ENCAISSER" && previousStatus == "EN_LAVAGE") {
		c, e := h.configOn(r.Context(), tx, tenant)
		if e != nil {
			fail(w, 500, e)
			return
		}
		if c.Enabled {
			l, e := h.dispatchOn(r.Context(), tx, tenant, station, id.Email, c, t.Phone, t.Client, domain.RenderSMS(c.Template, map[string]string{"client": t.Client, "modele": t.Model, "plaque": t.Plate, "station": t.Station, "ticket": t.Number, "montant": domain.FormatFCFA(t.Total)}), "AUTO_VEHICLE_READY", &t)
			if e != nil {
				fail(w, 500, e)
				return
			}
			log = &l
		}
	}
	if err = tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	broker.Publish(tenant, AnalyticsEvent{Type: "ticket_status", TenantID: tenant, StationID: station, TicketID: t.ID})
	reply(w, 200, map[string]any{"ticket": t, "smsLog": log})
}

type Shift struct {
	ID         string `json:"id"`
	Tenant     string `json:"tenantId"`
	Station    string `json:"stationId"`
	Washer     string `json:"washerId"`
	Week       string `json:"weekStartISO"`
	Day        int    `json:"dayIndex"`
	Date       string `json:"dateISO"`
	Type       string `json:"shiftType"`
	Attendance string `json:"attendance"`
	Start      string `json:"startTime"`
	End        string `json:"endTime"`
	Check      string `json:"checkInTime,omitempty"`
	Note       string `json:"note,omitempty"`
	Actor      string `json:"updatedBy"`
	Updated    string `json:"updatedAt"`
}

const shiftSelect = `SELECT id::text,tenant_id::text,station_id::text,washer_id::text,to_char(week_start_iso,'YYYY-MM-DD'),day_index,to_char(date_iso,'YYYY-MM-DD'),shift_type,attendance,start_time,end_time,COALESCE(check_in_time,''),COALESCE(note,''),updated_by,updated_at FROM weekly_shift_assignments`

func scanShift(row interface{ Scan(...any) error }) (Shift, error) {
	var s Shift
	var updated time.Time
	err := row.Scan(&s.ID, &s.Tenant, &s.Station, &s.Washer, &s.Week, &s.Day, &s.Date, &s.Type, &s.Attendance, &s.Start, &s.End, &s.Check, &s.Note, &s.Actor, &updated)
	s.Updated = updated.UTC().Format(time.RFC3339)
	return s, err
}
func (h *FeatureHandler) washer(ctx context.Context, tenant, station, id string) bool {
	var exists bool
	_ = h.db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM washers WHERE id=$1 AND tenant_id=$2 AND station_id=$3)`, id, tenant, station).Scan(&exists)
	return exists
}
func (h *FeatureHandler) Shifts(w http.ResponseWriter, r *http.Request) {
	_, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	week := r.URL.Query().Get("weekStartISO")
	if week != "" && !domain.ValidDate(week) {
		fail(w, 400, errors.New("Semaine invalide"))
		return
	}
	var rows *sql.Rows
	var err error
	if week == "" {
		rows, err = h.db.QueryContext(r.Context(), shiftSelect+` WHERE tenant_id=$1 AND station_id=$2 ORDER BY date_iso,washer_id LIMIT 1000`, tenant, station)
	} else {
		d, _ := domain.Monday(week)
		rows, err = h.db.QueryContext(r.Context(), shiftSelect+` WHERE tenant_id=$1 AND station_id=$2 AND week_start_iso=$3 ORDER BY washer_id,day_index`, tenant, station, d.Format("2006-01-02"))
	}
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	shifts := []Shift{}
	for rows.Next() {
		s, e := scanShift(rows)
		if e != nil {
			fail(w, 500, e)
			return
		}
		shifts = append(shifts, s)
	}
	reply(w, 200, shifts)
}
func (h *FeatureHandler) Shift(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	var in struct {
		Washer     string `json:"washerId"`
		Date       string `json:"dateISO"`
		Type       string `json:"shiftType"`
		Attendance string `json:"attendance"`
		Check      string `json:"checkInTime"`
		Note       string `json:"note"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	if !h.washer(r.Context(), tenant, station, in.Washer) {
		fail(w, 404, errors.New("Laveur introuvable sur cette station"))
		return
	}
	start, end, att, valid := domain.ShiftWindow(in.Type)
	if !valid || !domain.ValidDate(in.Date) {
		fail(w, 400, errors.New("Date ou créneau invalide"))
		return
	}
	if in.Attendance != "" {
		if !domain.ValidAttendance(in.Attendance) {
			fail(w, 400, errors.New("Présence invalide"))
			return
		}
		att = in.Attendance
	}
	if in.Check != "" && !domain.ValidTime(in.Check) {
		fail(w, 400, errors.New("Heure de pointage invalide"))
		return
	}
	monday, _ := domain.Monday(in.Date)
	date, _ := time.Parse("2006-01-02", in.Date)
	day := int(date.Weekday())
	if day == 0 {
		day = 7
	}
	_, err := h.db.ExecContext(r.Context(), `INSERT INTO weekly_shift_assignments(id,tenant_id,station_id,washer_id,week_start_iso,day_index,date_iso,shift_type,attendance,start_time,end_time,check_in_time,note,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NULLIF($12,''),NULLIF($13,''),$14) ON CONFLICT(tenant_id,station_id,washer_id,date_iso) DO UPDATE SET shift_type=EXCLUDED.shift_type,attendance=EXCLUDED.attendance,start_time=EXCLUDED.start_time,end_time=EXCLUDED.end_time,check_in_time=EXCLUDED.check_in_time,note=EXCLUDED.note,updated_by=EXCLUDED.updated_by,updated_at=NOW()`, uuid.NewString(), tenant, station, in.Washer, monday.Format("2006-01-02"), day-1, in.Date, in.Type, att, start, end, in.Check, in.Note, id.Email)
	if err != nil {
		fail(w, 500, err)
		return
	}
	shift, err := scanShift(h.db.QueryRowContext(r.Context(), shiftSelect+` WHERE tenant_id=$1 AND station_id=$2 AND washer_id=$3 AND date_iso=$4`, tenant, station, in.Washer, in.Date))
	if err != nil {
		fail(w, 500, err)
		return
	}
	reply(w, 200, shift)
}
func (h *FeatureHandler) Rotate(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	if !h.requirePermission(w, id, PermPlanningManage) {
		return
	}
	var in struct {
		Week string `json:"weekStartISO"`
		Mode string `json:"mode"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	if in.Week == "" {
		in.Week = time.Now().Format("2006-01-02")
	}
	if !domain.ValidDate(in.Week) || (in.Mode != "" && in.Mode != "MATIN_SOIR_ALTERNE" && in.Mode != "EQUIPE_CONTINU") {
		fail(w, 400, errors.New("Semaine ou mode invalide"))
		return
	}
	if in.Mode == "" {
		in.Mode = "MATIN_SOIR_ALTERNE"
	}
	monday, _ := domain.Monday(in.Week)
	rows, err := h.db.QueryContext(r.Context(), `SELECT id::text,team_role,rotation_group FROM washers WHERE tenant_id=$1 AND station_id=$2 ORDER BY full_name`, tenant, station)
	if err != nil {
		fail(w, 500, err)
		return
	}
	type staff struct{ ID, Role, Group string }
	staffList := []staff{}
	for rows.Next() {
		var s staff
		if err = rows.Scan(&s.ID, &s.Role, &s.Group); err != nil {
			rows.Close()
			fail(w, 500, err)
			return
		}
		staffList = append(staffList, s)
	}
	rows.Close()
	tx, err := h.beginTxWithScope(r.Context(), id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()
	count := 0
	for idx, s := range staffList {
		for day := 0; day < 7; day++ {
			date := monday.AddDate(0, 0, day).Format("2006-01-02")
			rest := (idx + 6) % 7
			groupB := s.Group == "EQUIPE_B" || (s.Group != "EQUIPE_A" && idx%2 == 1)
			st := "MATIN"
			if day == rest {
				st = "REPOS_HEBDO"
			} else if in.Mode == "EQUIPE_CONTINU" {
				if s.Role == "CHEF_EQUIPE" {
					st = "JOURNEE"
				} else if groupB {
					st = "APRES_MIDI"
				}
			} else if s.Role == "CHEF_EQUIPE" {
				if day >= 3 && day < 5 {
					st = "JOURNEE"
				} else if day >= 5 {
					st = "APRES_MIDI"
				}
			} else {
				if (day < 3 && groupB) || (day >= 3 && !groupB) {
					st = "APRES_MIDI"
				}
			}
			var leave string
			_ = tx.QueryRowContext(r.Context(), `SELECT leave_type FROM staff_leave_requests WHERE tenant_id=$1 AND station_id=$2 AND washer_id=$3 AND status='APPROUVE' AND start_date_iso<=$4 AND end_date_iso>=$4 LIMIT 1`, tenant, station, s.ID, date).Scan(&leave)
			if leave != "" {
				st = domain.LeaveShift(leave)
			}
			start, end, att, _ := domain.ShiftWindow(st)
			_, err = tx.ExecContext(r.Context(), `INSERT INTO weekly_shift_assignments(id,tenant_id,station_id,washer_id,week_start_iso,day_index,date_iso,shift_type,attendance,start_time,end_time,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT(tenant_id,station_id,washer_id,date_iso) DO UPDATE SET shift_type=EXCLUDED.shift_type,start_time=EXCLUDED.start_time,end_time=EXCLUDED.end_time,attendance=CASE WHEN EXCLUDED.shift_type NOT IN ('CONGE_ANNUEL','ABSENCE_JUSTIFIEE','REPOS_HEBDO') AND weekly_shift_assignments.attendance IN ('PRESENT','EN_RETARD','ABSENT') THEN weekly_shift_assignments.attendance ELSE EXCLUDED.attendance END,check_in_time=CASE WHEN EXCLUDED.shift_type NOT IN ('CONGE_ANNUEL','ABSENCE_JUSTIFIEE','REPOS_HEBDO') AND weekly_shift_assignments.attendance IN ('PRESENT','EN_RETARD','ABSENT') THEN weekly_shift_assignments.check_in_time ELSE NULL END,updated_by=EXCLUDED.updated_by,updated_at=NOW()`, uuid.NewString(), tenant, station, s.ID, monday.Format("2006-01-02"), day, date, st, att, start, end, id.Email)
			if err != nil {
				fail(w, 500, err)
				return
			}
			count++
		}
	}
	if err = tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	reply(w, 201, map[string]int{"generatedCount": count})
}

type Leave struct {
	ID       string `json:"id"`
	Tenant   string `json:"tenantId"`
	Station  string `json:"stationId"`
	Washer   string `json:"washerId"`
	Type     string `json:"leaveType"`
	Start    string `json:"startDateISO"`
	End      string `json:"endDateISO"`
	Reason   string `json:"reason"`
	Status   string `json:"status"`
	Reviewer string `json:"reviewedBy,omitempty"`
	Created  string `json:"createdAt"`
}

const leaveSelect = `SELECT id::text,tenant_id::text,station_id::text,washer_id::text,leave_type,to_char(start_date_iso,'YYYY-MM-DD'),to_char(end_date_iso,'YYYY-MM-DD'),reason,status,COALESCE(reviewed_by,''),created_at FROM staff_leave_requests`

func scanLeave(row interface{ Scan(...any) error }) (Leave, error) {
	var l Leave
	var created time.Time
	err := row.Scan(&l.ID, &l.Tenant, &l.Station, &l.Washer, &l.Type, &l.Start, &l.End, &l.Reason, &l.Status, &l.Reviewer, &created)
	l.Created = created.UTC().Format(time.RFC3339)
	return l, err
}
func (h *FeatureHandler) Leaves(w http.ResponseWriter, r *http.Request) {
	_, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	rows, err := h.db.QueryContext(r.Context(), leaveSelect+` WHERE tenant_id=$1 AND station_id=$2 ORDER BY created_at DESC`, tenant, station)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	leaves := []Leave{}
	for rows.Next() {
		l, e := scanLeave(rows)
		if e != nil {
			fail(w, 500, e)
			return
		}
		leaves = append(leaves, l)
	}
	reply(w, 200, leaves)
}
func (h *FeatureHandler) Leave(w http.ResponseWriter, r *http.Request) {
	_, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	var in struct {
		Washer string `json:"washerId"`
		Type   string `json:"leaveType"`
		Start  string `json:"startDateISO"`
		End    string `json:"endDateISO"`
		Reason string `json:"reason"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	if !h.washer(r.Context(), tenant, station, in.Washer) {
		fail(w, 404, errors.New("Laveur introuvable"))
		return
	}
	if domain.LeaveShift(in.Type) == "" || !domain.ValidDate(in.Start) || !domain.ValidDate(in.End) || in.End < in.Start || strings.TrimSpace(in.Reason) == "" {
		fail(w, 400, errors.New("Dates, type et motif requis"))
		return
	}
	a, _ := time.Parse("2006-01-02", in.Start)
	b, _ := time.Parse("2006-01-02", in.End)
	if b.Sub(a).Hours()/24 >= 366 {
		fail(w, 400, errors.New("Un congé ne peut pas dépasser 366 jours"))
		return
	}
	var overlap bool
	err := h.db.QueryRowContext(r.Context(), `SELECT EXISTS(SELECT 1 FROM staff_leave_requests WHERE tenant_id=$1 AND station_id=$2 AND washer_id=$3 AND status<>'REFUSE' AND start_date_iso<=$4 AND end_date_iso>=$5)`, tenant, station, in.Washer, in.End, in.Start).Scan(&overlap)
	if err != nil {
		fail(w, 500, err)
		return
	}
	if overlap {
		fail(w, 409, errors.New("Demande existante sur cette période"))
		return
	}
	lid := uuid.NewString()
	_, err = h.db.ExecContext(r.Context(), `INSERT INTO staff_leave_requests(id,tenant_id,station_id,washer_id,leave_type,start_date_iso,end_date_iso,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, lid, tenant, station, in.Washer, in.Type, in.Start, in.End, strings.TrimSpace(in.Reason))
	if err != nil {
		fail(w, 500, err)
		return
	}
	l, err := scanLeave(h.db.QueryRowContext(r.Context(), leaveSelect+` WHERE id=$1`, lid))
	if err != nil {
		fail(w, 500, err)
		return
	}
	reply(w, 201, l)
}
func (h *FeatureHandler) Review(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	if !h.requirePermission(w, id, PermPlanningManage) {
		return
	}
	var in struct {
		Status string `json:"status"`
		Bay    string `json:"bayId"`
		Washer string `json:"washerId"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	if in.Status != "APPROUVE" && in.Status != "REFUSE" {
		fail(w, 400, errors.New("Statut invalide"))
		return
	}
	tx, err := h.beginTxWithScope(r.Context(), id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()
	l, err := scanLeave(tx.QueryRowContext(r.Context(), leaveSelect+` WHERE id=$1 AND tenant_id=$2 AND station_id=$3 FOR UPDATE`, chi.URLParam(r, "id"), tenant, station))
	if err != nil {
		fail(w, 404, errors.New("Demande introuvable"))
		return
	}
	if l.Status != "EN_ATTENTE" {
		fail(w, 409, errors.New("Demande déjà traitée"))
		return
	}
	_, err = tx.ExecContext(r.Context(), `UPDATE staff_leave_requests SET status=$1,reviewed_by=$2 WHERE id=$3`, in.Status, id.Email, l.ID)
	if err != nil {
		fail(w, 500, err)
		return
	}
	if in.Status == "APPROUVE" {
		start, _ := time.Parse("2006-01-02", l.Start)
		end, _ := time.Parse("2006-01-02", l.End)
		for d := start; !d.After(end); d = d.AddDate(0, 0, 1) {
			monday, _ := domain.Monday(d.Format("2006-01-02"))
			day := int(d.Weekday())
			if day == 0 {
				day = 7
			}
			_, err = tx.ExecContext(r.Context(), `INSERT INTO weekly_shift_assignments(id,tenant_id,station_id,washer_id,week_start_iso,day_index,date_iso,shift_type,attendance,start_time,end_time,note,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'CONGE','00:00','00:00',$9,$10) ON CONFLICT(tenant_id,station_id,washer_id,date_iso) DO UPDATE SET shift_type=EXCLUDED.shift_type,attendance='CONGE',start_time='00:00',end_time='00:00',check_in_time=NULL,note=EXCLUDED.note,updated_by=EXCLUDED.updated_by,updated_at=NOW()`, uuid.NewString(), tenant, station, l.Washer, monday.Format("2006-01-02"), day-1, d.Format("2006-01-02"), domain.LeaveShift(l.Type), l.Reason, id.Email)
			if err != nil {
				fail(w, 500, err)
				return
			}
		}
	}
	if err = tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	l.Status = in.Status
	l.Reviewer = id.Email
	reply(w, 200, l)
}
func (h *FeatureHandler) Role(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	if !h.requirePermission(w, id, PermWasherManage) {
		return
	}
	var in struct {
		Role  string `json:"teamRole"`
		Group string `json:"rotationGroup"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	if (in.Role != "" && in.Role != "LAVEUR" && in.Role != "CHEF_EQUIPE") || (in.Group != "" && in.Group != "EQUIPE_A" && in.Group != "EQUIPE_B" && in.Group != "POLYVALENT") {
		fail(w, 400, errors.New("Rôle ou rotation invalide"))
		return
	}
	res, err := h.db.ExecContext(r.Context(), `UPDATE washers SET team_role=COALESCE(NULLIF($1,''),team_role),rotation_group=COALESCE(NULLIF($2,''),rotation_group) WHERE id=$3 AND tenant_id=$4 AND station_id=$5`, in.Role, in.Group, chi.URLParam(r, "id"), tenant, station)
	if err != nil {
		fail(w, 500, err)
		return
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		fail(w, 404, errors.New("Laveur introuvable"))
		return
	}
	reply(w, 200, map[string]bool{"ok": true})
}

type WSWorkspace struct {
	Tenant         WSTenant         `json:"tenant"`
	Plan           WSPlan           `json:"plan"`
	Stations       []WSStation      `json:"stations"`
	ActiveStation  string           `json:"activeStationId"`
	Bays           []WSBay          `json:"bays"`
	Packages       []WSPackage      `json:"packages"`
	Options        []WSOption       `json:"options"`
	Washers        []WSWasher       `json:"washers"`
	Tickets        []WSTicket       `json:"tickets"`
	CashSessions   []WSCashSession  `json:"cashSessions"`
	CashLedger     []WSCashLedger   `json:"cashLedger"`
	Inventory      []WSInventory    `json:"inventory"`
	Customers      []WSCustomer     `json:"customers"`
	SMSConfig      SMSConfig    `json:"smsConfig"`
	SMSLogs        []WSSMSLog       `json:"smsLogs"`
	WeeklyShifts   []WSWeeklyShift  `json:"weeklyShifts"`
	LeaveRequests  []WSLeaveRequest `json:"leaveRequests"`
}

type WSTenant struct {
	ID                 string `json:"id"`
	Name               string `json:"name"`
	Slug               string `json:"slug"`
	PlanCode           string `json:"planCode"`
	Status             string `json:"status"`
	OwnerEmail         string `json:"ownerEmail"`
	SubscriptionEndsAt string `json:"subscriptionEndsAt"`
	CreatedAt          string `json:"createdAt"`
}

type WSPlanEntitlements struct {
	MaxStations                int  `json:"maxStations"`
	MaxUsers                   int  `json:"maxUsers"`
	AllowCrossStationAnalytics bool `json:"allowCrossStationAnalytics"`
	AllowInventoryModule       bool `json:"allowInventoryModule"`
	AllowLoyaltyCRM            bool `json:"allowLoyaltyCRM"`
	AllowCompensatingRefunds   bool `json:"allowCompensatingRefunds"`
}

type WSPlan struct {
	Code             string              `json:"code"`
	Name             string              `json:"name"`
	Description      string              `json:"description"`
	MonthlyPriceFCFA int                 `json:"monthlyPriceFCFA"`
	Entitlements     WSPlanEntitlements  `json:"entitlements"`
	UpdatedAt        string              `json:"updatedAt"`
}

func decodePlanEntitlements(raw []byte) WSPlanEntitlements {
	entitlements := WSPlanEntitlements{MaxStations: 1, MaxUsers: 1}
	var fields map[string]json.RawMessage
	if len(raw) == 0 || json.Unmarshal(raw, &fields) != nil {
		return entitlements
	}
	readInt := func(target *int, keys ...string) {
		for _, key := range keys {
			if value, ok := fields[key]; ok && json.Unmarshal(value, target) == nil {
				return
			}
		}
	}
	readBool := func(target *bool, keys ...string) {
		for _, key := range keys {
			if value, ok := fields[key]; ok && json.Unmarshal(value, target) == nil {
				return
			}
		}
	}
	readInt(&entitlements.MaxStations, "maxStations", "max_stations")
	readInt(&entitlements.MaxUsers, "maxUsers", "max_users")
	readBool(&entitlements.AllowCrossStationAnalytics, "allowCrossStationAnalytics", "allowCrossStationReport", "allow_cross_station_analytics", "allow_cross_station_report")
	readBool(&entitlements.AllowInventoryModule, "allowInventoryModule", "allow_inventory_module")
	readBool(&entitlements.AllowLoyaltyCRM, "allowLoyaltyCRM", "allow_loyalty_crm")
	readBool(&entitlements.AllowCompensatingRefunds, "allowCompensatingRefunds", "allow_compensating_refunds")
	return entitlements
}

type WSStation struct {
	ID                       string `json:"id"`
	TenantID                 string `json:"tenantId"`
	Code                     string `json:"code"`
	Name                     string `json:"name"`
	Commune                  string `json:"commune"`
	Address                  string `json:"address"`
	Phone                    string `json:"phone,omitempty"`
	ReceiptFooter            string `json:"receiptFooter,omitempty"`
	DefaultOpeningFloatFCFA  int    `json:"defaultOpeningFloatFCFA,omitempty"`
	IsActive                 bool   `json:"isActive"`
	CreatedAt                string `json:"createdAt"`
}

type WSBay struct {
	ID             string `json:"id"`
	Name           string `json:"name"`
	BayType        string `json:"bayType"`
	Status         string `json:"status"`
	CurrentTicketID string `json:"currentTicketId,omitempty"`
	UpdatedAt      string `json:"updatedAt"`
}

type WSPackage struct {
	ID                   string         `json:"id"`
	Name                 string         `json:"name"`
	Description          string         `json:"description"`
	DurationMinutes      int            `json:"durationMinutes"`
	CommissionRatePercent float64       `json:"commissionRatePercent"`
	PricesFCFA           map[string]int `json:"pricesFCFA"`
	ShampooML            int            `json:"shampooMl"`
	WaxML                int            `json:"waxMl"`
	RimCleanerML         int            `json:"rimCleanerMl"`
}

type WSOption struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	PriceFCFA  int    `json:"priceFCFA"`
}

type WSWasher struct {
	ID            string `json:"id"`
	FullName      string `json:"fullName"`
	Phone         string `json:"phone"`
	Specialty     string `json:"specialty"`
	Status        string `json:"status"`
	TeamRole      string `json:"teamRole"`
	RotationGroup string `json:"rotationGroup"`
}

type WSTicket struct {
	ID                 string  `json:"id"`
	TicketNumber       string  `json:"ticketNumber"`
	LicensePlate       string  `json:"licensePlate"`
	VehicleModel       string  `json:"vehicleModel"`
	Category           string  `json:"category"`
	ClientName         string  `json:"clientName"`
	ClientPhone        string  `json:"clientPhone"`
	PackageID          string  `json:"packageId"`
	PackageName        string  `json:"packageName"`
	ExtraOptions       []string `json:"extraOptions"`
	BayID              string  `json:"bayId,omitempty"`
	WasherID           string  `json:"washerId,omitempty"`
	Status             string  `json:"status"`
	BasePriceFCFA      int     `json:"basePriceFCFA"`
	OptionsPriceFCFA   int     `json:"optionsPriceFCFA"`
	DiscountFCFA       int     `json:"discountFCFA"`
	TotalFCFA          int     `json:"totalFCFA"`
	IsLoyaltyFree      bool    `json:"isLoyaltyFree"`
	CashReceivedFCFA   int     `json:"cashReceivedFCFA"`
	ChangeReturnedFCFA int     `json:"changeReturnedFCFA"`
	WasherCommission   int     `json:"washerCommissionFCFA"`
	CreatedAt          string  `json:"createdAt"`
	StartedAt          *string `json:"startedAt,omitempty"`
	PaidAt             *string `json:"paidAt,omitempty"`
}

type WSCashSession struct {
	ID               string  `json:"id"`
	OpenedAt         string  `json:"openedAt"`
	ClosedAt         *string `json:"closedAt,omitempty"`
	OpeningFloatFCFA int     `json:"openingFloatFCFA"`
	TotalCashInFCFA  int     `json:"totalCashInFCFA"`
	TotalCashOutFCFA int     `json:"totalCashOutFCFA"`
	ExpectedCashFCFA int     `json:"expectedCashFCFA"`
	CountedCashFCFA  *int    `json:"countedCashFCFA,omitempty"`
	VarianceFCFA     *int    `json:"varianceFCFA,omitempty"`
	Status           string  `json:"status"`
}

type WSCashLedger struct {
	ID                 string `json:"id"`
	SessionID          string `json:"sessionId"`
	TicketID           string `json:"ticketId,omitempty"`
	EntryType          string `json:"entryType"`
	Direction          string `json:"direction"`
	AmountFCFA         int64  `json:"amountFCFA"`
	CashReceivedFCFA   int64  `json:"cashReceivedFCFA"`
	ChangeReturnedFCFA int64  `json:"changeReturnedFCFA"`
	Reason             string `json:"reason"`
	IdempotencyKey     string `json:"idempotencyKey"`
	OperatorName       string `json:"operatorName"`
	CreatedAt          string `json:"createdAt"`
}

type WSInventory struct {
	ID            string  `json:"id"`
	Name          string  `json:"name"`
	Unit          string  `json:"unit"`
	Quantity      float64 `json:"quantity"`
	MinThreshold  float64 `json:"minThreshold"`
	UnitCostFCFA  int     `json:"unitCostFCFA"`
	UpdatedAt     string  `json:"updatedAt"`
}

type WSCustomer struct {
	LicensePlate   string `json:"licensePlate"`
	ClientName     string `json:"clientName"`
	ClientPhone    string `json:"clientPhone"`
	VehicleModel   string `json:"vehicleModel"`
	Category       string `json:"category"`
	WashCount      int    `json:"washCount"`
	TotalSpentFCFA int    `json:"totalSpentFCFA"`
	LastVisitAt    string `json:"lastVisitAt"`
}

type WSSMSLog struct {
	ID               string  `json:"id"`
	TicketID         *string `json:"ticketId,omitempty"`
	TicketNumber     string  `json:"ticketNumber,omitempty"`
	Plate            string  `json:"licensePlate,omitempty"`
	Client           string  `json:"clientName"`
	Phone            string  `json:"recipientPhone"`
	Carrier          string  `json:"carrierLabel"`
	Provider         string  `json:"provider"`
	Sender           string  `json:"senderId"`
	Body             string  `json:"messageBody"`
	Trigger          string  `json:"triggerType"`
	Status           string  `json:"status"`
	Gateway          string  `json:"gatewayMessageId"`
	Receipt          string  `json:"deliveryReceiptCode"`
	Latency          int     `json:"latencyMs"`
	Cost             int     `json:"costFCFA"`
	Error            string  `json:"errorReason,omitempty"`
	Actor            string  `json:"triggeredBy"`
	Created          string  `json:"createdAt"`
}

type WSWeeklyShift struct {
	ID         string `json:"id"`
	Washer     string `json:"washerId"`
	Week       string `json:"weekStartISO"`
	Day        int    `json:"dayIndex"`
	Date       string `json:"dateISO"`
	Type       string `json:"shiftType"`
	Attendance string `json:"attendance"`
	Start      string `json:"startTime"`
	End        string `json:"endTime"`
	Check      string `json:"checkInTime,omitempty"`
	Note       string `json:"note,omitempty"`
	Actor      string `json:"updatedBy"`
	Updated    string `json:"updatedAt"`
}

type WSLeaveRequest struct {
	ID       string `json:"id"`
	Washer   string `json:"washerId"`
	Type     string `json:"leaveType"`
	Start    string `json:"startDateISO"`
	End      string `json:"endDateISO"`
	Reason   string `json:"reason"`
	Status   string `json:"status"`
	Reviewer string `json:"reviewedBy,omitempty"`
	Created  string `json:"createdAt"`
}

func (h *FeatureHandler) Workspace(w http.ResponseWriter, r *http.Request) {
	_, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()

	var tenantRow WSTenant
	err := h.db.QueryRowContext(ctx, `SELECT t.id::text,t.name,t.slug,t.plan_code,t.status,t.owner_email,COALESCE((SELECT to_char(s.ends_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM subscriptions s WHERE s.tenant_id=t.id ORDER BY s.ends_at DESC LIMIT 1),''),to_char(t.created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM tenants t WHERE t.id=$1`, tenant).Scan(&tenantRow.ID, &tenantRow.Name, &tenantRow.Slug, &tenantRow.PlanCode, &tenantRow.Status, &tenantRow.OwnerEmail, &tenantRow.SubscriptionEndsAt, &tenantRow.CreatedAt)
	if err != nil {
		fail(w, 500, err)
		return
	}

	var planRow WSPlan
	var planEntitlements []byte
	err = h.db.QueryRowContext(ctx, `SELECT code,name,COALESCE(description,''),COALESCE(monthly_price_fcfa,0),entitlements,to_char(updated_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM subscription_plans WHERE code=$1`, tenantRow.PlanCode).Scan(&planRow.Code, &planRow.Name, &planRow.Description, &planRow.MonthlyPriceFCFA, &planEntitlements, &planRow.UpdatedAt)
	if err != nil {
		fail(w, 500, err)
		return
	}
	planRow.Entitlements = decodePlanEntitlements(planEntitlements)

	rows, err := h.db.QueryContext(ctx, `SELECT st.id::text,st.tenant_id::text,st.code,st.name,st.commune,COALESCE(st.address,''),COALESCE(ss.phone,''),COALESCE(ss.receipt_footer,''),COALESCE(ss.default_opening_float_fcfa,0),st.is_active,to_char(st.created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM stations st LEFT JOIN station_settings ss ON ss.station_id=st.id WHERE st.tenant_id=$1 ORDER BY st.name`, tenant)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	stations := make([]WSStation, 0)
	for rows.Next() {
		var s WSStation
		if err := rows.Scan(&s.ID, &s.TenantID, &s.Code, &s.Name, &s.Commune, &s.Address, &s.Phone, &s.ReceiptFooter, &s.DefaultOpeningFloatFCFA, &s.IsActive, &s.CreatedAt); err != nil {
			fail(w, 500, err)
			return
		}
		stations = append(stations, s)
	}

	var activeStationID string
	if station != "" {
		activeStationID = station
	} else if len(stations) > 0 {
		activeStationID = stations[0].ID
	}

	rows, err = h.db.QueryContext(ctx, `SELECT id,name,bay_type,status,COALESCE(current_ticket_id::text,''),to_char(updated_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM wash_bays WHERE station_id=$1 ORDER BY name`, activeStationID)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	bays := make([]WSBay, 0)
	for rows.Next() {
		var b WSBay
		if err := rows.Scan(&b.ID, &b.Name, &b.BayType, &b.Status, &b.CurrentTicketID, &b.UpdatedAt); err != nil {
			fail(w, 500, err)
			return
		}
		bays = append(bays, b)
	}

	rows, err = h.db.QueryContext(ctx, `SELECT p.id,p.name,p.description,COALESCE(tps.duration_minutes,p.duration_minutes),COALESCE(tps.commission_rate,p.commission_rate),COALESCE(tps.prices_fcfa,p.prices_fcfa),p.shampoo_ml,p.wax_ml,p.rim_cleaner_ml FROM service_packages p LEFT JOIN tenant_service_package_settings tps ON tps.package_id=p.id AND tps.tenant_id=$1 ORDER BY p.name`, tenant)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	packages := make([]WSPackage, 0)
	for rows.Next() {
		var p WSPackage
		var storedRate float64
		var prices []byte
		if err := rows.Scan(&p.ID, &p.Name, &p.Description, &p.DurationMinutes, &storedRate, &prices, &p.ShampooML, &p.WaxML, &p.RimCleanerML); err != nil {
			fail(w, 500, err)
			return
		}
		p.CommissionRatePercent = domain.CommissionRatePercent(storedRate)
		if err := json.Unmarshal(prices, &p.PricesFCFA); err != nil {
			fail(w, 500, err)
			return
		}
		if p.PricesFCFA == nil {
			p.PricesFCFA = map[string]int{}
		}
		packages = append(packages, p)
	}

	rows, err = h.db.QueryContext(ctx, `SELECT id,name,quantity,min_threshold,unit_cost_fcfa,to_char(updated_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM inventory_items WHERE station_id=$1 ORDER BY name`, activeStationID)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	inventory := make([]WSInventory, 0)
	for rows.Next() {
		var inv WSInventory
		if err := rows.Scan(&inv.ID, &inv.Name, &inv.Quantity, &inv.MinThreshold, &inv.UnitCostFCFA, &inv.UpdatedAt); err != nil {
			fail(w, 500, err)
			return
		}
		inventory = append(inventory, inv)
	}

	rows, err = h.db.QueryContext(ctx, `SELECT id,full_name,phone,specialty,status,team_role,rotation_group FROM washers WHERE station_id=$1 ORDER BY full_name`, activeStationID)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	washers := make([]WSWasher, 0)
	for rows.Next() {
		var washerRow WSWasher
		if err := rows.Scan(&washerRow.ID, &washerRow.FullName, &washerRow.Phone, &washerRow.Specialty, &washerRow.Status, &washerRow.TeamRole, &washerRow.RotationGroup); err != nil {
			fail(w, 500, err)
			return
		}
		washers = append(washers, washerRow)
	}

	rows, err = h.db.QueryContext(ctx, `SELECT id::text,ticket_number,license_plate,vehicle_model,category,client_name,client_phone,package_id,package_name,COALESCE(extra_options,'[]'::jsonb),COALESCE(bay_id::text,''),COALESCE(washer_id::text,''),status,base_price_fcfa,options_price_fcfa,discount_fcfa,total_fcfa,is_loyalty_free,cash_received_fcfa,change_returned_fcfa,washer_commission_fcfa,to_char(created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),CASE WHEN started_at IS NULL THEN NULL ELSE to_char(started_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') END,CASE WHEN paid_at IS NULL THEN NULL ELSE to_char(paid_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') END FROM wash_tickets WHERE station_id=$1 ORDER BY created_at DESC`, activeStationID)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	tickets := make([]WSTicket, 0)
	for rows.Next() {
		var t WSTicket
		var opts []byte
		if err := rows.Scan(&t.ID, &t.TicketNumber, &t.LicensePlate, &t.VehicleModel, &t.Category, &t.ClientName, &t.ClientPhone, &t.PackageID, &t.PackageName, &opts, &t.BayID, &t.WasherID, &t.Status, &t.BasePriceFCFA, &t.OptionsPriceFCFA, &t.DiscountFCFA, &t.TotalFCFA, &t.IsLoyaltyFree, &t.CashReceivedFCFA, &t.ChangeReturnedFCFA, &t.WasherCommission, &t.CreatedAt, &t.StartedAt, &t.PaidAt); err != nil {
			fail(w, 500, err)
			return
		}
		_ = json.Unmarshal(opts, &t.ExtraOptions)
		tickets = append(tickets, t)
	}

	rows, err = h.db.QueryContext(ctx, `SELECT id::text,session_id,COALESCE(ticket_id::text,''),entry_type,direction,amount_fcfa,cash_received_fcfa,change_returned_fcfa,reason,idempotency_key,operator_name,to_char(created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM cash_ledger_entries WHERE station_id=$1 ORDER BY created_at DESC`, activeStationID)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	ledger := make([]WSCashLedger, 0)
	for rows.Next() {
		var l WSCashLedger
		if err := rows.Scan(&l.ID, &l.SessionID, &l.TicketID, &l.EntryType, &l.Direction, &l.AmountFCFA, &l.CashReceivedFCFA, &l.ChangeReturnedFCFA, &l.Reason, &l.IdempotencyKey, &l.OperatorName, &l.CreatedAt); err != nil {
			fail(w, 500, err)
			return
		}
		ledger = append(ledger, l)
	}

	rows, err = h.db.QueryContext(ctx, `SELECT id::text,opened_at,CASE WHEN closed_at IS NULL THEN NULL ELSE to_char(closed_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') END,opening_float_fcfa,total_cash_in_fcfa,total_cash_out_fcfa,expected_cash_fcfa,counted_cash_fcfa,variance_fcfa,status FROM cash_sessions WHERE station_id=$1 ORDER BY opened_at DESC`, activeStationID)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	sessions := make([]WSCashSession, 0)
	for rows.Next() {
		var s WSCashSession
		if err := rows.Scan(&s.ID, &s.OpenedAt, &s.ClosedAt, &s.OpeningFloatFCFA, &s.TotalCashInFCFA, &s.TotalCashOutFCFA, &s.ExpectedCashFCFA, &s.CountedCashFCFA, &s.VarianceFCFA, &s.Status); err != nil {
			fail(w, 500, err)
			return
		}
		sessions = append(sessions, s)
	}

	rows, err = h.db.QueryContext(ctx, `SELECT license_plate,client_name,client_phone,vehicle_model,category,wash_count,total_spent_fcfa,to_char(last_visit_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM customers_loyalty WHERE tenant_id=$1 ORDER BY client_name`, tenant)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	customers := make([]WSCustomer, 0)
	for rows.Next() {
		var c WSCustomer
		if err := rows.Scan(&c.LicensePlate, &c.ClientName, &c.ClientPhone, &c.VehicleModel, &c.Category, &c.WashCount, &c.TotalSpentFCFA, &c.LastVisitAt); err != nil {
			fail(w, 500, err)
			return
		}
		customers = append(customers, c)
	}

	smsCfg, err := h.configOn(ctx, h.db, tenant)
	if err != nil {
		fail(w, 500, err)
		return
	}

	rows, err = h.db.QueryContext(ctx, logSelect+` WHERE tenant_id=$1 AND station_id=$2 ORDER BY created_at DESC LIMIT 60`, tenant, activeStationID)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	smsLogs := make([]WSSMSLog, 0)
	for rows.Next() {
		var id_, tid, tn, plate, client, phone, carrier, prov, sender, body, trig, status, gw, rcpt, errReason, actor, created string
		var latency, cost int
		if err := rows.Scan(&id_, &tid, &tn, &plate, &client, &phone, &carrier, &prov, &sender, &body, &trig, &status, &gw, &rcpt, &latency, &cost, &errReason, &actor, &created); err != nil {
			fail(w, 500, err)
			return
		}
		smsLogs = append(smsLogs, WSSMSLog{ID: id_, TicketID: &tid, TicketNumber: tn, Plate: plate, Client: client, Phone: phone, Carrier: carrier, Provider: prov, Sender: sender, Body: body, Trigger: trig, Status: status, Gateway: gw, Receipt: rcpt, Latency: latency, Cost: cost, Error: errReason, Actor: actor, Created: created})
	}

	rows, err = h.db.QueryContext(ctx, shiftSelect+` WHERE tenant_id=$1 AND station_id=$2 ORDER BY date_iso,washer_id LIMIT 1000`, tenant, activeStationID)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	shifts := make([]WSWeeklyShift, 0)
	for rows.Next() {
		var s WSWeeklyShift
		var updated time.Time
		if err := rows.Scan(&s.ID, &s.Washer, &s.Week, &s.Day, &s.Date, &s.Type, &s.Attendance, &s.Start, &s.End, &s.Check, &s.Note, &s.Actor, &updated); err != nil {
			fail(w, 500, err)
			return
		}
		s.Updated = updated.UTC().Format(time.RFC3339)
		shifts = append(shifts, s)
	}

	rows, err = h.db.QueryContext(ctx, leaveSelect+` WHERE tenant_id=$1 AND station_id=$2 ORDER BY created_at DESC`, tenant, activeStationID)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	leaves := make([]WSLeaveRequest, 0)
	for rows.Next() {
		var l WSLeaveRequest
		var created time.Time
		if err := rows.Scan(&l.ID, &l.Washer, &l.Type, &l.Start, &l.End, &l.Reason, &l.Status, &l.Reviewer, &created); err != nil {
			fail(w, 500, err)
			return
		}
		l.Created = created.UTC().Format(time.RFC3339)
		leaves = append(leaves, l)
	}

	reply(w, 200, WSWorkspace{
		Tenant:        tenantRow,
		Plan:          planRow,
		Stations:      stations,
		ActiveStation: activeStationID,
		Bays:          bays,
		Packages:      packages,
		Options:       []WSOption{},
		Washers:       washers,
		Tickets:       tickets,
		CashSessions:  sessions,
		CashLedger:    ledger,
		Inventory:     inventory,
		Customers:     customers,
		SMSConfig:     smsCfg,
		SMSLogs:       smsLogs,
		WeeklyShifts:  shifts,
		LeaveRequests: leaves,
	})
}

type CashOpenInput struct {
	OpeningFloatFCFA int `json:"openingFloatFCFA"`
}

func (h *FeatureHandler) CashOpen(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	var in CashOpenInput
	if !decodeBody(w, r, &in) {
		return
	}
	if in.OpeningFloatFCFA <= 0 {
		fail(w, 400, errors.New("Fond de caisse doit être strictement positif"))
		return
	}
	idemKey := r.Header.Get("Idempotency-Key")
	if idemKey == "" {
		fail(w, 400, errors.New("Clé d'idempotence requise"))
		return
	}
	if cached, err := h.getCachedIdempotency(r.Context(), tenant, idemKey, "/api/v1/app/cash/open"); err == nil {
		reply(w, 200, cached)
		return
	} else if !errors.Is(err, sql.ErrNoRows) {
		fail(w, 500, err)
		return
	}
	tx, err := h.beginTxWithScope(r.Context(), id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()
	var lockedStation string
	err = tx.QueryRowContext(r.Context(), `SELECT id::text FROM stations WHERE id=$1 AND tenant_id=$2 FOR UPDATE`, station, tenant).Scan(&lockedStation)
	if err != nil {
		fail(w, 409, errors.New("Station introuvable pour l'ouverture de caisse"))
		return
	}
	var existing string
	err = tx.QueryRowContext(r.Context(), `SELECT id::text FROM cash_sessions WHERE status='OUVERTE' AND tenant_id=$1 AND station_id=$2 LIMIT 1`, tenant, station).Scan(&existing)
	if err == nil {
		fail(w, 409, errors.New("Une caisse est déjà ouverte pour cette station"))
		return
	}
	if err != sql.ErrNoRows {
		fail(w, 500, err)
		return
	}
	sid := uuid.NewString()
	now := time.Now().UTC()
	_, err = tx.ExecContext(r.Context(), `INSERT INTO cash_sessions(id,tenant_id,station_id,opened_at,opening_float_fcfa,total_cash_in_fcfa,total_cash_out_fcfa,expected_cash_fcfa,status) VALUES($1,$2,$3,$4,$5,0,0,$5,'OUVERTE')`, sid, tenant, station, now, in.OpeningFloatFCFA)
	if err != nil {
		fail(w, 500, err)
		return
	}
	lid := uuid.NewString()
	_, err = tx.ExecContext(r.Context(), `INSERT INTO cash_ledger_entries(id,tenant_id,station_id,session_id,entry_type,direction,amount_fcfa,cash_received_fcfa,change_returned_fcfa,reason,idempotency_key,operator_name) VALUES($1,$2,$3,$4,'OPENING_FLOAT','IN',$5,$5,0,$6,$7,$8)`, lid, tenant, station, sid, in.OpeningFloatFCFA, `Ouverture de caisse espèces (Fond initial)`, idemKey, id.Email)
	if err != nil {
		fail(w, 500, err)
		return
	}
	resp := map[string]any{"ok": true, "sessionId": sid, "openingFloatFCFA": in.OpeningFloatFCFA, "status": "OUVERTE", "openedAt": now.Format(time.RFC3339)}
	if err := h.recordIdempotency(r.Context(), tx, tenant, idemKey, "/api/v1/app/cash/open", resp); err != nil {
		failIdempotency(w, err)
		return
	}
	if err = tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	reply(w, 201, resp)
}

type CashPaymentInput struct {
	TicketID         string `json:"ticketId"`
	CashReceivedFCFA int    `json:"cashReceivedFCFA"`
}

func (h *FeatureHandler) CashPayment(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	var in CashPaymentInput
	if !decodeBody(w, r, &in) {
		return
	}
	idemKey := r.Header.Get("Idempotency-Key")
	if idemKey == "" {
		fail(w, 400, errors.New("Clé d'idempotence requise"))
		return
	}
	if cached, err := h.getCachedIdempotency(r.Context(), tenant, idemKey, "/api/v1/app/cash/payments"); err == nil {
		reply(w, 200, cached)
		return
	} else if !errors.Is(err, sql.ErrNoRows) {
		fail(w, 500, err)
		return
	}
	tx, err := h.beginTxWithScope(r.Context(), id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()
	var sessionID string
	var openingFloat, totalIn, totalOut int
	err = tx.QueryRowContext(r.Context(), `SELECT id::text,opening_float_fcfa,total_cash_in_fcfa,total_cash_out_fcfa FROM cash_sessions WHERE status='OUVERTE' AND tenant_id=$1 AND station_id=$2 ORDER BY opened_at DESC LIMIT 1 FOR UPDATE`, tenant, station).Scan(&sessionID, &openingFloat, &totalIn, &totalOut)
	if err != nil {
		fail(w, 409, errors.New("Aucune caisse ouverte pour cette station"))
		return
	}
	var t Ticket
	err = tx.QueryRowContext(r.Context(), `SELECT t.id::text,t.ticket_number,t.license_plate,t.vehicle_model,t.category,t.client_name,t.client_phone,s.name,t.status,t.total_fcfa,COALESCE(t.bay_id,''),COALESCE(t.washer_id::text,'') FROM wash_tickets t JOIN stations s ON s.id=t.station_id WHERE t.id=$1 AND t.tenant_id=$2 AND t.station_id=$3 FOR UPDATE OF t`, in.TicketID, tenant, station).Scan(&t.ID, &t.Number, &t.Plate, &t.Model, &t.Category, &t.Client, &t.Phone, &t.Station, &t.Status, &t.Total, &t.Bay, &t.Washer)
	if err != nil {
		fail(w, 404, errors.New("Ticket introuvable"))
		return
	}
	if !domain.CanTransition(domain.TicketStatus(t.Status), domain.StatusPaidCash) {
		fail(w, 409, errors.New("Transition de statut interdite"))
		return
	}
	if in.CashReceivedFCFA < t.Total {
		fail(w, 409, errors.New("Montant reçu insuffisant"))
		return
	}
	if t.Total == 0 && in.CashReceivedFCFA != 0 {
		fail(w, 400, errors.New("Aucun montant espèces ne doit être remis pour un ticket gratuit"))
		return
	}
	now := time.Now().UTC()
	change := in.CashReceivedFCFA - t.Total
	_, err = tx.ExecContext(r.Context(), `UPDATE wash_tickets SET status='PAYE_ESPECES',cash_received_fcfa=$2,change_returned_fcfa=$3,paid_at=$4 WHERE id=$5 AND tenant_id=$6 AND station_id=$7`, t.ID, in.CashReceivedFCFA, change, now, in.TicketID, tenant, station)
	if err != nil {
		fail(w, 500, err)
		return
	}
	if t.Bay != "" {
		if _, err = tx.ExecContext(r.Context(), `UPDATE wash_bays SET status='LIBRE',current_ticket_id=NULL,updated_at=NOW() WHERE id=$1 AND current_ticket_id=$2 AND tenant_id=$3 AND station_id=$4`, t.Bay, t.ID, tenant, station); err != nil {
			fail(w, 500, err)
			return
		}
	}
	lid := uuid.NewString()
	_, err = tx.ExecContext(r.Context(), `INSERT INTO cash_ledger_entries(id,tenant_id,station_id,session_id,ticket_id,entry_type,direction,amount_fcfa,cash_received_fcfa,change_returned_fcfa,reason,idempotency_key,operator_name) SELECT $1,$2,$3,$4,$5,'PAYMENT_IN','IN',$6,$7,$8,$9,$10,$11 WHERE $6>0`, lid, tenant, station, sessionID, t.ID, t.Total, in.CashReceivedFCFA, change, fmt.Sprintf("Encaissement espèces %s (%s)", t.Number, t.Plate), idemKey, id.Email)
	if err != nil {
		fail(w, 500, err)
		return
	}
	var planEntitlementsJSON []byte
	err = tx.QueryRowContext(r.Context(), `SELECT p.entitlements FROM tenants t JOIN subscription_plans p ON p.code=t.plan_code WHERE t.id=$1`, tenant).Scan(&planEntitlementsJSON)
	if err != nil {
		fail(w, 500, err)
		return
	}
	if decodePlanEntitlements(planEntitlementsJSON).AllowLoyaltyCRM {
		_, err = tx.ExecContext(r.Context(), `INSERT INTO customers_loyalty(license_plate,client_name,client_phone,vehicle_model,category,wash_count,total_spent_fcfa,last_visit_at,tenant_id) VALUES($1,$2,$3,$4,$5,1,$6,NOW(),$7) ON CONFLICT(tenant_id,license_plate) DO UPDATE SET client_name=EXCLUDED.client_name,client_phone=EXCLUDED.client_phone,vehicle_model=EXCLUDED.vehicle_model,category=EXCLUDED.category,wash_count=customers_loyalty.wash_count+1,total_spent_fcfa=customers_loyalty.total_spent_fcfa+$6,last_visit_at=NOW()`, t.Plate, t.Client, t.Phone, t.Model, t.Category, t.Total, tenant)
		if err != nil {
			fail(w, 500, err)
			return
		}
	}
	newTotalIn := totalIn + t.Total
	newExpected := openingFloat + newTotalIn - totalOut
	_, err = tx.ExecContext(r.Context(), `UPDATE cash_sessions SET total_cash_in_fcfa=$2,expected_cash_fcfa=$3 WHERE id=$4 AND tenant_id=$5 AND station_id=$6`, sessionID, newTotalIn, newExpected, sessionID, tenant, station)
	if err != nil {
		fail(w, 500, err)
		return
	}
	resp := map[string]any{"ok": true, "ticketId": t.ID, "ticketNumber": t.Number, "totalFCFA": t.Total, "cashReceivedFCFA": in.CashReceivedFCFA, "changeReturnedFCFA": change, "sessionId": sessionID, "paidAt": now.Format(time.RFC3339)}
	if err := h.recordIdempotency(r.Context(), tx, tenant, idemKey, "/api/v1/app/cash/payments", resp); err != nil {
		failIdempotency(w, err)
		return
	}
	if err = tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	broker.Publish(tenant, AnalyticsEvent{Type: "cash_payment", TenantID: tenant, StationID: station, TicketID: t.ID})
	reply(w, 200, resp)
}

type CashRefundInput struct {
	ParentEntryID string `json:"parentEntryId"`
	AmountFCFA    int    `json:"amountFCFA"`
	Reason        string `json:"reason"`
}

func (h *FeatureHandler) CashRefund(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	if !h.requirePermission(w, id, PermCashRefund) {
		return
	}
	var in CashRefundInput
	if !decodeBody(w, r, &in) {
		return
	}
	if in.AmountFCFA <= 0 || strings.TrimSpace(in.Reason) == "" {
		fail(w, 400, errors.New("Paiement d'origine, montant positif et motif requis"))
		return
	}
	if _, err := uuid.Parse(in.ParentEntryID); err != nil {
		fail(w, 400, errors.New("Identifiant de paiement d'origine invalide"))
		return
	}
	idemKey := r.Header.Get("Idempotency-Key")
	if idemKey == "" {
		fail(w, 400, errors.New("Clé d'idempotence requise"))
		return
	}
	if cached, err := h.getCachedIdempotency(r.Context(), tenant, idemKey, "/api/v1/app/cash/refunds"); err == nil {
		reply(w, 200, cached)
		return
	} else if !errors.Is(err, sql.ErrNoRows) {
		fail(w, 500, err)
		return
	}
	tx, err := h.beginTxWithScope(r.Context(), id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()
	var sessionID string
	var openingFloat, totalIn, totalOut int
	err = tx.QueryRowContext(r.Context(), `SELECT id::text,opening_float_fcfa,total_cash_in_fcfa,total_cash_out_fcfa FROM cash_sessions WHERE status='OUVERTE' AND tenant_id=$1 AND station_id=$2 ORDER BY opened_at DESC LIMIT 1 FOR UPDATE`, tenant, station).Scan(&sessionID, &openingFloat, &totalIn, &totalOut)
	if err != nil {
		fail(w, 409, errors.New("Aucune caisse ouverte pour cette station"))
		return
	}
	var originalPaid int64
	err = tx.QueryRowContext(r.Context(), `SELECT amount_fcfa FROM cash_ledger_entries WHERE id=$1 AND tenant_id=$2 AND station_id=$3 AND entry_type='PAYMENT_IN' FOR UPDATE`, in.ParentEntryID, tenant, station).Scan(&originalPaid)
	if errors.Is(err, sql.ErrNoRows) {
		fail(w, 404, errors.New("Paiement d'origine introuvable"))
		return
	}
	if err != nil {
		fail(w, 500, err)
		return
	}
	var alreadyRefunded int64
	err = tx.QueryRowContext(r.Context(), `SELECT COALESCE(SUM(amount_fcfa),0) FROM cash_ledger_entries WHERE tenant_id=$1 AND station_id=$2 AND entry_type='REFUND_OUT' AND parent_entry_id=$3`, tenant, station, in.ParentEntryID).Scan(&alreadyRefunded)
	if err != nil {
		fail(w, 500, err)
		return
	}
	if alreadyRefunded+int64(in.AmountFCFA) > originalPaid {
		fail(w, 409, errors.New("Le remboursement dépasse le montant net encaissé"))
		return
	}
	lid := uuid.NewString()
	_, err = tx.ExecContext(r.Context(), `INSERT INTO cash_ledger_entries(id,tenant_id,station_id,session_id,parent_entry_id,entry_type,direction,amount_fcfa,cash_received_fcfa,change_returned_fcfa,reason,idempotency_key,operator_name) VALUES($1,$2,$3,$4,$5,'REFUND_OUT','OUT',$6,0,0,$7,$8,$9)`, lid, tenant, station, sessionID, in.ParentEntryID, in.AmountFCFA, in.Reason, idemKey, id.Email)
	if err != nil {
		fail(w, 500, err)
		return
	}
	newTotalOut := totalOut + in.AmountFCFA
	newExpected := openingFloat + totalIn - newTotalOut
	_, err = tx.ExecContext(r.Context(), `UPDATE cash_sessions SET total_cash_out_fcfa=$2,expected_cash_fcfa=$3 WHERE id=$4 AND tenant_id=$5 AND station_id=$6`, sessionID, newTotalOut, newExpected, sessionID, tenant, station)
	if err != nil {
		fail(w, 500, err)
		return
	}
	resp := map[string]any{"ok": true, "refundId": lid, "amountFCFA": in.AmountFCFA, "sessionId": sessionID}
	if err := h.recordIdempotency(r.Context(), tx, tenant, idemKey, "/api/v1/app/cash/refunds", resp); err != nil {
		failIdempotency(w, err)
		return
	}
	if err = tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	reply(w, 201, resp)
}

type CashExpenseInput struct {
	Category   string `json:"category"`
	Description string `json:"description"`
	AmountFCFA int    `json:"amountFCFA"`
	WasherID   string `json:"washerId,omitempty"`
}

func (h *FeatureHandler) CashExpense(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	var in CashExpenseInput
	if !decodeBody(w, r, &in) {
		return
	}
	if in.AmountFCFA <= 0 || strings.TrimSpace(in.Description) == "" {
		fail(w, 400, errors.New("Description et montant positif requis"))
		return
	}
	idemKey := r.Header.Get("Idempotency-Key")
	if idemKey == "" {
		fail(w, 400, errors.New("Clé d'idempotence requise"))
		return
	}
	if cached, err := h.getCachedIdempotency(r.Context(), tenant, idemKey, "/api/v1/app/cash/expenses"); err == nil {
		reply(w, 200, cached)
		return
	} else if !errors.Is(err, sql.ErrNoRows) {
		fail(w, 500, err)
		return
	}
	tx, err := h.beginTxWithScope(r.Context(), id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()
	var sessionID string
	var openingFloat, totalIn, totalOut int
	err = tx.QueryRowContext(r.Context(), `SELECT id::text,opening_float_fcfa,total_cash_in_fcfa,total_cash_out_fcfa FROM cash_sessions WHERE status='OUVERTE' AND tenant_id=$1 AND station_id=$2 ORDER BY opened_at DESC LIMIT 1 FOR UPDATE`, tenant, station).Scan(&sessionID, &openingFloat, &totalIn, &totalOut)
	if err != nil {
		fail(w, 409, errors.New("Aucune caisse ouverte pour cette station"))
		return
	}
	lid := uuid.NewString()
	_, err = tx.ExecContext(r.Context(), `INSERT INTO cash_ledger_entries(id,tenant_id,station_id,session_id,entry_type,direction,amount_fcfa,cash_received_fcfa,change_returned_fcfa,reason,idempotency_key,operator_name) VALUES($1,$2,$3,$4,'EXPENSE_OUT','OUT',$5,0,0,$6,$7,$8)`, lid, tenant, station, sessionID, in.AmountFCFA, in.Description, idemKey, id.Email)
	if err != nil {
		fail(w, 500, err)
		return
	}
	newTotalOut := totalOut + in.AmountFCFA
	newExpected := openingFloat + totalIn - newTotalOut
	_, err = tx.ExecContext(r.Context(), `UPDATE cash_sessions SET total_cash_out_fcfa=$2,expected_cash_fcfa=$3 WHERE id=$4 AND tenant_id=$5 AND station_id=$6`, sessionID, newTotalOut, newExpected, sessionID, tenant, station)
	if err != nil {
		fail(w, 500, err)
		return
	}
	resp := map[string]any{"ok": true, "expenseId": lid, "amountFCFA": in.AmountFCFA, "sessionId": sessionID}
	if err := h.recordIdempotency(r.Context(), tx, tenant, idemKey, "/api/v1/app/cash/expenses", resp); err != nil {
		failIdempotency(w, err)
		return
	}
	if err = tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	reply(w, 201, resp)
}

type CashWasherPayoutInput struct {
	WasherID              string `json:"washerId"`
	CommissionSettledFCFA int    `json:"commissionSettledFCFA"`
	TipFromDrawerFCFA     int    `json:"tipFromDrawerFCFA"`
	Label                 string `json:"label,omitempty"`
}

type CashWasherPayoutsInput struct {
	Payouts []CashWasherPayoutInput `json:"payouts"`
	Note    string                  `json:"note,omitempty"`
}

func (h *FeatureHandler) CashWasherPayouts(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	var in CashWasherPayoutsInput
	if !decodeBody(w, r, &in) {
		return
	}
	if len(in.Payouts) == 0 {
		fail(w, 400, errors.New("Au moins un paiement de laveur est requis"))
		return
	}
	idemKey := r.Header.Get("Idempotency-Key")
	if idemKey == "" {
		fail(w, 400, errors.New("Clé d'idempotence requise"))
		return
	}
	if cached, err := h.getCachedIdempotency(r.Context(), tenant, idemKey, "/api/v1/app/cash/washer-payouts"); err == nil {
		reply(w, 200, cached)
		return
	} else if !errors.Is(err, sql.ErrNoRows) {
		fail(w, 500, err)
		return
	}
	tx, err := h.beginTxWithScope(r.Context(), id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()
	var sessionID string
	var openingFloat, totalIn, totalOut int
	err = tx.QueryRowContext(r.Context(), `SELECT id::text,opening_float_fcfa,total_cash_in_fcfa,total_cash_out_fcfa FROM cash_sessions WHERE status='OUVERTE' AND tenant_id=$1 AND station_id=$2 ORDER BY opened_at DESC LIMIT 1 FOR UPDATE`, tenant, station).Scan(&sessionID, &openingFloat, &totalIn, &totalOut)
	if err != nil {
		fail(w, 409, errors.New("Aucune caisse ouverte pour cette station"))
		return
	}
	totalPayouts := 0
	for payoutIndex, p := range in.Payouts {
		p.WasherID = strings.TrimSpace(p.WasherID)
		if p.CommissionSettledFCFA < 0 || p.TipFromDrawerFCFA < 0 || p.CommissionSettledFCFA+p.TipFromDrawerFCFA <= 0 || p.WasherID == "" {
			fail(w, 400, errors.New("Laveur et montant positif requis pour chaque paiement"))
			return
		}
		if _, err := uuid.Parse(p.WasherID); err != nil {
			fail(w, 400, errors.New("Identifiant de laveur invalide"))
			return
		}
		var washerExists bool
		if err := tx.QueryRowContext(r.Context(), `SELECT EXISTS(SELECT 1 FROM washers WHERE id=$1 AND tenant_id=$2 AND station_id=$3)`, p.WasherID, tenant, station).Scan(&washerExists); err != nil {
			fail(w, 500, err)
			return
		}
		if !washerExists {
			fail(w, 404, errors.New("Laveur introuvable pour cette station"))
			return
		}
		totalPayouts += p.CommissionSettledFCFA + p.TipFromDrawerFCFA
		lid := uuid.NewString()
		label := p.Label
		if label == "" {
			label = fmt.Sprintf("Paiement commission %s", p.WasherID)
		}
		entryKey := fmt.Sprintf("%s:%d", idemKey, payoutIndex)
		_, err = tx.ExecContext(r.Context(), `INSERT INTO cash_ledger_entries(id,tenant_id,station_id,session_id,entry_type,direction,amount_fcfa,cash_received_fcfa,change_returned_fcfa,reason,idempotency_key,operator_name) VALUES($1,$2,$3,$4,'EXPENSE_OUT','OUT',$5,0,0,$6,$7,$8)`, lid, tenant, station, sessionID, p.CommissionSettledFCFA+p.TipFromDrawerFCFA, label, entryKey, id.Email)
		if err != nil {
			fail(w, 500, err)
			return
		}
	}
	newTotalOut := totalOut + totalPayouts
	newExpected := openingFloat + totalIn - newTotalOut
	_, err = tx.ExecContext(r.Context(), `UPDATE cash_sessions SET total_cash_out_fcfa=$2,expected_cash_fcfa=$3 WHERE id=$4 AND tenant_id=$5 AND station_id=$6`, sessionID, newTotalOut, newExpected, sessionID, tenant, station)
	if err != nil {
		fail(w, 500, err)
		return
	}
	resp := map[string]any{"ok": true, "totalPayoutsFCFA": totalPayouts, "sessionId": sessionID}
	if err := h.recordIdempotency(r.Context(), tx, tenant, idemKey, "/api/v1/app/cash/washer-payouts", resp); err != nil {
		failIdempotency(w, err)
		return
	}
	if err = tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	reply(w, 201, resp)
}

type CashCloseInput struct {
	CountedCashFCFA *int `json:"countedCashFCFA"`
}

func (h *FeatureHandler) CashClose(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	var in CashCloseInput
	if !decodeBody(w, r, &in) {
		return
	}
	if in.CountedCashFCFA != nil && *in.CountedCashFCFA < 0 {
		fail(w, 400, errors.New("Le montant compté ne peut pas être négatif"))
		return
	}
	idemKey := r.Header.Get("Idempotency-Key")
	if idemKey == "" {
		fail(w, 400, errors.New("Clé d'idempotence requise"))
		return
	}
	if cached, err := h.getCachedIdempotency(r.Context(), tenant, idemKey, "/api/v1/app/cash/close"); err == nil {
		reply(w, 200, cached)
		return
	} else if !errors.Is(err, sql.ErrNoRows) {
		fail(w, 500, err)
		return
	}
	tx, err := h.beginTxWithScope(r.Context(), id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()
	var sessionID string
	var openingFloat, totalIn, totalOut, expectedCash int
	err = tx.QueryRowContext(r.Context(), `SELECT id::text,opening_float_fcfa,total_cash_in_fcfa,total_cash_out_fcfa,expected_cash_fcfa FROM cash_sessions WHERE status='OUVERTE' AND tenant_id=$1 AND station_id=$2 ORDER BY opened_at DESC LIMIT 1 FOR UPDATE`, tenant, station).Scan(&sessionID, &openingFloat, &totalIn, &totalOut, &expectedCash)
	if err != nil {
		fail(w, 409, errors.New("Aucune caisse ouverte pour cette station"))
		return
	}
	now := time.Now().UTC()
	var counted *int
	var variance *int
	if in.CountedCashFCFA != nil {
		counted = in.CountedCashFCFA
		v := *in.CountedCashFCFA - expectedCash
		variance = &v
	}
	_, err = tx.ExecContext(r.Context(), `UPDATE cash_sessions SET closed_at=$2,counted_cash_fcfa=$3,variance_fcfa=$4,status='CLOTUREE' WHERE id=$5 AND tenant_id=$6 AND station_id=$7`, sessionID, now.Format(time.RFC3339), counted, variance, sessionID, tenant, station)
	if err != nil {
		fail(w, 500, err)
		return
	}
	resp := map[string]any{"ok": true, "sessionId": sessionID, "expectedCashFCFA": expectedCash, "countedCashFCFA": counted, "varianceFCFA": variance, "status": "CLOTUREE", "closedAt": now.Format(time.RFC3339)}
	if err := h.recordIdempotency(r.Context(), tx, tenant, idemKey, "/api/v1/app/cash/close", resp); err != nil {
		failIdempotency(w, err)
		return
	}
	if err = tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	reply(w, 200, resp)
}

type CashClosureItem struct {
	SessionID    string `json:"sessionId"`
	StationID    string `json:"stationId"`
	StationName  string `json:"stationName"`
	StationCode  string `json:"stationCode"`
	OpenedAt     string `json:"openedAt"`
	ClosedAt     string `json:"closedAt,omitempty"`
	OpeningFloat int    `json:"openingFloatFCFA"`
	TotalCashIn  int    `json:"totalCashInFCFA"`
	TotalCashOut int    `json:"totalCashOutFCFA"`
	ExpectedCash int    `json:"expectedCashFCFA"`
	CountedCash  *int   `json:"countedCashFCFA,omitempty"`
	Variance     *int   `json:"varianceFCFA,omitempty"`
	Status       string `json:"status"`
	PaidTickets  int    `json:"paidTicketsCount"`
}

func (h *FeatureHandler) CashClosuresHistory(w http.ResponseWriter, r *http.Request) {
	id, tenant, stationScope, ok := h.scope(w, r)
	if !ok {
		return
	}
	stationId := r.URL.Query().Get("stationId")
	if stationId == "" {
		stationId = stationScope
	}
	if stationId == "ALL" {
		if id.Role != "TENANT_ADMIN" && id.Role != "OWNER" {
			fail(w, 403, errors.New("Accès inter-stations réservé au propriétaire de l'entreprise"))
			return
		}
	} else if _, _, scopeErr := id.Scope(tenant, stationId); scopeErr != nil {
		fail(w, 403, scopeErr)
		return
	}
	dateFrom := r.URL.Query().Get("dateFrom")
	dateTo := r.URL.Query().Get("dateTo")
	statusFilter := r.URL.Query().Get("status")
	query := `SELECT s.id::text,s.station_id::text,COALESCE(st.name,'Station'),COALESCE(st.code,'ST'),to_char(s.opened_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),CASE WHEN s.closed_at IS NULL THEN NULL ELSE to_char(s.closed_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') END,s.opening_float_fcfa,s.total_cash_in_fcfa,s.total_cash_out_fcfa,s.expected_cash_fcfa,s.counted_cash_fcfa,s.variance_fcfa,s.status FROM cash_sessions s LEFT JOIN stations st ON st.id=s.station_id WHERE s.tenant_id=$1`
	args := []any{tenant}
	argIdx := 2
	if stationId != "" && stationId != "ALL" {
		query += fmt.Sprintf(` AND s.station_id=$%d`, argIdx)
		args = append(args, stationId)
		argIdx++
	}
	if statusFilter != "" && statusFilter != "ALL" {
		query += fmt.Sprintf(` AND s.status=$%d`, argIdx)
		args = append(args, statusFilter)
		argIdx++
	}
	if dateFrom != "" {
		query += fmt.Sprintf(` AND (COALESCE(s.closed_at,s.opened_at)) >= $%d::timestamptz`, argIdx)
		args = append(args, dateFrom+"T00:00:00Z")
		argIdx++
	}
	if dateTo != "" {
		query += fmt.Sprintf(` AND (COALESCE(s.closed_at,s.opened_at)) <= $%d::timestamptz`, argIdx)
		args = append(args, dateTo+"T23:59:59Z")
		argIdx++
	}
	query += ` ORDER BY s.opened_at DESC`
	rows, err := h.db.QueryContext(r.Context(), query, args...)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	items := make([]CashClosureItem, 0)
	for rows.Next() {
		var item CashClosureItem
		var closedAt *string
		var counted, variance *int
		if err := rows.Scan(&item.SessionID, &item.StationID, &item.StationName, &item.StationCode, &item.OpenedAt, &closedAt, &item.OpeningFloat, &item.TotalCashIn, &item.TotalCashOut, &item.ExpectedCash, &counted, &variance, &item.Status); err != nil {
			fail(w, 500, err)
			return
		}
		if closedAt != nil {
			item.ClosedAt = *closedAt
		}
		item.CountedCash = counted
		item.Variance = variance
		items = append(items, item)
	}
	reply(w, 200, items)
}

// mirrorOrderSQL crée dans wash_orders l'enregistrement canonique du ticket
// (client/véhicule/prestation reliés si déjà connus du CRM).
const mirrorOrderSQL = `INSERT INTO wash_orders(
		id,tenant_id,station_id,order_number,customer_id,vehicle_id,
		license_plate,vehicle_model,category,service_id,service_name,
		base_price_fcfa,options_price_fcfa,discount_fcfa,total_fcfa,status,bay_id,washer_id,created_at,started_at)
	SELECT $1,$2,$3,$4,
		(SELECT id FROM customers WHERE tenant_id=$2 AND UPPER(vehicle_plate)=UPPER($5) LIMIT 1),
		(SELECT id FROM vehicles WHERE tenant_id=$2 AND UPPER(license_plate)=UPPER($5) LIMIT 1),
		$5,$6,$7,
		(SELECT id FROM services WHERE tenant_id=$2 AND name=$8 LIMIT 1),
		$8,$9,0,$10,$10,$15,NULLIF($11,''),NULLIF($12,'')::uuid,$13,$14`

type CreateOrderInput struct {
	LicensePlate   string   `json:"licensePlate"`
	VehicleModel   string   `json:"vehicleModel"`
	Category       string   `json:"category"`
	ClientName     string   `json:"clientName"`
	ClientPhone    string   `json:"clientPhone"`
	PackageID      string   `json:"packageId"`
	ExtraOptionIDs []string `json:"extraOptionIds"`
	BayID          string   `json:"bayId,omitempty"`
	WasherID       string   `json:"washerId,omitempty"`
}

func (h *FeatureHandler) CreateOrder(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	var in CreateOrderInput
	if !decodeBody(w, r, &in) {
		return
	}
	in.LicensePlate = strings.ToUpper(strings.TrimSpace(in.LicensePlate))
	in.VehicleModel = strings.TrimSpace(in.VehicleModel)
	in.ClientName = strings.TrimSpace(in.ClientName)
	in.ClientPhone = strings.TrimSpace(in.ClientPhone)
	in.PackageID = strings.TrimSpace(in.PackageID)
	in.Category = strings.ToUpper(strings.TrimSpace(in.Category))
	in.BayID = strings.TrimSpace(in.BayID)
	in.WasherID = strings.TrimSpace(in.WasherID)
	if in.LicensePlate == "" || in.VehicleModel == "" || in.ClientName == "" || in.PackageID == "" {
		fail(w, 400, errors.New("Plaque, modèle, client et formule sont requis"))
		return
	}
	if len(in.ExtraOptionIDs) > 0 {
		fail(w, 422, errors.New("Le catalogue des options n'est pas configuré côté serveur"))
		return
	}
	cat := domain.VehicleCategory(in.Category)
	switch cat {
	case domain.CategoryBerline, domain.CategorySUV, domain.CategoryPickUp, domain.CategoryMoto, domain.CategoryMinicar:
	default:
		fail(w, 400, errors.New("Catégorie de véhicule invalide"))
		return
	}
	if in.WasherID != "" {
		if _, err := uuid.Parse(in.WasherID); err != nil {
			fail(w, 400, errors.New("Identifiant de laveur invalide"))
			return
		}
	}
	idemKey := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	if idemKey == "" || len(idemKey) > 200 {
		fail(w, 400, errors.New("Clé d'idempotence requise et limitée à 200 caractères"))
		return
	}
	const endpoint = "/api/v1/app/orders"
	if cached, err := h.getCachedIdempotency(ctx, tenant, idemKey, endpoint); err == nil {
		reply(w, 200, cached)
		return
	} else if !errors.Is(err, sql.ErrNoRows) {
		fail(w, 500, err)
		return
	}

	tx, err := h.beginTxWithScope(ctx, id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()

	var pkgID, pkgName string
	var pricesJSON []byte
	var commissionRate float64
	err = tx.QueryRowContext(ctx, `
		SELECT p.id,p.name,
		       COALESCE(tps.prices_fcfa,p.prices_fcfa),
		       COALESCE(tps.commission_rate,p.commission_rate)
		FROM service_packages p
		LEFT JOIN tenant_service_package_settings tps
		  ON tps.package_id=p.id AND tps.tenant_id=$2
		WHERE p.id=$1`, in.PackageID, tenant).Scan(&pkgID, &pkgName, &pricesJSON, &commissionRate)
	if errors.Is(err, sql.ErrNoRows) {
		fail(w, 404, errors.New("Formule introuvable"))
		return
	}
	if err != nil {
		fail(w, 500, err)
		return
	}
	var priceMap map[string]int
	if err := json.Unmarshal(pricesJSON, &priceMap); err != nil {
		fail(w, 500, errors.New("Tarifs enregistrés invalides"))
		return
	}
	basePrice, hasPrice := priceMap[string(cat)]
	if !hasPrice || basePrice < 0 || basePrice > int(^uint32(0)>>1) {
		fail(w, 409, errors.New("Aucun tarif valide n'est configuré pour cette catégorie"))
		return
	}

	var planEntitlementsJSON []byte
	err = tx.QueryRowContext(ctx, `SELECT p.entitlements FROM tenants t JOIN subscription_plans p ON p.code=t.plan_code WHERE t.id=$1`, tenant).Scan(&planEntitlementsJSON)
	if err != nil {
		fail(w, 500, err)
		return
	}
	loyaltyEnabled := decodePlanEntitlements(planEntitlementsJSON).AllowLoyaltyCRM
	var washCount int
	if loyaltyEnabled {
		err = tx.QueryRowContext(ctx, `SELECT wash_count FROM customers_loyalty WHERE tenant_id=$1 AND license_plate=$2`, tenant, in.LicensePlate).Scan(&washCount)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			fail(w, 500, err)
			return
		}
	}
	isFree := loyaltyEnabled && err == nil && washCount > 0 && washCount%10 == 9
	discount := 0
	if isFree {
		discount = basePrice
	}
	total := basePrice - discount
	washerCommission, commissionErr := domain.CommissionForAmount(total, commissionRate)
	if commissionErr != nil {
		fail(w, 500, commissionErr)
		return
	}

	status := domain.StatusWaiting
	var startedAt any
	if in.BayID != "" {
		var bayStatus string
		err = tx.QueryRowContext(ctx, `SELECT status FROM wash_bays WHERE id=$1 AND tenant_id=$2 AND station_id=$3 FOR UPDATE`, in.BayID, tenant, station).Scan(&bayStatus)
		if errors.Is(err, sql.ErrNoRows) {
			fail(w, 404, errors.New("Baie introuvable pour cette station"))
			return
		}
		if err != nil {
			fail(w, 500, err)
			return
		}
		if bayStatus != "LIBRE" {
			fail(w, 409, domain.ErrBayOccupied)
			return
		}
		status = domain.StatusWashing
		startedAt = time.Now().UTC()
	}
	if in.WasherID != "" {
		var washerExists bool
		err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM washers WHERE id=$1 AND tenant_id=$2 AND station_id=$3)`, in.WasherID, tenant, station).Scan(&washerExists)
		if err != nil {
			fail(w, 500, err)
			return
		}
		if !washerExists {
			fail(w, 404, errors.New("Laveur introuvable pour cette station"))
			return
		}
	}

	ticketID := uuid.NewString()
	ticketNumber := fmt.Sprintf("IW-%s", strings.ToUpper(ticketID[:6]))
	now := time.Now().UTC()
	optionIDs := in.ExtraOptionIDs
	if optionIDs == nil {
		optionIDs = []string{}
	}
	optionsJSON, err := json.Marshal(optionIDs)
	if err != nil {
		fail(w, 400, err)
		return
	}
	_, err = tx.ExecContext(ctx, `
		INSERT INTO wash_tickets(
			id,tenant_id,station_id,ticket_number,license_plate,vehicle_model,
			category,client_name,client_phone,package_id,package_name,extra_options,
			bay_id,washer_id,status,base_price_fcfa,options_price_fcfa,discount_fcfa,
			total_fcfa,is_loyalty_free,washer_commission_fcfa,created_at,started_at
		) VALUES(
			$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,
			NULLIF($13,''),NULLIF($14,'')::uuid,$15,$16,0,$17,$18,$19,$20,$21,$22
		)`, ticketID, tenant, station, ticketNumber, in.LicensePlate, in.VehicleModel,
		cat, in.ClientName, in.ClientPhone, pkgID, pkgName, optionsJSON,
		in.BayID, in.WasherID, status, basePrice, discount, total, isFree,
		washerCommission, now, startedAt)
	if err != nil {
		fail(w, 500, err)
		return
	}
	if in.BayID != "" {
		result, err := tx.ExecContext(ctx, `UPDATE wash_bays SET status='OCCUPEE',current_ticket_id=$1,updated_at=NOW() WHERE id=$2 AND tenant_id=$3 AND station_id=$4 AND status='LIBRE'`, ticketID, in.BayID, tenant, station)
		if err != nil {
			fail(w, 500, err)
			return
		}
		if affected, err := result.RowsAffected(); err != nil {
			fail(w, 500, err)
			return
		} else if affected != 1 {
			fail(w, 409, domain.ErrBayOccupied)
			return
		}
	}

	// Modèle métier unifié : chaque ticket opérationnel possède son enregistrement
	// wash_orders (clients/véhicules/services). wash_tickets reste la table de
	// pilotage temps réel de la station, wash_orders la vue canonique du backend.
	orderNumber := "WO-" + strings.ToUpper(ticketID[:6])
	_, err = tx.ExecContext(ctx, mirrorOrderSQL,
		ticketID, tenant, station, orderNumber, in.LicensePlate, in.VehicleModel, string(cat), pkgName, basePrice, total, in.BayID, in.WasherID, now, startedAt, status)
	if err != nil {
		fail(w, 500, err)
		return
	}

	responseMap := map[string]any{"workspace": h.buildWorkspaceOn(ctx, tx, tenant, station)}
	if err := h.recordIdempotency(ctx, tx, tenant, idemKey, endpoint, responseMap); err != nil {
		failIdempotency(w, err)
		return
	}
	if err = tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	broker.Publish(tenant, AnalyticsEvent{Type: "order_created", TenantID: tenant, StationID: station})
	reply(w, 201, responseMap)
}

func (h *FeatureHandler) buildWorkspace(ctx context.Context, tenant, station string) WSWorkspace {
	return h.buildWorkspaceOn(ctx, h.db, tenant, station)
}

func (h *FeatureHandler) buildWorkspaceOn(ctx context.Context, exec sqlQueryExecutor, tenant, station string) WSWorkspace {
	var tenantRow WSTenant
	_ = exec.QueryRowContext(ctx, `SELECT t.id::text,t.name,t.slug,t.plan_code,t.status,t.owner_email,COALESCE((SELECT to_char(s.ends_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM subscriptions s WHERE s.tenant_id=t.id ORDER BY s.ends_at DESC LIMIT 1),''),to_char(t.created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM tenants t WHERE t.id=$1`, tenant).Scan(&tenantRow.ID, &tenantRow.Name, &tenantRow.Slug, &tenantRow.PlanCode, &tenantRow.Status, &tenantRow.OwnerEmail, &tenantRow.SubscriptionEndsAt, &tenantRow.CreatedAt)
	var planRow WSPlan
	var planEntitlements []byte
	_ = exec.QueryRowContext(ctx, `SELECT code,name,COALESCE(description,''),COALESCE(monthly_price_fcfa,0),entitlements,to_char(updated_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM subscription_plans WHERE code=$1`, tenantRow.PlanCode).Scan(&planRow.Code, &planRow.Name, &planRow.Description, &planRow.MonthlyPriceFCFA, &planEntitlements, &planRow.UpdatedAt)
	planRow.Entitlements = decodePlanEntitlements(planEntitlements)
	rows, _ := exec.QueryContext(ctx, `SELECT st.id::text,st.tenant_id::text,st.code,st.name,st.commune,COALESCE(st.address,''),COALESCE(ss.phone,''),COALESCE(ss.receipt_footer,''),COALESCE(ss.default_opening_float_fcfa,0),st.is_active,to_char(st.created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM stations st LEFT JOIN station_settings ss ON ss.station_id=st.id WHERE st.tenant_id=$1 ORDER BY st.name`, tenant)
	stations := make([]WSStation, 0)
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var s WSStation
			if err := rows.Scan(&s.ID, &s.TenantID, &s.Code, &s.Name, &s.Commune, &s.Address, &s.Phone, &s.ReceiptFooter, &s.DefaultOpeningFloatFCFA, &s.IsActive, &s.CreatedAt); err == nil {
				stations = append(stations, s)
			}
		}
	}
	activeStationID := station
	if activeStationID == "" && len(stations) > 0 {
		activeStationID = stations[0].ID
	}
	rows, _ = exec.QueryContext(ctx, `SELECT id,name,bay_type,status,COALESCE(current_ticket_id::text,''),to_char(updated_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM wash_bays WHERE station_id=$1 ORDER BY name`, activeStationID)
	bays := make([]WSBay, 0)
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var b WSBay
			if err := rows.Scan(&b.ID, &b.Name, &b.BayType, &b.Status, &b.CurrentTicketID, &b.UpdatedAt); err == nil {
				bays = append(bays, b)
			}
		}
	}
	rows, _ = exec.QueryContext(ctx, `SELECT p.id,p.name,p.description,COALESCE(tps.duration_minutes,p.duration_minutes),COALESCE(tps.commission_rate,p.commission_rate),COALESCE(tps.prices_fcfa,p.prices_fcfa),p.shampoo_ml,p.wax_ml,p.rim_cleaner_ml FROM service_packages p LEFT JOIN tenant_service_package_settings tps ON tps.package_id=p.id AND tps.tenant_id=$1 ORDER BY p.name`, tenant)
	packages := make([]WSPackage, 0)
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var p WSPackage
			var storedRate float64
			var prices []byte
			if err := rows.Scan(&p.ID, &p.Name, &p.Description, &p.DurationMinutes, &storedRate, &prices, &p.ShampooML, &p.WaxML, &p.RimCleanerML); err == nil {
				p.CommissionRatePercent = domain.CommissionRatePercent(storedRate)
				_ = json.Unmarshal(prices, &p.PricesFCFA)
				if p.PricesFCFA == nil {
					p.PricesFCFA = map[string]int{}
				}
				packages = append(packages, p)
			}
		}
	}
	rows, _ = exec.QueryContext(ctx, `SELECT id,name,quantity,min_threshold,unit_cost_fcfa,to_char(updated_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM inventory_items WHERE station_id=$1 ORDER BY name`, activeStationID)
	inventory := make([]WSInventory, 0)
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var inv WSInventory
			if err := rows.Scan(&inv.ID, &inv.Name, &inv.Quantity, &inv.MinThreshold, &inv.UnitCostFCFA, &inv.UpdatedAt); err == nil {
				inventory = append(inventory, inv)
			}
		}
	}
	rows, _ = exec.QueryContext(ctx, `SELECT id,full_name,phone,specialty,status,team_role,rotation_group FROM washers WHERE station_id=$1 ORDER BY full_name`, activeStationID)
	washers := make([]WSWasher, 0)
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var w WSWasher
			if err := rows.Scan(&w.ID, &w.FullName, &w.Phone, &w.Specialty, &w.Status, &w.TeamRole, &w.RotationGroup); err == nil {
				washers = append(washers, w)
			}
		}
	}
	rows, _ = exec.QueryContext(ctx, `SELECT id::text,ticket_number,license_plate,vehicle_model,category,client_name,client_phone,package_id,package_name,COALESCE(extra_options,'[]'::jsonb),COALESCE(bay_id::text,''),COALESCE(washer_id::text,''),status,base_price_fcfa,options_price_fcfa,discount_fcfa,total_fcfa,is_loyalty_free,cash_received_fcfa,change_returned_fcfa,washer_commission_fcfa,to_char(created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),CASE WHEN started_at IS NULL THEN NULL ELSE to_char(started_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') END,CASE WHEN paid_at IS NULL THEN NULL ELSE to_char(paid_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') END FROM wash_tickets WHERE station_id=$1 ORDER BY created_at DESC`, activeStationID)
	tickets := make([]WSTicket, 0)
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var t WSTicket
			var opts []byte
			if err := rows.Scan(&t.ID, &t.TicketNumber, &t.LicensePlate, &t.VehicleModel, &t.Category, &t.ClientName, &t.ClientPhone, &t.PackageID, &t.PackageName, &opts, &t.BayID, &t.WasherID, &t.Status, &t.BasePriceFCFA, &t.OptionsPriceFCFA, &t.DiscountFCFA, &t.TotalFCFA, &t.IsLoyaltyFree, &t.CashReceivedFCFA, &t.ChangeReturnedFCFA, &t.WasherCommission, &t.CreatedAt, &t.StartedAt, &t.PaidAt); err == nil {
				_ = json.Unmarshal(opts, &t.ExtraOptions)
				tickets = append(tickets, t)
			}
		}
	}
	rows, _ = exec.QueryContext(ctx, `SELECT id::text,session_id,COALESCE(ticket_id::text,''),entry_type,direction,amount_fcfa,cash_received_fcfa,change_returned_fcfa,reason,idempotency_key,operator_name,to_char(created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM cash_ledger_entries WHERE station_id=$1 ORDER BY created_at DESC`, activeStationID)
	ledger := make([]WSCashLedger, 0)
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var l WSCashLedger
			if err := rows.Scan(&l.ID, &l.SessionID, &l.TicketID, &l.EntryType, &l.Direction, &l.AmountFCFA, &l.CashReceivedFCFA, &l.ChangeReturnedFCFA, &l.Reason, &l.IdempotencyKey, &l.OperatorName, &l.CreatedAt); err == nil {
				ledger = append(ledger, l)
			}
		}
	}
	rows, _ = exec.QueryContext(ctx, `SELECT id::text,opened_at,CASE WHEN closed_at IS NULL THEN NULL ELSE to_char(closed_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') END,opening_float_fcfa,total_cash_in_fcfa,total_cash_out_fcfa,expected_cash_fcfa,counted_cash_fcfa,variance_fcfa,status FROM cash_sessions WHERE station_id=$1 ORDER BY opened_at DESC`, activeStationID)
	sessions := make([]WSCashSession, 0)
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var s WSCashSession
			if err := rows.Scan(&s.ID, &s.OpenedAt, &s.ClosedAt, &s.OpeningFloatFCFA, &s.TotalCashInFCFA, &s.TotalCashOutFCFA, &s.ExpectedCashFCFA, &s.CountedCashFCFA, &s.VarianceFCFA, &s.Status); err == nil {
				sessions = append(sessions, s)
			}
		}
	}
	rows, _ = exec.QueryContext(ctx, `SELECT license_plate,client_name,client_phone,vehicle_model,category,wash_count,total_spent_fcfa,to_char(last_visit_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM customers_loyalty WHERE tenant_id=$1 ORDER BY client_name`, tenant)
	customers := make([]WSCustomer, 0)
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var c WSCustomer
			if err := rows.Scan(&c.LicensePlate, &c.ClientName, &c.ClientPhone, &c.VehicleModel, &c.Category, &c.WashCount, &c.TotalSpentFCFA, &c.LastVisitAt); err == nil {
				customers = append(customers, c)
			}
		}
	}
	smsCfg, _ := h.configOn(ctx, exec, tenant)
	rows, _ = exec.QueryContext(ctx, logSelect+` WHERE tenant_id=$1 AND station_id=$2 ORDER BY created_at DESC LIMIT 60`, tenant, activeStationID)
	smsLogs := make([]WSSMSLog, 0)
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var id_, tid, tn, plate, client, phone, carrier, prov, sender, body, trig, status, gw, rcpt, errReason, actor, created string
			var latency, cost int
			if err := rows.Scan(&id_, &tid, &tn, &plate, &client, &phone, &carrier, &prov, &sender, &body, &trig, &status, &gw, &rcpt, &latency, &cost, &errReason, &actor, &created); err == nil {
				smsLogs = append(smsLogs, WSSMSLog{ID: id_, TicketID: &tid, TicketNumber: tn, Plate: plate, Client: client, Phone: phone, Carrier: carrier, Provider: prov, Sender: sender, Body: body, Trigger: trig, Status: status, Gateway: gw, Receipt: rcpt, Latency: latency, Cost: cost, Error: errReason, Actor: actor, Created: created})
			}
		}
	}
	rows, _ = exec.QueryContext(ctx, shiftSelect+` WHERE tenant_id=$1 AND station_id=$2 ORDER BY date_iso,washer_id LIMIT 1000`, tenant, activeStationID)
	shifts := make([]WSWeeklyShift, 0)
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var s WSWeeklyShift
			var updated time.Time
			if err := rows.Scan(&s.ID, &s.Washer, &s.Week, &s.Day, &s.Date, &s.Type, &s.Attendance, &s.Start, &s.End, &s.Check, &s.Note, &s.Actor, &updated); err == nil {
				s.Updated = updated.UTC().Format(time.RFC3339)
				shifts = append(shifts, s)
			}
		}
	}
	rows, _ = exec.QueryContext(ctx, leaveSelect+` WHERE tenant_id=$1 AND station_id=$2 ORDER BY created_at DESC`, tenant, activeStationID)
	leaves := make([]WSLeaveRequest, 0)
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var l WSLeaveRequest
			var created time.Time
			if err := rows.Scan(&l.ID, &l.Washer, &l.Type, &l.Start, &l.End, &l.Reason, &l.Status, &l.Reviewer, &created); err == nil {
				l.Created = created.UTC().Format(time.RFC3339)
				leaves = append(leaves, l)
			}
		}
	}
	return WSWorkspace{
		Tenant:        tenantRow,
		Plan:          planRow,
		Stations:      stations,
		ActiveStation: activeStationID,
		Bays:          bays,
		Packages:      packages,
		Options:       []WSOption{},
		Washers:       washers,
		Tickets:       tickets,
		CashSessions:  sessions,
		CashLedger:    ledger,
		Inventory:     inventory,
		Customers:     customers,
		SMSConfig:     smsCfg,
		SMSLogs:       smsLogs,
		WeeklyShifts:  shifts,
		LeaveRequests: leaves,
	}
}

func stationCodeFromName(name string) string {
	var code strings.Builder
	for _, r := range strings.ToUpper(strings.TrimSpace(name)) {
		if (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') {
			code.WriteRune(r)
			if code.Len() >= 8 {
				break
			}
		}
	}
	if code.Len() == 0 {
		return "STATION"
	}
	return code.String()
}

type CreateStationInput struct {
	Name    string `json:"name"`
	Commune string `json:"commune"`
	Code    string `json:"code,omitempty"`
}

func (h *FeatureHandler) CreateStation(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	if !h.requirePermission(w, id, PermSettingsManage) {
		return
	}
	if !canManageTenantMembers(id.Role) {
		fail(w, 403, errors.New("La création d'une station est réservée au propriétaire"))
		return
	}
	var in CreateStationInput
	if !decodeBody(w, r, &in) {
		return
	}
	in.Name = strings.TrimSpace(in.Name)
	in.Commune = strings.TrimSpace(in.Commune)
	in.Code = strings.ToUpper(strings.TrimSpace(in.Code))
	if len(in.Name) < 2 || len(in.Name) > 120 || len(in.Commune) < 2 || len(in.Commune) > 100 || len(in.Code) > 16 {
		fail(w, 400, errors.New("Nom, commune ou code de station invalide"))
		return
	}
	if in.Code == "" {
		in.Code = stationCodeFromName(in.Name)
	}

	ctx := r.Context()
	tx, err := h.beginTxWithScope(ctx, id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()
	var entitlementsJSON []byte
	if err := tx.QueryRowContext(ctx, `SELECT p.entitlements FROM tenants t JOIN subscription_plans p ON p.code=t.plan_code WHERE t.id=$1 FOR UPDATE OF t`, tenant).Scan(&entitlementsJSON); err != nil {
		fail(w, 500, err)
		return
	}
	var stationCount int
	if err := tx.QueryRowContext(ctx, `SELECT count(*) FROM stations WHERE tenant_id=$1`, tenant).Scan(&stationCount); err != nil {
		fail(w, 500, err)
		return
	}
	maxStations := decodePlanEntitlements(entitlementsJSON).MaxStations
	if maxStations > 0 && stationCount >= maxStations {
		fail(w, 403, errors.New("La limite de stations de votre forfait est atteinte"))
		return
	}

	stationID := uuid.NewString()
	if _, err := tx.ExecContext(ctx, `INSERT INTO stations(id,tenant_id,code,name,commune,is_active) VALUES($1,$2,$3,$4,$5,true)`, stationID, tenant, in.Code, in.Name, in.Commune); err != nil {
		fail(w, 500, err)
		return
	}
	var hasSettings bool
	if err := tx.QueryRowContext(ctx, `SELECT to_regclass('public.station_settings') IS NOT NULL`).Scan(&hasSettings); err != nil {
		fail(w, 500, err)
		return
	}
	if hasSettings {
		if _, err := tx.ExecContext(ctx, `INSERT INTO station_settings(station_id) VALUES($1) ON CONFLICT(station_id) DO NOTHING`, stationID); err != nil {
			fail(w, 500, err)
			return
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO station_memberships(user_id,station_id,role,is_primary) SELECT user_id,$2,'OWNER',false FROM erp_memberships WHERE tenant_id=$1 AND role='TENANT_ADMIN' ON CONFLICT(user_id,station_id) DO NOTHING`, tenant, stationID); err != nil {
			fail(w, 500, err)
			return
		}
	}
	// Re-fire the claims trigger so tenant administrators with an all-stations
	// membership receive the new station in station_ids.
	if _, err := tx.ExecContext(ctx, `UPDATE erp_memberships SET station_ids='{}'::uuid[] WHERE tenant_id=$1 AND role='TENANT_ADMIN' AND station_id IS NULL`, tenant); err != nil {
		fail(w, 500, err)
		return
	}
	if err := tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 201, map[string]any{"workspace": h.buildWorkspace(ctx, tenant, station)})
}

func (h *FeatureHandler) UpdateBayStatus(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	bayID := chi.URLParam(r, "id")
	if bayID == "" {
		fail(w, 400, errors.New("ID de baie requis"))
		return
	}
	var in struct {
		Status string `json:"status"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	if in.Status != "LIBRE" && in.Status != "OCCUPEE" && in.Status != "MAINTENANCE" {
		fail(w, 400, errors.New("Statut de baie invalide"))
		return
	}
	_, err := h.db.ExecContext(ctx, `UPDATE wash_bays SET status=$1,updated_at=NOW() WHERE id=$2 AND station_id=$3`, in.Status, bayID, station)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 200, map[string]any{"workspace": h.buildWorkspace(ctx, tenant, station)})
}

type CreateWasherInput struct {
	FullName     string `json:"fullName"`
	Phone        string `json:"phone"`
	Specialty    string `json:"specialty"`
	TeamRole     string `json:"teamRole,omitempty"`
	RotationGroup string `json:"rotationGroup,omitempty"`
}

func (h *FeatureHandler) CreateWasher(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	if !h.requirePermission(w, id, PermWasherManage) {
		return
	}
	ctx := r.Context()
	var in CreateWasherInput
	if !decodeBody(w, r, &in) {
		return
	}
	if in.FullName == "" || in.Phone == "" {
		fail(w, 400, errors.New("Nom et téléphone requis"))
		return
	}
	wid := uuid.NewString()
	_, err := h.db.ExecContext(ctx, `INSERT INTO washers(id,station_id,full_name,phone,specialty,status,team_role,rotation_group) VALUES($1,$2,$3,$4,$5,'DISPONIBLE',$6,$7)`, wid, station, in.FullName, in.Phone, in.Specialty, in.TeamRole, in.RotationGroup)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 201, map[string]any{"workspace": h.buildWorkspace(ctx, tenant, station)})
}

func (h *FeatureHandler) UpdateWasherStatus(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	washerID := chi.URLParam(r, "id")
	if washerID == "" {
		fail(w, 400, errors.New("ID de laveur requis"))
		return
	}
	var in struct {
		Status string `json:"status"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	if in.Status != "DISPONIBLE" && in.Status != "EN_POSTE" && in.Status != "REPOS" {
		fail(w, 400, errors.New("Statut de laveur invalide"))
		return
	}
	_, err := h.db.ExecContext(ctx, `UPDATE washers SET status=$1 WHERE id=$2 AND station_id=$3`, in.Status, washerID, station)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 200, map[string]any{"workspace": h.buildWorkspace(ctx, tenant, station)})
}

func (h *FeatureHandler) InventoryRestock(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	if !h.requirePermission(w, id, PermInventoryManage) {
		return
	}
	ctx := r.Context()
	itemID := chi.URLParam(r, "id")
	if itemID == "" {
		fail(w, 400, errors.New("ID d'article requis"))
		return
	}
	var in struct {
		QuantityAdded     float64 `json:"quantityAdded"`
		RecordCashExpense bool    `json:"recordCashExpense"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	tx, err := h.beginTxWithScope(ctx, id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()
	var unitCost int
	err = tx.QueryRowContext(ctx, `SELECT unit_cost_fcfa FROM inventory_items WHERE id=$1 AND station_id=$2`, itemID, station).Scan(&unitCost)
	if err != nil {
		fail(w, 404, errors.New("Article introuvable"))
		return
	}
	_, err = tx.ExecContext(ctx, `UPDATE inventory_items SET quantity = quantity + $1 WHERE id=$2`, in.QuantityAdded, itemID)
	if err != nil {
		fail(w, 500, err)
		return
	}
	if in.RecordCashExpense {
		cost := int(in.QuantityAdded) * unitCost
		if cost > 0 {
			lid := uuid.NewString()
			_, _ = tx.ExecContext(ctx, `INSERT INTO cash_ledger_entries(id,tenant_id,station_id,session_id,entry_type,direction,amount_fcfa,cash_received_fcfa,change_returned_fcfa,reason,idempotency_key,operator_name) SELECT $1,$2,$3,id,'EXPENSE_OUT','OUT',$4,0,0,'Restock inventaire',$5,$6 FROM cash_sessions WHERE tenant_id=$2 AND station_id=$3 AND status='OUVERTE' ORDER BY opened_at DESC LIMIT 1`, lid, tenant, station, cost, r.Header.Get("Idempotency-Key"), id.Email)
		}
	}
	if err = tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 200, map[string]any{"workspace": h.buildWorkspace(ctx, tenant, station)})
}

func (h *FeatureHandler) InventoryConsume(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	if !h.requirePermission(w, id, PermInventoryManage) {
		return
	}
	ctx := r.Context()
	itemID := chi.URLParam(r, "id")
	if itemID == "" {
		fail(w, 400, errors.New("ID d'article requis"))
		return
	}
	var in struct {
		QuantityUsed float64 `json:"quantityUsed"`
		Reason       string  `json:"reason,omitempty"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	_, err := h.db.ExecContext(ctx, `UPDATE inventory_items SET quantity = GREATEST(0, quantity - $1) WHERE id=$2 AND station_id=$3`, in.QuantityUsed, itemID, station)
	if err != nil {
		fail(w, 500, err)
		return
	}
	reply(w, 200, map[string]any{"workspace": h.buildWorkspace(ctx, tenant, station)})
}

func (h *FeatureHandler) InventoryThreshold(w http.ResponseWriter, r *http.Request) {
	_, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	itemID := chi.URLParam(r, "id")
	if itemID == "" {
		fail(w, 400, errors.New("ID d'article requis"))
		return
	}
	var in struct {
		MinThreshold float64 `json:"minThreshold"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	_, err := h.db.ExecContext(ctx, `UPDATE inventory_items SET min_threshold=$1 WHERE id=$2 AND station_id=$3`, in.MinThreshold, itemID, station)
	if err != nil {
		fail(w, 500, err)
		return
	}
	reply(w, 200, map[string]any{"workspace": h.buildWorkspace(ctx, tenant, station)})
}

type SettingsCompanyInput struct {
	TenantName         string `json:"tenantName,omitempty"`
	OwnerEmail         string `json:"ownerEmail,omitempty"`
	StationName        string `json:"stationName,omitempty"`
	StationCode        string `json:"stationCode,omitempty"`
	Commune            string `json:"commune,omitempty"`
	Phone              string `json:"phone,omitempty"`
	ReceiptFooter      string `json:"receiptFooter,omitempty"`
	DefaultOpeningFloat int   `json:"defaultOpeningFloatFCFA,omitempty"`
}

func (h *FeatureHandler) SettingsCompany(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	if !h.requirePermission(w, id, PermSettingsManage) {
		return
	}
	ctx := r.Context()
	var in SettingsCompanyInput
	if !decodeBody(w, r, &in) {
		return
	}
	if in.DefaultOpeningFloat < 0 {
		fail(w, 400, errors.New("Fond de caisse par défaut invalide"))
		return
	}
	if (in.TenantName != "" || in.OwnerEmail != "") && id.Role != "TENANT_ADMIN" && id.Role != "OWNER" {
		fail(w, 403, errors.New("Seul l'administrateur de l'entreprise peut modifier ses informations"))
		return
	}
	tx, err := h.beginTxWithScope(ctx, id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()
	if in.TenantName != "" || in.OwnerEmail != "" {
		_, err = tx.ExecContext(ctx, `UPDATE tenants SET name=COALESCE(NULLIF($1,''),name),owner_email=COALESCE(NULLIF($2,''),owner_email) WHERE id=$3`, in.TenantName, in.OwnerEmail, tenant)
		if err != nil {
			fail(w, 500, err)
			return
		}
	}
	if in.StationName != "" || in.StationCode != "" || in.Commune != "" {
		_, err = tx.ExecContext(ctx, `UPDATE stations SET name=COALESCE(NULLIF($1,''),name),code=COALESCE(NULLIF($2,''),code),commune=COALESCE(NULLIF($3,''),commune) WHERE id=$4 AND tenant_id=$5`, in.StationName, in.StationCode, in.Commune, station, tenant)
		if err != nil {
			fail(w, 500, err)
			return
		}
	}
	if in.Phone != "" || in.ReceiptFooter != "" || in.DefaultOpeningFloat > 0 {
		_, err = tx.ExecContext(ctx, `INSERT INTO station_settings(station_id,phone,receipt_footer,default_opening_float_fcfa) VALUES($1,NULLIF($2,''),NULLIF($3,''),$4) ON CONFLICT (station_id) DO UPDATE SET phone=COALESCE(EXCLUDED.phone,station_settings.phone),receipt_footer=COALESCE(EXCLUDED.receipt_footer,station_settings.receipt_footer),default_opening_float_fcfa=EXCLUDED.default_opening_float_fcfa,updated_at=NOW()`, station, in.Phone, in.ReceiptFooter, in.DefaultOpeningFloat)
		if err != nil {
			fail(w, 500, err)
			return
		}
	}
	if err = tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 200, map[string]any{"workspace": h.buildWorkspace(ctx, tenant, station)})
}

func (h *FeatureHandler) SettingsCreateBay(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	if !h.requirePermission(w, id, PermSettingsManage) {
		return
	}
	ctx := r.Context()
	var in struct {
		Name   string `json:"name"`
		BayType string `json:"bayType"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	if in.Name == "" || in.BayType == "" {
		fail(w, 400, errors.New("Nom et type de baie requis"))
		return
	}
	bid := uuid.NewString()
	_, err := h.db.ExecContext(ctx, `INSERT INTO wash_bays(id,station_id,name,bay_type,status) VALUES($1,$2,$3,$4,'LIBRE')`, bid, station, in.Name, in.BayType)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 201, map[string]any{"workspace": h.buildWorkspace(ctx, tenant, station)})
}

func (h *FeatureHandler) SettingsUpdateBay(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	bayID := chi.URLParam(r, "id")
	if bayID == "" {
		fail(w, 400, errors.New("ID de baie requis"))
		return
	}
	var in struct {
		Name   string `json:"name"`
		BayType string `json:"bayType"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	_, err := h.db.ExecContext(ctx, `UPDATE wash_bays SET name=COALESCE($1,name),bay_type=COALESCE($2,bay_type),updated_at=NOW() WHERE id=$3 AND station_id=$4`, in.Name, in.BayType, bayID, station)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 200, map[string]any{"workspace": h.buildWorkspace(ctx, tenant, station)})
}

type SettingsTariffsInput struct {
	Packages []struct {
		ID                string                     `json:"id"`
		DurationMinutes   int                        `json:"durationMinutes"`
		CommissionRatePercent float64                `json:"commissionRatePercent"`
		PricesFCFA        map[string]int             `json:"pricesFCFA"`
	} `json:"packages"`
	Options []struct {
		ID         string `json:"id"`
		PriceFCFA  int    `json:"priceFCFA"`
	} `json:"options"`
}

func (h *FeatureHandler) SettingsTariffs(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	if !h.requirePermission(w, id, PermCatalogManage) {
		return
	}
	if id.Role != "TENANT_ADMIN" && id.Role != "OWNER" {
		fail(w, 403, errors.New("La publication des tarifs est réservée à l'administrateur de l'entreprise"))
		return
	}
	var in SettingsTariffsInput
	if !decodeBody(w, r, &in) {
		return
	}
	if len(in.Options) > 0 {
		fail(w, 422, errors.New("Le catalogue des options n'est pas configuré côté serveur"))
		return
	}
	if len(in.Packages) == 0 {
		fail(w, 400, errors.New("Aucune formule tarifaire fournie"))
		return
	}
	tx, err := h.beginTxWithScope(r.Context(), id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()
	seen := make(map[string]struct{}, len(in.Packages))
	for _, p := range in.Packages {
		p.ID = strings.TrimSpace(p.ID)
		if p.ID == "" || p.DurationMinutes < 5 || p.DurationMinutes > 240 {
			fail(w, 400, errors.New("Formule ou durée invalide"))
			return
		}
		if _, duplicate := seen[p.ID]; duplicate {
			fail(w, 400, errors.New("Une formule est présente plusieurs fois"))
			return
		}
		seen[p.ID] = struct{}{}
		commissionRate, rateErr := domain.CommissionRateFromPercent(p.CommissionRatePercent)
		if rateErr != nil {
			fail(w, 400, rateErr)
			return
		}
		if len(p.PricesFCFA) != 5 {
			fail(w, 400, errors.New("La grille doit contenir un tarif pour chaque catégorie de véhicule"))
			return
		}
		for _, category := range []string{string(domain.CategoryBerline), string(domain.CategorySUV), string(domain.CategoryPickUp), string(domain.CategoryMoto), string(domain.CategoryMinicar)} {
			price, exists := p.PricesFCFA[category]
			if !exists || price < 0 || price > int(^uint32(0)>>1) {
				fail(w, 400, errors.New("Un tarif est manquant ou hors limites"))
				return
			}
		}
		pricesJSON, marshalErr := json.Marshal(p.PricesFCFA)
		if marshalErr != nil {
			fail(w, 400, errors.New("Grille tarifaire invalide"))
			return
		}
		result, execErr := tx.ExecContext(r.Context(), `INSERT INTO tenant_service_package_settings(tenant_id,package_id,duration_minutes,commission_rate,prices_fcfa) SELECT $1,id,$3,$4,$5::jsonb FROM service_packages WHERE id=$2 ON CONFLICT (tenant_id,package_id) DO UPDATE SET duration_minutes=EXCLUDED.duration_minutes,commission_rate=EXCLUDED.commission_rate,prices_fcfa=EXCLUDED.prices_fcfa,updated_at=NOW()`, tenant, p.ID, p.DurationMinutes, commissionRate, string(pricesJSON))
		if execErr != nil {
			fail(w, 500, execErr)
			return
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			fail(w, 404, errors.New("Formule introuvable"))
			return
		}
	}
	if err = tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	reply(w, 200, map[string]any{"workspace": h.buildWorkspace(r.Context(), tenant, station)})
}

func (h *FeatureHandler) ResetDemo(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	tx, err := h.beginTxWithScope(ctx, id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()
	_, _ = tx.ExecContext(ctx, `DELETE FROM cash_ledger_entries WHERE tenant_id=$1`, tenant)
	_, _ = tx.ExecContext(ctx, `DELETE FROM cash_sessions WHERE tenant_id=$1`, tenant)
	_, _ = tx.ExecContext(ctx, `DELETE FROM wash_tickets WHERE tenant_id=$1`, tenant)
	_, _ = tx.ExecContext(ctx, `UPDATE wash_bays SET status='LIBRE',current_ticket_id=NULL WHERE station_id IN (SELECT id FROM stations WHERE tenant_id=$1)`, tenant)
	if err = tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 200, map[string]any{"workspace": h.buildWorkspace(ctx, tenant, station)})
}

type UpdatePlanConfigInput struct {
	MonthlyPriceFCFA int                    `json:"monthlyPriceFCFA"`
	Entitlements     map[string]any         `json:"entitlements"`
}

func (h *FeatureHandler) UpdatePlanConfig(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if id.Role != "SUPERADMIN" {
		fail(w, 403, errors.New("Accès réservé au SuperAdmin"))
		return
	}
	planCode := chi.URLParam(r, "code")
	if planCode == "" {
		fail(w, 400, errors.New("Code de plan requis"))
		return
	}
	var in UpdatePlanConfigInput
	if !decodeBody(w, r, &in) {
		return
	}
	entJSON, _ := json.Marshal(in.Entitlements)
	_, err := h.db.ExecContext(ctx, `UPDATE subscription_plans SET monthly_price_fcfa=$1,entitlements=$2,updated_at=NOW() WHERE code=$3`, in.MonthlyPriceFCFA, string(entJSON), planCode)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = tenant
	_ = station
	reply(w, 200, map[string]any{"ok": true})
}

type WSOverviewPlan struct {
	Code             string             `json:"code"`
	Name             string             `json:"name"`
	Description      string             `json:"description"`
	MonthlyPriceFCFA int                `json:"monthlyPriceFCFA"`
	Entitlements     WSPlanEntitlements `json:"entitlements"`
	UpdatedAt        string             `json:"updatedAt"`
}

type WSOverviewTenant struct {
	ID                   string `json:"id"`
	Name                 string `json:"name"`
	Slug                 string `json:"slug"`
	PlanCode             string `json:"planCode"`
	Status               string `json:"status"`
	OwnerEmail           string `json:"ownerEmail"`
	SubscriptionEndsAt   string `json:"subscriptionEndsAt"`
	CreatedAt            string `json:"createdAt"`
	StationCount         int    `json:"stationCount"`
	MonthlyCashCollected int    `json:"monthlyCashCollectedFCFA"`
	TotalTicketsCount    int    `json:"totalTicketsCount"`
}

type WSOverviewStation struct {
	ID        string `json:"id"`
	TenantID  string `json:"tenantId"`
	Code      string `json:"code"`
	Name      string `json:"name"`
	Commune   string `json:"commune"`
	Address   string `json:"address"`
	IsActive  bool   `json:"isActive"`
	CreatedAt string `json:"createdAt"`
}

type WSOverviewSubscriptionPayment struct {
	ID          string `json:"id"`
	TenantID    string `json:"tenantId"`
	PlanCode    string `json:"planCode"`
	AmountFCFA  int    `json:"amountFCFA"`
	PeriodLabel string `json:"periodLabel"`
	Reference   string `json:"reference"`
	RecordedBy  string `json:"recordedBy"`
	PaidAt      string `json:"paidAt"`
}

type WSOverviewAuditLog struct {
	ID         string `json:"id"`
	TenantID   string `json:"tenantId,omitempty"`
	StationID  string `json:"stationId,omitempty"`
	ActorEmail string `json:"actorEmail"`
	ActorRole  string `json:"actorRole"`
	Action     string `json:"action"`
	Details    string `json:"details"`
	CreatedAt  string `json:"createdAt"`
}

type WSOverview struct {
	Plans               []WSOverviewPlan               `json:"plans"`
	Tenants             []WSOverviewTenant             `json:"tenants"`
	Stations            []WSOverviewStation            `json:"stations"`
	SubscriptionPayments []WSOverviewSubscriptionPayment `json:"subscriptionPayments"`
	AuditLogs            []WSOverviewAuditLog            `json:"auditLogs"`
}

func (h *FeatureHandler) AdminOverview(w http.ResponseWriter, r *http.Request) {
	id, _, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if id.Role != "SUPERADMIN" {
		fail(w, 403, errors.New("Accès réservé au SuperAdmin"))
		return
	}
	overview := WSOverview{
		Plans:                make([]WSOverviewPlan, 0),
		Tenants:              make([]WSOverviewTenant, 0),
		Stations:             make([]WSOverviewStation, 0),
		SubscriptionPayments: make([]WSOverviewSubscriptionPayment, 0),
		AuditLogs:            make([]WSOverviewAuditLog, 0),
	}
	rows, err := h.db.QueryContext(ctx, `SELECT code,name,COALESCE(description,''),COALESCE(monthly_price_fcfa,0),entitlements,to_char(updated_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM subscription_plans ORDER BY name`)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	for rows.Next() {
		var p WSOverviewPlan
		var entitlements []byte
		if err := rows.Scan(&p.Code, &p.Name, &p.Description, &p.MonthlyPriceFCFA, &entitlements, &p.UpdatedAt); err == nil {
			p.Entitlements = decodePlanEntitlements(entitlements)
			overview.Plans = append(overview.Plans, p)
		}
	}
	rows, _ = h.db.QueryContext(ctx, `SELECT t.id::text,t.name,t.slug,t.plan_code,t.status,t.owner_email,COALESCE((SELECT to_char(sub.ends_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM subscriptions sub WHERE sub.tenant_id=t.id ORDER BY sub.ends_at DESC LIMIT 1),''),to_char(t.created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),COALESCE(s.cnt,0),COALESCE(c.cash,0),COALESCE(tk.cnt,0) FROM tenants t LEFT JOIN (SELECT tenant_id,count(*) as cnt FROM stations GROUP BY tenant_id) s ON s.tenant_id=t.id LEFT JOIN (SELECT tenant_id,COALESCE(SUM(total_cash_in_fcfa),0) as cash FROM cash_sessions GROUP BY tenant_id) c ON c.tenant_id=t.id LEFT JOIN (SELECT tenant_id,count(*) as cnt FROM wash_tickets GROUP BY tenant_id) tk ON tk.tenant_id=t.id ORDER BY t.name`)
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var t WSOverviewTenant
			if err := rows.Scan(&t.ID, &t.Name, &t.Slug, &t.PlanCode, &t.Status, &t.OwnerEmail, &t.SubscriptionEndsAt, &t.CreatedAt, &t.StationCount, &t.MonthlyCashCollected, &t.TotalTicketsCount); err == nil {
				overview.Tenants = append(overview.Tenants, t)
			}
		}
	}
	rows, _ = h.db.QueryContext(ctx, `SELECT id::text,tenant_id::text,code,name,commune,COALESCE(address,''),is_active,to_char(created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM stations ORDER BY name`)
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var s WSOverviewStation
			if err := rows.Scan(&s.ID, &s.TenantID, &s.Code, &s.Name, &s.Commune, &s.Address, &s.IsActive, &s.CreatedAt); err == nil {
				overview.Stations = append(overview.Stations, s)
			}
		}
	}
	rows, _ = h.db.QueryContext(ctx, `SELECT id::text,tenant_id::text,plan_code,amount_fcfa,period_label,reference,recorded_by,to_char(paid_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM subscription_payments ORDER BY paid_at DESC LIMIT 200`)
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var p WSOverviewSubscriptionPayment
			if err := rows.Scan(&p.ID, &p.TenantID, &p.PlanCode, &p.AmountFCFA, &p.PeriodLabel, &p.Reference, &p.RecordedBy, &p.PaidAt); err == nil {
				overview.SubscriptionPayments = append(overview.SubscriptionPayments, p)
			}
		}
	}
	rows, _ = h.db.QueryContext(ctx, `SELECT id::text,COALESCE(tenant_id::text,''),COALESCE(station_id::text,''),COALESCE(actor_email,''),COALESCE(actor_role,''),action,COALESCE(details::text,'{}'),to_char(created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM audit_logs ORDER BY created_at DESC LIMIT 200`)
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var a WSOverviewAuditLog
			if err := rows.Scan(&a.ID, &a.TenantID, &a.StationID, &a.ActorEmail, &a.ActorRole, &a.Action, &a.Details, &a.CreatedAt); err == nil {
				overview.AuditLogs = append(overview.AuditLogs, a)
			}
		}
	}
	reply(w, 200, overview)
}

type CreateTenantAdminInput struct {
	Name              string `json:"name"`
	OwnerEmail        string `json:"ownerEmail"`
	PlanCode          string `json:"planCode"`
	InitialStationName string `json:"initialStationName"`
	InitialCommune    string `json:"initialCommune"`
}

func (h *FeatureHandler) CreateTenantAdmin(w http.ResponseWriter, r *http.Request) {
	id, _, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if id.Role != "SUPERADMIN" {
		fail(w, 403, errors.New("Accès réservé au SuperAdmin"))
		return
	}
	var in CreateTenantAdminInput
	if !decodeBody(w, r, &in) {
		return
	}
	if in.Name == "" || in.OwnerEmail == "" || in.PlanCode == "" || in.InitialStationName == "" || in.InitialCommune == "" {
		fail(w, 400, errors.New("Tous les champs requis"))
		return
	}
	tx, err := h.beginTxWithScope(ctx, id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()
	tid := uuid.NewString()
	_, err = tx.ExecContext(ctx, `INSERT INTO tenants(id,name,slug,plan_code,status,owner_email) VALUES($1,$2,$3,$4,'ACTIVE',$5)`, tid, in.Name, strings.ToLower(strings.ReplaceAll(in.Name, " ", "-")), in.PlanCode, in.OwnerEmail)
	if err != nil {
		fail(w, 500, err)
		return
	}
	sid := uuid.NewString()
	code := stationCodeFromName(in.InitialStationName)
	_, err = tx.ExecContext(ctx, `INSERT INTO stations(id,tenant_id,code,name,commune,is_active) VALUES($1,$2,$3,$4,$5,true)`, sid, tid, code, in.InitialStationName, in.InitialCommune)
	if err != nil {
		fail(w, 500, err)
		return
	}
	if err = tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 201, map[string]any{"ok": true, "tenantId": tid})
}

func (h *FeatureHandler) SetTenantStatus(w http.ResponseWriter, r *http.Request) {
	id, _, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if id.Role != "SUPERADMIN" {
		fail(w, 403, errors.New("Accès réservé au SuperAdmin"))
		return
	}
	tenantID := chi.URLParam(r, "id")
	if tenantID == "" {
		fail(w, 400, errors.New("ID tenant requis"))
		return
	}
	var in struct {
		Status string `json:"status"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	if in.Status != "ACTIVE" && in.Status != "SUSPENDED" {
		fail(w, 400, errors.New("Statut invalide"))
		return
	}
	_, err := h.db.ExecContext(ctx, `UPDATE tenants SET status=$1 WHERE id=$2`, in.Status, tenantID)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 200, map[string]any{"ok": true})
}

func (h *FeatureHandler) SetTenantPlan(w http.ResponseWriter, r *http.Request) {
	id, _, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if id.Role != "SUPERADMIN" {
		fail(w, 403, errors.New("Accès réservé au SuperAdmin"))
		return
	}
	tenantID := chi.URLParam(r, "id")
	if tenantID == "" {
		fail(w, 400, errors.New("ID tenant requis"))
		return
	}
	var in struct {
		PlanCode string `json:"planCode"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	if in.PlanCode == "" {
		fail(w, 400, errors.New("Code de plan requis"))
		return
	}
	_, err := h.db.ExecContext(ctx, `UPDATE tenants SET plan_code=$1 WHERE id=$2`, in.PlanCode, tenantID)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 200, map[string]any{"ok": true})
}

type RecordSubscriptionPaymentInput struct {
	TenantID    string `json:"tenantId"`
	PlanCode    string `json:"planCode"`
	AmountFCFA  int    `json:"amountFCFA"`
	PeriodLabel string `json:"periodLabel"`
	Reference   string `json:"reference"`
}

func (h *FeatureHandler) RecordSubscriptionPayment(w http.ResponseWriter, r *http.Request) {
	id, _, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if id.Role != "SUPERADMIN" {
		fail(w, 403, errors.New("Accès réservé au SuperAdmin"))
		return
	}
	var in RecordSubscriptionPaymentInput
	if !decodeBody(w, r, &in) {
		return
	}
	idemKey := r.Header.Get("Idempotency-Key")
	if idemKey == "" {
		fail(w, 400, errors.New("Clé d'idempotence requise"))
		return
	}
	if cached, err := h.getCachedIdempotency(ctx, in.TenantID, idemKey, "/api/v1/admin/subscription-payments"); err == nil {
		reply(w, 200, cached)
		return
	} else if !errors.Is(err, sql.ErrNoRows) {
		fail(w, 500, err)
		return
	}
	tx, err := h.beginTxWithScope(ctx, id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()
	pid := uuid.NewString()
	_, err = tx.ExecContext(ctx, `INSERT INTO subscription_payments(id,tenant_id,plan_code,amount_fcfa,period_label,reference,recorded_by,paid_at) VALUES($1,$2,$3,$4,$5,$6,$7,NOW())`, pid, in.TenantID, in.PlanCode, in.AmountFCFA, in.PeriodLabel, in.Reference, id.Email)
	if err != nil {
		fail(w, 500, err)
		return
	}
	resp := map[string]any{"ok": true, "paymentId": pid}
	if err := h.recordIdempotency(ctx, tx, in.TenantID, idemKey, "/api/v1/admin/subscription-payments", resp); err != nil {
		failIdempotency(w, err)
		return
	}
	if err = tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 201, resp)
}

type MemberItem struct {
	ID        string `json:"id"`
	UserID    string `json:"userId"`
	Email     string `json:"email"`
	FullName  string `json:"fullName"`
	Role      string `json:"role"`
	Status    string `json:"status"`
	CreatedAt string `json:"createdAt"`
}

func (h *FeatureHandler) ListMembers(w http.ResponseWriter, r *http.Request) {
	id, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	if !canViewTenantMembers(id.Role) {
		fail(w, 403, errors.New("Accès réservé"))
		return
	}
	rows, err := h.db.QueryContext(r.Context(), `SELECT tm.id::text,tm.user_id::text,tm.role,tm.status,tm.created_at::text,COALESCE(up.full_name,''),COALESCE(up.email,'') FROM tenant_members tm LEFT JOIN user_profiles up ON up.auth_user_id=tm.user_id WHERE tm.tenant_id=$1 ORDER BY tm.created_at DESC`, tenant)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	members := make([]MemberItem, 0)
	for rows.Next() {
		var member MemberItem
		if err := rows.Scan(&member.ID, &member.UserID, &member.Role, &member.Status, &member.CreatedAt, &member.FullName, &member.Email); err != nil {
			fail(w, 500, err)
			return
		}
		members = append(members, member)
	}
	if err := rows.Err(); err != nil {
		fail(w, 500, err)
		return
	}
	reply(w, 200, members)
}

type CreateMemberInput struct {
	UserID string `json:"userId,omitempty"`
	Email  string `json:"email,omitempty"`
	Role   string `json:"role"`
	Status string `json:"status,omitempty"`
}

func (h *FeatureHandler) CreateMember(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	if !canManageTenantMembers(id.Role) {
		fail(w, 403, errors.New("Seul le propriétaire peut rattacher un membre"))
		return
	}
	var in CreateMemberInput
	if !decodeBody(w, r, &in) {
		return
	}
	in.UserID = strings.TrimSpace(in.UserID)
	in.Email = strings.TrimSpace(in.Email)
	in.Role = strings.ToUpper(strings.TrimSpace(in.Role))
	in.Status = strings.ToUpper(strings.TrimSpace(in.Status))
	if (in.UserID == "" && in.Email == "") || (in.Status != "" && in.Status != "ACTIVE") {
		fail(w, 400, errors.New("Un compte existant confirmé et le statut ACTIVE sont requis"))
		return
	}
	if in.Role != "OWNER" && in.Role != "MANAGER" {
		fail(w, 400, errors.New("Rôle invalide"))
		return
	}
	actorID, err := uuid.Parse(id.Subject)
	if err != nil {
		fail(w, 401, errors.New("Identité utilisateur invalide"))
		return
	}

	tx, err := h.beginTxWithScope(r.Context(), id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()

	var userID, email, fullName string
	var emailConfirmed bool
	if in.UserID != "" {
		parsedID, parseErr := uuid.Parse(in.UserID)
		if parseErr != nil {
			fail(w, 400, errors.New("Identifiant utilisateur invalide"))
			return
		}
		err = tx.QueryRowContext(r.Context(), `SELECT id::text,COALESCE(email,''),COALESCE(raw_user_meta_data->>'full_name',''),email_confirmed_at IS NOT NULL FROM auth.users WHERE id=$1 FOR UPDATE`, parsedID.String()).Scan(&userID, &email, &fullName, &emailConfirmed)
	} else {
		parsedEmail, parseErr := mail.ParseAddress(in.Email)
		if parseErr != nil || parsedEmail.Address != in.Email {
			fail(w, 400, errors.New("Adresse e-mail invalide"))
			return
		}
		err = tx.QueryRowContext(r.Context(), `SELECT id::text,COALESCE(email,''),COALESCE(raw_user_meta_data->>'full_name',''),email_confirmed_at IS NOT NULL FROM auth.users WHERE lower(email)=lower($1) LIMIT 1 FOR UPDATE`, in.Email).Scan(&userID, &email, &fullName, &emailConfirmed)
	}
	if errors.Is(err, sql.ErrNoRows) {
		fail(w, 404, errors.New("Aucun compte Supabase correspondant n'a été trouvé"))
		return
	}
	if err != nil {
		fail(w, 500, err)
		return
	}
	if !emailConfirmed {
		fail(w, 409, errors.New("Le compte doit confirmer son adresse e-mail avant son rattachement"))
		return
	}
	if in.Email != "" && !strings.EqualFold(in.Email, email) {
		fail(w, 400, errors.New("L'adresse fournie ne correspond pas à l'identifiant du compte"))
		return
	}
	if userID == actorID.String() {
		fail(w, 409, errors.New("Le compte propriétaire est déjà rattaché à cette entreprise"))
		return
	}
	var alreadyLinked bool
	if err := tx.QueryRowContext(r.Context(), `SELECT EXISTS(SELECT 1 FROM erp_memberships WHERE user_id=$1)`, userID).Scan(&alreadyLinked); err != nil {
		fail(w, 500, err)
		return
	}
	if alreadyLinked {
		fail(w, 409, errors.New("Ce compte est déjà rattaché à une entreprise"))
		return
	}
	var entitlementsJSON []byte
	if err := tx.QueryRowContext(r.Context(), `SELECT p.entitlements FROM tenants t JOIN subscription_plans p ON p.code=t.plan_code WHERE t.id=$1 FOR UPDATE OF t`, tenant).Scan(&entitlementsJSON); err != nil {
		fail(w, 500, err)
		return
	}
	var memberCount int
	if err := tx.QueryRowContext(r.Context(), `SELECT count(*) FROM erp_memberships WHERE tenant_id=$1`, tenant).Scan(&memberCount); err != nil {
		fail(w, 500, err)
		return
	}
	maxUsers := decodePlanEntitlements(entitlementsJSON).MaxUsers
	if maxUsers > 0 && memberCount >= maxUsers {
		fail(w, 403, errors.New("La limite d'utilisateurs de votre forfait est atteinte"))
		return
	}

	memberID := uuid.NewString()
	if err := tx.QueryRowContext(r.Context(), `INSERT INTO tenant_members(id,user_id,tenant_id,role,invited_by,status) VALUES($1,$2,$3,$4,$5,'ACTIVE') RETURNING id::text`, memberID, userID, tenant, in.Role, actorID.String()).Scan(&memberID); err != nil {
		fail(w, 500, err)
		return
	}
	if _, err := tx.ExecContext(r.Context(), `INSERT INTO station_memberships(user_id,station_id,role,is_primary) VALUES($1,$2,$3,true) ON CONFLICT(user_id,station_id) DO UPDATE SET role=EXCLUDED.role,is_primary=true`, userID, station, in.Role); err != nil {
		fail(w, 500, err)
		return
	}
	if in.Role == "OWNER" {
		if _, err := tx.ExecContext(r.Context(), `INSERT INTO erp_memberships(user_id,tenant_id,station_id,station_ids,role) VALUES($1,$2,NULL,'{}'::uuid[],'TENANT_ADMIN')`, userID, tenant); err != nil {
			fail(w, 500, err)
			return
		}
	} else if _, err := tx.ExecContext(r.Context(), `INSERT INTO erp_memberships(user_id,tenant_id,station_id,station_ids,role) VALUES($1,$2,$3,ARRAY[$3]::uuid[],'STATION_MANAGER')`, userID, tenant, station); err != nil {
		fail(w, 500, err)
		return
	}
	if _, err := tx.ExecContext(r.Context(), `INSERT INTO user_profiles(auth_user_id,email,full_name) VALUES($1,$2,NULLIF($3,'')) ON CONFLICT(auth_user_id) DO UPDATE SET email=EXCLUDED.email,full_name=COALESCE(NULLIF(EXCLUDED.full_name,''),user_profiles.full_name),updated_at=NOW()`, userID, email, fullName); err != nil {
		fail(w, 500, err)
		return
	}
	if err := tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	reply(w, 201, map[string]any{"ok": true, "memberId": memberID, "email": email, "message": "Membre rattaché. Il doit se reconnecter pour recevoir ses nouveaux droits."})
}

type UpdateMemberInput struct {
	Role   string `json:"role,omitempty"`
	Status string `json:"status,omitempty"`
}

func (h *FeatureHandler) UpdateMember(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	if !canManageTenantMembers(id.Role) {
		fail(w, 403, errors.New("Seul le propriétaire peut modifier un membre"))
		return
	}
	memberID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		fail(w, 400, errors.New("Identifiant membre invalide"))
		return
	}
	var in UpdateMemberInput
	if !decodeBody(w, r, &in) {
		return
	}
	in.Role = strings.ToUpper(strings.TrimSpace(in.Role))
	in.Status = strings.ToUpper(strings.TrimSpace(in.Status))
	if in.Role != "" && in.Role != "OWNER" && in.Role != "MANAGER" {
		fail(w, 400, errors.New("Rôle invalide"))
		return
	}
	if in.Status != "" && in.Status != "ACTIVE" && in.Status != "SUSPENDED" {
		fail(w, 400, errors.New("Statut invalide"))
		return
	}
	if in.Role == "" && in.Status == "" {
		fail(w, 400, errors.New("Aucun champ à modifier"))
		return
	}

	tx, err := h.beginTxWithScope(r.Context(), id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()
	var userID, currentRole, currentStatus string
	err = tx.QueryRowContext(r.Context(), `SELECT user_id::text,role,status FROM tenant_members WHERE id=$1 AND tenant_id=$2 FOR UPDATE`, memberID.String(), tenant).Scan(&userID, &currentRole, &currentStatus)
	if errors.Is(err, sql.ErrNoRows) {
		fail(w, 404, errors.New("Membre introuvable"))
		return
	}
	if err != nil {
		fail(w, 500, err)
		return
	}
	nextRole := currentRole
	if in.Role != "" {
		nextRole = in.Role
	}
	nextStatus := currentStatus
	if in.Status != "" {
		nextStatus = in.Status
	}
	if userID == id.Subject && (nextStatus == "SUSPENDED" || nextRole != currentRole) {
		fail(w, 409, errors.New("Vous ne pouvez pas suspendre ou rétrograder votre propre compte"))
		return
	}
	if _, err := tx.ExecContext(r.Context(), `UPDATE tenant_members SET role=$1,status=$2,updated_at=NOW() WHERE id=$3 AND tenant_id=$4`, nextRole, nextStatus, memberID.String(), tenant); err != nil {
		fail(w, 500, err)
		return
	}
	if nextStatus == "SUSPENDED" {
		if _, err := tx.ExecContext(r.Context(), `DELETE FROM erp_memberships WHERE user_id=$1 AND tenant_id=$2`, userID, tenant); err != nil {
			fail(w, 500, err)
			return
		}
	} else {
		var memberStation string
		err = tx.QueryRowContext(r.Context(), `SELECT sm.station_id::text FROM station_memberships sm JOIN stations s ON s.id=sm.station_id WHERE sm.user_id=$1 AND s.tenant_id=$2 AND s.is_active ORDER BY sm.is_primary DESC,sm.created_at LIMIT 1`, userID, tenant).Scan(&memberStation)
		if errors.Is(err, sql.ErrNoRows) {
			memberStation = station
		} else if err != nil {
			fail(w, 500, err)
			return
		}
		if nextRole == "OWNER" {
			if _, err := tx.ExecContext(r.Context(), `INSERT INTO erp_memberships(user_id,tenant_id,station_id,station_ids,role) VALUES($1,$2,NULL,'{}'::uuid[],'TENANT_ADMIN') ON CONFLICT(user_id,tenant_id) DO UPDATE SET station_id=NULL,station_ids='{}'::uuid[],role=EXCLUDED.role`, userID, tenant); err != nil {
				fail(w, 500, err)
				return
			}
		} else if _, err := tx.ExecContext(r.Context(), `INSERT INTO erp_memberships(user_id,tenant_id,station_id,station_ids,role) VALUES($1,$2,$3,ARRAY[$3]::uuid[],'STATION_MANAGER') ON CONFLICT(user_id,tenant_id) DO UPDATE SET station_id=EXCLUDED.station_id,station_ids=EXCLUDED.station_ids,role=EXCLUDED.role`, userID, tenant, memberStation); err != nil {
			fail(w, 500, err)
			return
		}
	}
	if err := tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	reply(w, 200, map[string]any{"ok": true})
}

func (h *FeatureHandler) MemberPermissions(w http.ResponseWriter, r *http.Request) {
	id, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if !canViewTenantMembers(id.Role) {
		fail(w, 403, errors.New("Accès réservé"))
		return
	}
	userID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		fail(w, 400, errors.New("Identifiant utilisateur invalide"))
		return
	}
	var memberExists bool
	if err := h.db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM erp_memberships WHERE user_id=$1 AND tenant_id=$2)`, userID.String(), tenant).Scan(&memberExists); err != nil {
		fail(w, 500, err)
		return
	}
	if !memberExists {
		fail(w, 404, errors.New("Membre introuvable dans cette entreprise"))
		return
	}
	rows, err := h.db.QueryContext(ctx, `SELECT p.slug,COALESCE(uo.allowed, TRUE) as allowed FROM permissions p LEFT JOIN user_permission_overrides uo ON uo.permission_id=p.id AND uo.user_id=$1 AND uo.tenant_id=$2 WHERE EXISTS (SELECT 1 FROM role_permissions rp JOIN roles r ON r.id=rp.role_id WHERE rp.permission_id=p.id AND r.tenant_id=$2) OR uo.user_id IS NOT NULL ORDER BY p.slug`, userID.String(), tenant)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	type perm struct {
		Slug   string `json:"slug"`
		Allowed bool  `json:"allowed"`
	}
	var perms []perm
	for rows.Next() {
		var p perm
		if err := rows.Scan(&p.Slug, &p.Allowed); err == nil {
			perms = append(perms, p)
		}
	}
	reply(w, 200, perms)
}

type UpdateMemberPermissionsInput struct {
	Permissions map[string]bool `json:"permissions"`
}

func (h *FeatureHandler) UpdateMemberPermissions(w http.ResponseWriter, r *http.Request) {
	id, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if !canManageTenantMembers(id.Role) {
		fail(w, 403, errors.New("Seul le propriétaire peut modifier les permissions"))
		return
	}
	userID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		fail(w, 400, errors.New("Identifiant utilisateur invalide"))
		return
	}
	var in UpdateMemberPermissionsInput
	if !decodeBody(w, r, &in) {
		return
	}
	tx, err := h.beginTxWithScope(ctx, id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()
	var memberExists bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM erp_memberships WHERE user_id=$1 AND tenant_id=$2)`, userID.String(), tenant).Scan(&memberExists); err != nil {
		fail(w, 500, err)
		return
	}
	if !memberExists {
		fail(w, 404, errors.New("Membre introuvable dans cette entreprise"))
		return
	}
	actorID, err := uuid.Parse(id.Subject)
	if err != nil {
		fail(w, 401, errors.New("Identité utilisateur invalide"))
		return
	}
	for slug, allowed := range in.Permissions {
		var permID string
		err = tx.QueryRowContext(ctx, `SELECT id::text FROM permissions WHERE slug=$1`, slug).Scan(&permID)
		if err != nil {
			continue
		}
		_, _ = tx.ExecContext(ctx, `INSERT INTO user_permission_overrides(id,user_id,tenant_id,permission_id,allowed,granted_by) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT (user_id,permission_id) DO UPDATE SET allowed=EXCLUDED.allowed,granted_by=EXCLUDED.granted_by,granted_at=NOW()`, uuid.NewString(), userID.String(), tenant, permID, allowed, actorID.String())
		_, _ = tx.ExecContext(ctx, `INSERT INTO permission_audit_logs(id,tenant_id,actor_user_id,target_user_id,permission_slug,previous_allowed,new_allowed,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, uuid.NewString(), tenant, actorID.String(), userID.String(), slug, nil, allowed, "MISE_A_JOUR_PERMISSIONS_OWNER")
	}
	if err = tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 200, map[string]any{"ok": true})
}

func (h *FeatureHandler) ListPermissions(w http.ResponseWriter, r *http.Request) {
	_, _, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	rows, err := h.db.QueryContext(ctx, `SELECT id::text,slug,name,description,category FROM permissions ORDER BY category,slug`)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	type perm struct {
		ID          string `json:"id"`
		Slug        string `json:"slug"`
		Name        string `json:"name"`
		Description string `json:"description"`
		Category    string `json:"category"`
	}
	var perms []perm
	for rows.Next() {
		var p perm
		if err := rows.Scan(&p.ID, &p.Slug, &p.Name, &p.Description, &p.Category); err == nil {
			perms = append(perms, p)
		}
	}
	reply(w, 200, perms)
}

type RoleItem struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Slug        string `json:"slug"`
	IsSystem    bool   `json:"isSystem"`
	Description string `json:"description"`
	CreatedAt   string `json:"createdAt"`
}

func (h *FeatureHandler) ListRoles(w http.ResponseWriter, r *http.Request) {
	_, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	rows, err := h.db.QueryContext(ctx, `SELECT id::text,name,slug,is_system,description,to_char(created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM roles WHERE tenant_id=$1 ORDER BY name`, tenant)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	var roles []RoleItem
	for rows.Next() {
		var r RoleItem
		if err := rows.Scan(&r.ID, &r.Name, &r.Slug, &r.IsSystem, &r.Description, &r.CreatedAt); err == nil {
			roles = append(roles, r)
		}
	}
	reply(w, 200, roles)
}

type CreateRoleInput struct {
	Name        string `json:"name"`
	Slug        string `json:"slug"`
	Description string `json:"description,omitempty"`
}

func (h *FeatureHandler) CreateRole(w http.ResponseWriter, r *http.Request) {
	id, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if !canManageTenantMembers(id.Role) {
		fail(w, 403, errors.New("Seul le propriétaire peut créer un rôle"))
		return
	}
	var in CreateRoleInput
	if !decodeBody(w, r, &in) {
		return
	}
	if in.Name == "" || in.Slug == "" {
		fail(w, 400, errors.New("Nom et slug requis"))
		return
	}
	rid := uuid.NewString()
	_, err := h.db.ExecContext(ctx, `INSERT INTO roles(id,tenant_id,name,slug,is_system,description) VALUES($1,$2,$3,$4,false,$5)`, rid, tenant, in.Name, in.Slug, in.Description)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 201, map[string]any{"ok": true, "roleId": rid})
}

type VCItem struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Slug        string `json:"slug"`
	Description string `json:"description"`
	DisplayOrder int   `json:"displayOrder"`
	IsActive    bool   `json:"isActive"`
	CreatedAt   string `json:"createdAt"`
}

func (h *FeatureHandler) ListVehicleCategories(w http.ResponseWriter, r *http.Request) {
	_, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	rows, err := h.db.QueryContext(ctx, `SELECT id::text,name,slug,COALESCE(description,''),display_order,is_active,to_char(created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM vehicle_categories WHERE tenant_id=$1 ORDER BY display_order,name`, tenant)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	var items []VCItem
	for rows.Next() {
		var v VCItem
		if err := rows.Scan(&v.ID, &v.Name, &v.Slug, &v.Description, &v.DisplayOrder, &v.IsActive, &v.CreatedAt); err == nil {
			items = append(items, v)
		}
	}
	reply(w, 200, items)
}

type CreateVehicleCategoryInput struct {
	Name        string `json:"name"`
	Slug        string `json:"slug"`
	Description string `json:"description,omitempty"`
	DisplayOrder int   `json:"displayOrder,omitempty"`
}

func (h *FeatureHandler) CreateVehicleCategory(w http.ResponseWriter, r *http.Request) {
	id, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	var in CreateVehicleCategoryInput
	if !decodeBody(w, r, &in) {
		return
	}
	if in.Name == "" || in.Slug == "" {
		fail(w, 400, errors.New("Nom et slug requis"))
		return
	}
	vid := uuid.NewString()
	_, err := h.db.ExecContext(ctx, `INSERT INTO vehicle_categories(id,tenant_id,name,slug,COALESCE(description,''),display_order,is_active) VALUES($1,$2,$3,$4,$5,$6,true)`, vid, tenant, in.Name, in.Slug, in.Description, in.DisplayOrder)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 201, map[string]any{"ok": true, "id": vid})
}

type UpdateVehicleCategoryInput struct {
	Name        string `json:"name,omitempty"`
	Description string `json:"description,omitempty"`
	DisplayOrder *int   `json:"displayOrder,omitempty"`
	IsActive    *bool  `json:"isActive,omitempty"`
}

func (h *FeatureHandler) UpdateVehicleCategory(w http.ResponseWriter, r *http.Request) {
	id, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	vid := chi.URLParam(r, "id")
	if vid == "" {
		fail(w, 400, errors.New("ID catégorie requis"))
		return
	}
	var in UpdateVehicleCategoryInput
	if !decodeBody(w, r, &in) {
		return
	}
	_, err := h.db.ExecContext(ctx, `UPDATE vehicle_categories SET name=COALESCE($1,name),description=COALESCE($2,description),display_order=COALESCE($3,display_order),is_active=COALESCE($4,is_active),updated_at=NOW() WHERE id=$5 AND tenant_id=$6`, in.Name, in.Description, in.DisplayOrder, in.IsActive, vid, tenant)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 200, map[string]any{"ok": true})
}

type ServiceItem struct {
	ID               string  `json:"id"`
	CategoryID       string  `json:"categoryId,omitempty"`
	CategoryName     string  `json:"categoryName,omitempty"`
	Name             string  `json:"name"`
	Description      string  `json:"description"`
	DurationMinutes  int     `json:"durationMinutes"`
	CommissionRate   float64 `json:"commissionRate"`
	ShampooML        int     `json:"shampooMl"`
	WaxML            int     `json:"waxMl"`
	RimCleanerML     int     `json:"rimCleanerMl"`
	IsActive         bool    `json:"isActive"`
	DisplayOrder     int     `json:"displayOrder"`
	CreatedAt        string  `json:"createdAt"`
}

func (h *FeatureHandler) ListServices(w http.ResponseWriter, r *http.Request) {
	_, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	rows, err := h.db.QueryContext(ctx, `SELECT s.id::text,s.category_id::text,COALESCE(sc.name,''),s.name,COALESCE(s.description,''),s.duration_minutes,s.commission_rate,s.shampoo_ml,s.wax_ml,s.rim_cleaner_ml,s.is_active,s.display_order,to_char(s.created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM services s LEFT JOIN service_categories sc ON sc.id=s.category_id WHERE s.tenant_id=$1 ORDER BY s.display_order,s.name`, tenant)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	var items []ServiceItem
	for rows.Next() {
		var s ServiceItem
		if err := rows.Scan(&s.ID, &s.CategoryID, &s.CategoryName, &s.Name, &s.Description, &s.DurationMinutes, &s.CommissionRate, &s.ShampooML, &s.WaxML, &s.RimCleanerML, &s.IsActive, &s.DisplayOrder, &s.CreatedAt); err == nil {
			items = append(items, s)
		}
	}
	reply(w, 200, items)
}

type CreateServiceInput struct {
	CategoryID     string  `json:"categoryId,omitempty"`
	Name           string  `json:"name"`
	Description    string  `json:"description,omitempty"`
	DurationMinutes int    `json:"durationMinutes,omitempty"`
	CommissionRate float64 `json:"commissionRate,omitempty"`
	ShampooML      int     `json:"shampooMl,omitempty"`
	WaxML          int     `json:"waxMl,omitempty"`
	RimCleanerML   int     `json:"rimCleanerMl,omitempty"`
	DisplayOrder   int     `json:"displayOrder,omitempty"`
}

func (h *FeatureHandler) CreateService(w http.ResponseWriter, r *http.Request) {
	id, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	var in CreateServiceInput
	if !decodeBody(w, r, &in) {
		return
	}
	if in.Name == "" {
		fail(w, 400, errors.New("Nom requis"))
		return
	}
	sid := uuid.NewString()
	_, err := h.db.ExecContext(ctx, `INSERT INTO services(id,tenant_id,category_id,name,COALESCE(description,''),duration_minutes,commission_rate,shampoo_ml,wax_ml,rim_cleaner_ml,is_active,display_order) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true,$11)`, sid, tenant, in.CategoryID, in.Name, in.Description, in.DurationMinutes, in.CommissionRate, in.ShampooML, in.WaxML, in.RimCleanerML, in.DisplayOrder)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 201, map[string]any{"ok": true, "id": sid})
}

type UpdateServiceInput struct {
	Name           string  `json:"name,omitempty"`
	Description    string  `json:"description,omitempty"`
	DurationMinutes *int    `json:"durationMinutes,omitempty"`
	CommissionRate *float64 `json:"commissionRate,omitempty"`
	ShampooML      *int    `json:"shampooMl,omitempty"`
	WaxML          *int    `json:"waxMl,omitempty"`
	RimCleanerML   *int    `json:"rimCleanerMl,omitempty"`
	DisplayOrder   *int    `json:"displayOrder,omitempty"`
	IsActive       *bool   `json:"isActive,omitempty"`
}

func (h *FeatureHandler) UpdateService(w http.ResponseWriter, r *http.Request) {
	id, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	sid := chi.URLParam(r, "id")
	if sid == "" {
		fail(w, 400, errors.New("ID service requis"))
		return
	}
	var in UpdateServiceInput
	if !decodeBody(w, r, &in) {
		return
	}
	_, err := h.db.ExecContext(ctx, `UPDATE services SET name=COALESCE($1,name),description=COALESCE($2,description),duration_minutes=COALESCE($3,duration_minutes),commission_rate=COALESCE($4,commission_rate),shampoo_ml=COALESCE($5,shampoo_ml),wax_ml=COALESCE($6,wax_ml),rim_cleaner_ml=COALESCE($7,rim_cleaner_ml),display_order=COALESCE($8,display_order),is_active=COALESCE($9,is_active),updated_at=NOW() WHERE id=$10 AND tenant_id=$11`, in.Name, in.Description, in.DurationMinutes, in.CommissionRate, in.ShampooML, in.WaxML, in.RimCleanerML, in.DisplayOrder, in.IsActive, sid, tenant)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 200, map[string]any{"ok": true})
}

type CustomerItem struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Phone       string `json:"phone"`
	Email       string `json:"email,omitempty"`
	Address     string `json:"address,omitempty"`
	VehiclePlate string `json:"vehiclePlate,omitempty"`
	VehicleModel string `json:"vehicleModel,omitempty"`
	Category    string `json:"category,omitempty"`
	TotalSpent  int    `json:"totalSpentFCFA"`
	WashCount   int    `json:"washCount"`
	LastVisitAt string `json:"lastVisitAt,omitempty"`
	CreatedAt   string `json:"createdAt"`
}

func (h *FeatureHandler) ListCustomers(w http.ResponseWriter, r *http.Request) {
	_, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	rows, err := h.db.QueryContext(ctx, `SELECT id::text,name,phone,COALESCE(email,''),COALESCE(address,''),COALESCE(vehicle_plate,''),COALESCE(vehicle_model,''),COALESCE(category,''),total_spent_fcfa,wash_count,CASE WHEN last_visit_at IS NULL THEN NULL ELSE to_char(last_visit_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') END,to_char(created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM customers WHERE tenant_id=$1 ORDER BY name`, tenant)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	var items []CustomerItem
	for rows.Next() {
		var c CustomerItem
		if err := rows.Scan(&c.ID, &c.Name, &c.Phone, &c.Email, &c.Address, &c.VehiclePlate, &c.VehicleModel, &c.Category, &c.TotalSpent, &c.WashCount, &c.LastVisitAt, &c.CreatedAt); err == nil {
			items = append(items, c)
		}
	}
	reply(w, 200, items)
}

type CreateCustomerInput struct {
	Name        string `json:"name"`
	Phone       string `json:"phone"`
	Email       string `json:"email,omitempty"`
	Address     string `json:"address,omitempty"`
	VehiclePlate string `json:"vehiclePlate,omitempty"`
	VehicleModel string `json:"vehicleModel,omitempty"`
	Category    string `json:"category,omitempty"`
}

func (h *FeatureHandler) CreateCustomer(w http.ResponseWriter, r *http.Request) {
	id, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	var in CreateCustomerInput
	if !decodeBody(w, r, &in) {
		return
	}
	if in.Name == "" || in.Phone == "" {
		fail(w, 400, errors.New("Nom et téléphone requis"))
		return
	}
	cid := uuid.NewString()
	_, err := h.db.ExecContext(ctx, `INSERT INTO customers(id,tenant_id,name,phone,COALESCE(email,''),COALESCE(address,''),COALESCE(vehicle_plate,''),COALESCE(vehicle_model,''),COALESCE(category,'')) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`, cid, tenant, in.Name, in.Phone, in.Email, in.Address, in.VehiclePlate, in.VehicleModel, in.Category)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 201, map[string]any{"ok": true, "id": cid})
}

type UpdateCustomerInput struct {
	Name        string `json:"name,omitempty"`
	Phone       string `json:"phone,omitempty"`
	Email       string `json:"email,omitempty"`
	Address     string `json:"address,omitempty"`
	VehiclePlate string `json:"vehiclePlate,omitempty"`
	VehicleModel string `json:"vehicleModel,omitempty"`
	Category    string `json:"category,omitempty"`
}

func (h *FeatureHandler) UpdateCustomer(w http.ResponseWriter, r *http.Request) {
	id, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	cid := chi.URLParam(r, "id")
	if cid == "" {
		fail(w, 400, errors.New("ID client requis"))
		return
	}
	var in UpdateCustomerInput
	if !decodeBody(w, r, &in) {
		return
	}
	_, err := h.db.ExecContext(ctx, `UPDATE customers SET name=COALESCE($1,name),phone=COALESCE($2,phone),email=COALESCE($3,email),address=COALESCE($4,address),vehicle_plate=COALESCE($5,vehicle_plate),vehicle_model=COALESCE($6,vehicle_model),category=COALESCE($7,category),updated_at=NOW() WHERE id=$8 AND tenant_id=$9`, in.Name, in.Phone, in.Email, in.Address, in.VehiclePlate, in.VehicleModel, in.Category, cid, tenant)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 200, map[string]any{"ok": true})
}

type VehicleItem struct {
	ID           string `json:"id"`
	CustomerID   string `json:"customerId,omitempty"`
	LicensePlate string `json:"licensePlate"`
	Model        string `json:"model"`
	CategoryID   string `json:"categoryId,omitempty"`
	CategoryName string `json:"categoryName,omitempty"`
	IsActive     bool   `json:"isActive"`
	CreatedAt    string `json:"createdAt"`
}

func (h *FeatureHandler) ListVehicles(w http.ResponseWriter, r *http.Request) {
	_, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	rows, err := h.db.QueryContext(ctx, `SELECT v.id::text,v.customer_id::text,v.license_plate,v.model,v.category_id::text,COALESCE(vc.name,''),v.is_active,to_char(v.created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM vehicles v LEFT JOIN vehicle_categories vc ON vc.id=v.category_id WHERE v.tenant_id=$1 ORDER BY v.license_plate`, tenant)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	var items []VehicleItem
	for rows.Next() {
		var v VehicleItem
		if err := rows.Scan(&v.ID, &v.CustomerID, &v.LicensePlate, &v.Model, &v.CategoryID, &v.CategoryName, &v.IsActive, &v.CreatedAt); err == nil {
			items = append(items, v)
		}
	}
	reply(w, 200, items)
}

type CreateVehicleInput struct {
	CustomerID   string `json:"customerId,omitempty"`
	LicensePlate string `json:"licensePlate"`
	Model        string `json:"model"`
	CategoryID   string `json:"categoryId,omitempty"`
}

func (h *FeatureHandler) CreateVehicle(w http.ResponseWriter, r *http.Request) {
	id, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	var in CreateVehicleInput
	if !decodeBody(w, r, &in) {
		return
	}
	if in.LicensePlate == "" || in.Model == "" {
		fail(w, 400, errors.New("Plaque et modèle requis"))
		return
	}
	vid := uuid.NewString()
	_, err := h.db.ExecContext(ctx, `INSERT INTO vehicles(id,tenant_id,customer_id,license_plate,model,category_id,is_active) VALUES($1,$2,$3,$4,$5,$6,true)`, vid, tenant, in.CustomerID, in.LicensePlate, in.Model, in.CategoryID)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 201, map[string]any{"ok": true, "id": vid})
}

type UpdateVehicleInput struct {
	LicensePlate string `json:"licensePlate,omitempty"`
	Model        string `json:"model,omitempty"`
	CategoryID   string `json:"categoryId,omitempty"`
	IsActive     *bool  `json:"isActive,omitempty"`
}

func (h *FeatureHandler) UpdateVehicle(w http.ResponseWriter, r *http.Request) {
	id, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	vid := chi.URLParam(r, "id")
	if vid == "" {
		fail(w, 400, errors.New("ID véhicule requis"))
		return
	}
	var in UpdateVehicleInput
	if !decodeBody(w, r, &in) {
		return
	}
	_, err := h.db.ExecContext(ctx, `UPDATE vehicles SET license_plate=COALESCE($1,license_plate),model=COALESCE($2,model),category_id=COALESCE($3,category_id),is_active=COALESCE($4,is_active),updated_at=NOW() WHERE id=$5 AND tenant_id=$6`, in.LicensePlate, in.Model, in.CategoryID, in.IsActive, vid, tenant)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 200, map[string]any{"ok": true})
}

type WashOrderItem struct {
	ID           string `json:"id"`
	OrderNumber  string `json:"orderNumber"`
	CustomerID   string `json:"customerId,omitempty"`
	CustomerName string `json:"customerName,omitempty"`
	VehicleID    string `json:"vehicleId,omitempty"`
	LicensePlate string `json:"licensePlate"`
	VehicleModel string `json:"vehicleModel"`
	Category     string `json:"category"`
	ServiceID    string `json:"serviceId,omitempty"`
	ServiceName  string `json:"serviceName,omitempty"`
	BasePriceFCFA int   `json:"basePriceFCFA"`
	OptionsPrice int   `json:"optionsPriceFCFA"`
	DiscountFCFA int   `json:"discountFCFA"`
	TotalFCFA    int   `json:"totalFCFA"`
	Status       string `json:"status"`
	BayID        string `json:"bayId,omitempty"`
	WasherID     string `json:"washerId,omitempty"`
	CreatedAt    string `json:"createdAt"`
}

func (h *FeatureHandler) ListWashOrders(w http.ResponseWriter, r *http.Request) {
	_, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	stationFilter := ""
	args := []any{tenant}
	argIdx := 2
	if station != "" {
		stationFilter = fmt.Sprintf(` AND station_id=$%d`, argIdx)
		args = append(args, station)
		argIdx++
	}
	rows, err := h.db.QueryContext(ctx, fmt.Sprintf(`SELECT wo.id::text,wo.order_number,wo.customer_id::text,COALESCE(c.name,''),wo.vehicle_id::text,wo.license_plate,wo.vehicle_model,wo.category,wo.service_id::text,COALESCE(s.name,''),wo.base_price_fcfa,wo.options_price_fcfa,wo.discount_fcfa,wo.total_fcfa,wo.status,wo.bay_id,wo.washer_id::text,to_char(wo.created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM wash_orders wo LEFT JOIN customers c ON c.id=wo.customer_id LEFT JOIN services s ON s.id=wo.service_id WHERE wo.tenant_id=$1%s ORDER BY wo.created_at DESC`, stationFilter), args...)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	var items []WashOrderItem
	for rows.Next() {
		var o WashOrderItem
		if err := rows.Scan(&o.ID, &o.OrderNumber, &o.CustomerID, &o.CustomerName, &o.VehicleID, &o.LicensePlate, &o.VehicleModel, &o.Category, &o.ServiceID, &o.ServiceName, &o.BasePriceFCFA, &o.OptionsPrice, &o.DiscountFCFA, &o.TotalFCFA, &o.Status, &o.BayID, &o.WasherID, &o.CreatedAt); err == nil {
			items = append(items, o)
		}
	}
	reply(w, 200, items)
}

type CreateWashOrderInput struct {
	CustomerID   string `json:"customerId,omitempty"`
	VehicleID    string `json:"vehicleId,omitempty"`
	LicensePlate string `json:"licensePlate"`
	VehicleModel string `json:"vehicleModel"`
	Category     string `json:"category"`
	ServiceID    string `json:"serviceId"`
}

func (h *FeatureHandler) CreateWashOrder(w http.ResponseWriter, r *http.Request) {
	_, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	var in CreateWashOrderInput
	if !decodeBody(w, r, &in) {
		return
	}
	in.CustomerID = strings.TrimSpace(in.CustomerID)
	in.VehicleID = strings.TrimSpace(in.VehicleID)
	in.LicensePlate = strings.ToUpper(strings.TrimSpace(in.LicensePlate))
	in.VehicleModel = strings.TrimSpace(in.VehicleModel)
	in.Category = strings.ToUpper(strings.TrimSpace(in.Category))
	in.ServiceID = strings.TrimSpace(in.ServiceID)
	if in.LicensePlate == "" || in.VehicleModel == "" || in.Category == "" || in.ServiceID == "" {
		fail(w, 400, errors.New("Véhicule, catégorie et prestation requis"))
		return
	}
	if _, err := uuid.Parse(in.ServiceID); err != nil {
		fail(w, 400, errors.New("Identifiant de prestation invalide"))
		return
	}
	if in.CustomerID != "" {
		if _, err := uuid.Parse(in.CustomerID); err != nil {
			fail(w, 400, errors.New("Identifiant de client invalide"))
			return
		}
		var exists bool
		if err := h.db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM customers WHERE id=$1 AND tenant_id=$2)`, in.CustomerID, tenant).Scan(&exists); err != nil {
			fail(w, 500, err)
			return
		}
		if !exists {
			fail(w, 404, errors.New("Client introuvable dans cette entreprise"))
			return
		}
	}
	if in.VehicleID != "" {
		if _, err := uuid.Parse(in.VehicleID); err != nil {
			fail(w, 400, errors.New("Identifiant de véhicule invalide"))
			return
		}
		var exists bool
		if err := h.db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM vehicles WHERE id=$1 AND tenant_id=$2 AND is_active)`, in.VehicleID, tenant).Scan(&exists); err != nil {
			fail(w, 500, err)
			return
		}
		if !exists {
			fail(w, 404, errors.New("Véhicule introuvable dans cette entreprise"))
			return
		}
	}

	var basePrice int64
	err := h.db.QueryRowContext(ctx, `
		SELECT sp.price_fcfa
		FROM services s
		JOIN service_prices sp ON sp.service_id=s.id
		JOIN vehicle_categories vc ON vc.id=sp.vehicle_category_id
		WHERE s.id=$1 AND s.tenant_id=$2 AND s.is_active
		  AND vc.tenant_id=$2 AND vc.is_active
		  AND (UPPER(vc.slug)=UPPER($3) OR UPPER(vc.name)=UPPER($3))`, in.ServiceID, tenant, in.Category).Scan(&basePrice)
	if errors.Is(err, sql.ErrNoRows) {
		fail(w, 404, errors.New("Prestation ou tarif introuvable pour cette catégorie"))
		return
	}
	if err != nil {
		fail(w, 500, err)
		return
	}
	if basePrice < 0 || basePrice > int64(^uint32(0)>>1) {
		fail(w, 409, errors.New("Tarif enregistré hors limites"))
		return
	}

	oid := uuid.NewString()
	orderNumber := fmt.Sprintf("WO-%s", strings.ToUpper(oid[:8]))
	_, err = h.db.ExecContext(ctx, `
		INSERT INTO wash_orders(
			id,tenant_id,station_id,order_number,customer_id,vehicle_id,
			license_plate,vehicle_model,category,service_id,service_name,
			base_price_fcfa,options_price_fcfa,discount_fcfa,total_fcfa,status
		) VALUES(
			$1,$2,$3,$4,NULLIF($5,'')::uuid,NULLIF($6,'')::uuid,
			$7,$8,$9,$10,COALESCE((SELECT name FROM services WHERE id=$10 AND tenant_id=$2),''),
			$11,0,0,$11,'EN_ATTENTE'
		)`, oid, tenant, station, orderNumber, in.CustomerID, in.VehicleID,
		in.LicensePlate, in.VehicleModel, in.Category, in.ServiceID, basePrice)
	if err != nil {
		fail(w, 500, err)
		return
	}
	reply(w, 201, map[string]any{"ok": true, "id": oid, "orderNumber": orderNumber, "totalFCFA": basePrice})
}

type UpdateWashOrderInput struct {
	Status   string `json:"status,omitempty"`
	BayID    string `json:"bayId,omitempty"`
	WasherID string `json:"washerId,omitempty"`
}

func (h *FeatureHandler) UpdateWashOrder(w http.ResponseWriter, r *http.Request) {
	id, tenant, station, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	oid := chi.URLParam(r, "id")
	if oid == "" {
		fail(w, 400, errors.New("ID commande requis"))
		return
	}
	var in UpdateWashOrderInput
	if !decodeBody(w, r, &in) {
		return
	}
	_, err := h.db.ExecContext(ctx, `UPDATE wash_orders SET status=COALESCE($1,status),bay_id=COALESCE($2,bay_id),washer_id=COALESCE($3,washer_id) WHERE id=$4 AND tenant_id=$5 AND station_id=$6`, in.Status, in.BayID, in.WasherID, oid, tenant, station)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 200, map[string]any{"ok": true})
}

type SubscriptionInfo struct {
	ID          string `json:"id"`
	TenantID    string `json:"tenantId"`
	PlanCode    string `json:"planCode"`
	Status      string `json:"status"`
	StartsAt    string `json:"startsAt"`
	EndsAt      string `json:"endsAt"`
	UpdatedAt   string `json:"updatedAt"`
}

func (h *FeatureHandler) GetSubscription(w http.ResponseWriter, r *http.Request) {
	_, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	var s SubscriptionInfo
	err := h.db.QueryRowContext(ctx, `SELECT id::text,tenant_id::text,plan_code,status,to_char(starts_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),to_char(ends_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),to_char(updated_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM subscriptions WHERE tenant_id=$1 ORDER BY ends_at DESC LIMIT 1`, tenant).Scan(&s.ID, &s.TenantID, &s.PlanCode, &s.Status, &s.StartsAt, &s.EndsAt, &s.UpdatedAt)
	if err != nil {
		fail(w, 404, errors.New("Aucun abonnement trouvé"))
		return
	}
	reply(w, 200, s)
}

type CreateSubscriptionRequestInput struct {
	PlanCode    string `json:"planCode"`
	AmountFCFA  int    `json:"amountFCFA"`
	PeriodLabel string `json:"periodLabel"`
	Reference   string `json:"reference"`
}

func (h *FeatureHandler) CreateSubscriptionRequest(w http.ResponseWriter, r *http.Request) {
	id, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	var in CreateSubscriptionRequestInput
	if !decodeBody(w, r, &in) {
		return
	}
	if in.PlanCode == "" || in.AmountFCFA <= 0 || in.PeriodLabel == "" || in.Reference == "" {
		fail(w, 400, errors.New("Données de demande invalides"))
		return
	}
	rid := uuid.NewString()
	_, err := h.db.ExecContext(ctx, `INSERT INTO subscription_requests(id,tenant_id,plan_code,amount_fcfa,period_label,reference,status,requested_by) VALUES($1,$2,$3,$4,$5,$6,'PENDING_REVIEW',$7)`, rid, tenant, in.PlanCode, in.AmountFCFA, in.PeriodLabel, in.Reference, id.Email)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 201, map[string]any{"ok": true, "requestId": rid})
}

type CreateSubscriptionRenewalRequestInput struct {
	PlanCode    string `json:"planCode"`
	AmountFCFA  int    `json:"amountFCFA"`
	PeriodLabel string `json:"periodLabel"`
	Reference   string `json:"reference"`
}

func (h *FeatureHandler) CreateSubscriptionRenewalRequest(w http.ResponseWriter, r *http.Request) {
	h.CreateSubscriptionRequest(w, r)
}

type CreateSubscriptionUpgradeRequestInput struct {
	PlanCode    string `json:"planCode"`
	AmountFCFA  int    `json:"amountFCFA"`
	PeriodLabel string `json:"periodLabel"`
	Reference   string `json:"reference"`
}

func (h *FeatureHandler) CreateSubscriptionUpgradeRequest(w http.ResponseWriter, r *http.Request) {
	h.CreateSubscriptionRequest(w, r)
}

type AdminTenantItem struct {
	ID                 string `json:"id"`
	Name               string `json:"name"`
	Slug               string `json:"slug"`
	PlanCode           string `json:"planCode"`
	Status             string `json:"status"`
	OwnerEmail         string `json:"ownerEmail"`
	CreatedAt          string `json:"createdAt"`
	StationCount       int    `json:"stationCount"`
	MonthlyCashCollected int  `json:"monthlyCashCollectedFCFA"`
	TotalTicketsCount  int    `json:"totalTicketsCount"`
}

func (h *FeatureHandler) AdminListTenants(w http.ResponseWriter, r *http.Request) {
	id, _, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if id.Role != "SUPERADMIN" {
		fail(w, 403, errors.New("Accès réservé au SuperAdmin"))
		return
	}
	rows, err := h.db.QueryContext(ctx, `SELECT t.id::text,t.name,t.slug,t.plan_code,t.status,t.owner_email,to_char(t.created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),COALESCE(s.cnt,0),COALESCE(c.cash,0),COALESCE(tk.cnt,0) FROM tenants t LEFT JOIN (SELECT tenant_id,count(*) as cnt FROM stations GROUP BY tenant_id) s ON s.tenant_id=t.id LEFT JOIN (SELECT tenant_id,COALESCE(SUM(total_cash_in_fcfa),0) as cash FROM cash_sessions GROUP BY tenant_id) c ON c.tenant_id=t.id LEFT JOIN (SELECT tenant_id,count(*) as cnt FROM wash_tickets GROUP BY tenant_id) tk ON tk.tenant_id=t.id ORDER BY t.name`)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	var items []AdminTenantItem
	for rows.Next() {
		var t AdminTenantItem
		if err := rows.Scan(&t.ID, &t.Name, &t.Slug, &t.PlanCode, &t.Status, &t.OwnerEmail, &t.CreatedAt, &t.StationCount, &t.MonthlyCashCollected, &t.TotalTicketsCount); err == nil {
			items = append(items, t)
		}
	}
	reply(w, 200, items)
}

type AdminPlanItem struct {
	Code             string             `json:"code"`
	Name             string             `json:"name"`
	Description      string             `json:"description"`
	MonthlyPriceFCFA int                `json:"monthlyPriceFCFA"`
	Entitlements     WSPlanEntitlements `json:"entitlements"`
	UpdatedAt        string             `json:"updatedAt"`
}

func (h *FeatureHandler) AdminListPlans(w http.ResponseWriter, r *http.Request) {
	id, _, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if id.Role != "SUPERADMIN" {
		fail(w, 403, errors.New("Accès réservé au SuperAdmin"))
		return
	}
	rows, err := h.db.QueryContext(ctx, `SELECT code,name,COALESCE(description,''),COALESCE(monthly_price_fcfa,0),entitlements,to_char(updated_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM subscription_plans ORDER BY name`)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	var items []AdminPlanItem
	for rows.Next() {
		var p AdminPlanItem
		var entitlements []byte
		if err := rows.Scan(&p.Code, &p.Name, &p.Description, &p.MonthlyPriceFCFA, &entitlements, &p.UpdatedAt); err == nil {
			p.Entitlements = decodePlanEntitlements(entitlements)
			items = append(items, p)
		}
	}
	reply(w, 200, items)
}

type AdminUpdatePlanInput struct {
	Description      *string             `json:"description"`
	MonthlyPriceFCFA *int                `json:"monthlyPriceFCFA"`
	Entitlements     *WSPlanEntitlements `json:"entitlements"`
}

func (h *FeatureHandler) AdminUpdatePlan(w http.ResponseWriter, r *http.Request) {
	id, _, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if id.Role != "SUPERADMIN" {
		fail(w, 403, errors.New("Accès réservé au SuperAdmin"))
		return
	}
	planCode := strings.TrimSpace(chi.URLParam(r, "id"))
	if planCode == "" {
		fail(w, 400, errors.New("Code de plan requis"))
		return
	}
	var in AdminUpdatePlanInput
	if !decodeBody(w, r, &in) {
		return
	}
	if in.Description == nil && in.MonthlyPriceFCFA == nil && in.Entitlements == nil {
		fail(w, 400, errors.New("Aucun champ de plan à mettre à jour"))
		return
	}
	if in.MonthlyPriceFCFA != nil && *in.MonthlyPriceFCFA < 0 {
		fail(w, 400, errors.New("Le tarif mensuel ne peut pas être négatif"))
		return
	}
	if in.Description != nil {
		cleanDescription := strings.TrimSpace(*in.Description)
		in.Description = &cleanDescription
	}
	var entitlementsJSON any
	if in.Entitlements != nil {
		if in.Entitlements.MaxStations < 1 || in.Entitlements.MaxUsers < 1 {
			fail(w, 400, errors.New("Limites d'offre invalides"))
			return
		}
		raw, err := json.Marshal(in.Entitlements)
		if err != nil {
			fail(w, 400, errors.New("Droits du plan invalides"))
			return
		}
		entitlementsJSON = string(raw)
	}
	result, err := h.db.ExecContext(ctx, `UPDATE subscription_plans SET description=COALESCE($1,description),monthly_price_fcfa=COALESCE($2,monthly_price_fcfa),entitlements=COALESCE($3::jsonb,entitlements),updated_at=NOW() WHERE code=$4`, in.Description, in.MonthlyPriceFCFA, entitlementsJSON, planCode)
	if err != nil {
		fail(w, 500, err)
		return
	}
	if affected, err := result.RowsAffected(); err != nil {
		fail(w, 500, err)
		return
	} else if affected == 0 {
		fail(w, 404, errors.New("Plan introuvable"))
		return
	}
	reply(w, 200, map[string]any{"ok": true})
}

type AdminSubscriptionRequestItem struct {
	ID          string `json:"id"`
	TenantID    string `json:"tenantId"`
	TenantName  string `json:"tenantName"`
	PlanCode    string `json:"planCode"`
	AmountFCFA  int    `json:"amountFCFA"`
	PeriodLabel string `json:"periodLabel"`
	Reference   string `json:"reference"`
	Status      string `json:"status"`
	RequestedBy string `json:"requestedBy"`
	ReviewedBy  string `json:"reviewedBy,omitempty"`
	ReviewedAt  string `json:"reviewedAt,omitempty"`
	CreatedAt   string `json:"createdAt"`
}

func (h *FeatureHandler) AdminListSubscriptionRequests(w http.ResponseWriter, r *http.Request) {
	id, _, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if id.Role != "SUPERADMIN" {
		fail(w, 403, errors.New("Accès réservé au SuperAdmin"))
		return
	}
	rows, err := h.db.QueryContext(ctx, `SELECT sr.id::text,sr.tenant_id::text,t.name,sr.plan_code,sr.amount_fcfa,sr.period_label,sr.reference,sr.status,sr.requested_by::text,sr.reviewed_by::text,CASE WHEN sr.reviewed_at IS NULL THEN NULL ELSE to_char(sr.reviewed_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') END,to_char(sr.created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM subscription_requests sr JOIN tenants t ON t.id=sr.tenant_id ORDER BY sr.created_at DESC`)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	var items []AdminSubscriptionRequestItem
	for rows.Next() {
		var it AdminSubscriptionRequestItem
		if err := rows.Scan(&it.ID, &it.TenantID, &it.TenantName, &it.PlanCode, &it.AmountFCFA, &it.PeriodLabel, &it.Reference, &it.Status, &it.RequestedBy, &it.ReviewedBy, &it.ReviewedAt, &it.CreatedAt); err == nil {
			items = append(items, it)
		}
	}
	reply(w, 200, items)
}

func (h *FeatureHandler) AdminApproveSubscriptionRequest(w http.ResponseWriter, r *http.Request) {
	id, _, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if id.Role != "SUPERADMIN" {
		fail(w, 403, errors.New("Accès réservé au SuperAdmin"))
		return
	}
	reqID := chi.URLParam(r, "id")
	if reqID == "" {
		fail(w, 400, errors.New("ID demande requis"))
		return
	}
	tx, err := h.beginTxWithScope(ctx, id)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()
	var tenantID string
	var planCode string
	err = tx.QueryRowContext(ctx, `SELECT tenant_id::text,plan_code FROM subscription_requests WHERE id=$1 AND status='PENDING_REVIEW'`, reqID).Scan(&tenantID, &planCode)
	if err != nil {
		fail(w, 404, errors.New("Demande introuvable ou déjà traitée"))
		return
	}
	_, err = tx.ExecContext(ctx, `UPDATE subscription_requests SET status='APPROVED',reviewed_by=$2,reviewed_at=NOW() WHERE id=$1`, reqID, id.Email)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO subscriptions(id,tenant_id,plan_code,status,starts_at,ends_at) VALUES($1,$2,$3,'ACTIVE',NOW(),NOW() + interval '1 month') ON CONFLICT DO NOTHING`, uuid.NewString(), tenantID, planCode)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_, err = tx.ExecContext(ctx, `UPDATE tenants SET plan_code=$1,status='ACTIVE' WHERE id=$2`, planCode, tenantID)
	if err != nil {
		fail(w, 500, err)
		return
	}
	if err = tx.Commit(); err != nil {
		fail(w, 500, err)
		return
	}
	broker.Publish(tenantID, AnalyticsEvent{Type: "subscription_approved", TenantID: tenantID})
	_ = id
	reply(w, 200, map[string]any{"ok": true})
}

func (h *FeatureHandler) AdminRejectSubscriptionRequest(w http.ResponseWriter, r *http.Request) {
	id, _, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if id.Role != "SUPERADMIN" {
		fail(w, 403, errors.New("Accès réservé au SuperAdmin"))
		return
	}
	reqID := chi.URLParam(r, "id")
	if reqID == "" {
		fail(w, 400, errors.New("ID demande requis"))
		return
	}
	var in struct {
		Reason string `json:"reason,omitempty"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	_, err := h.db.ExecContext(ctx, `UPDATE subscription_requests SET status='REJECTED',reviewed_by=$2,reviewed_at=NOW(),rejection_reason=$3 WHERE id=$1 AND status='PENDING_REVIEW'`, reqID, id.Email, in.Reason)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 200, map[string]any{"ok": true})
}

func (h *FeatureHandler) AdminRenewSubscription(w http.ResponseWriter, r *http.Request) {
	id, _, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if id.Role != "SUPERADMIN" {
		fail(w, 403, errors.New("Accès réservé au SuperAdmin"))
		return
	}
	subID := chi.URLParam(r, "id")
	if subID == "" {
		fail(w, 400, errors.New("ID abonnement requis"))
		return
	}
	var in struct {
		PlanCode    string `json:"planCode,omitempty"`
		PeriodMonths int    `json:"periodMonths,omitempty"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	period := "1 month"
	if in.PeriodMonths > 0 {
		period = fmt.Sprintf("%d months", in.PeriodMonths)
	}
	_, err := h.db.ExecContext(ctx, `UPDATE subscriptions SET status='ACTIVE',ends_at=ends_at + interval '`+period+`',updated_at=NOW() WHERE id=$1`, subID)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 200, map[string]any{"ok": true})
}

func (h *FeatureHandler) AdminChangeSubscriptionPlan(w http.ResponseWriter, r *http.Request) {
	id, _, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if id.Role != "SUPERADMIN" {
		fail(w, 403, errors.New("Accès réservé au SuperAdmin"))
		return
	}
	subID := chi.URLParam(r, "id")
	if subID == "" {
		fail(w, 400, errors.New("ID abonnement requis"))
		return
	}
	var in struct {
		PlanCode string `json:"planCode"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	if in.PlanCode == "" {
		fail(w, 400, errors.New("Code de plan requis"))
		return
	}
	_, err := h.db.ExecContext(ctx, `UPDATE subscriptions SET plan_code=$1,updated_at=NOW() WHERE id=$2`, in.PlanCode, subID)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 200, map[string]any{"ok": true})
}

type SupportTicketItem struct {
	ID          string `json:"id"`
	Subject     string `json:"subject"`
	Description string `json:"description"`
	Category    string `json:"category"`
	Priority    string `json:"priority"`
	Status      string `json:"status"`
	CreatedBy   string `json:"createdBy"`
	AssignedTo  string `json:"assignedTo,omitempty"`
	CreatedAt   string `json:"createdAt"`
	UpdatedAt   string `json:"updatedAt"`
}

func (h *FeatureHandler) CreateSupportTicket(w http.ResponseWriter, r *http.Request) {
	id, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	var in struct {
		Subject   string `json:"subject"`
		Description string `json:"description"`
		Category  string `json:"category"`
		Priority  string `json:"priority,omitempty"`
	}
	if !decodeBody(w, r, &in) {
		return
	}
	if in.Subject == "" || in.Description == "" || in.Category == "" {
		fail(w, 400, errors.New("Sujet, description et catégorie requis"))
		return
	}
	priority := in.Priority
	if priority == "" {
		priority = "NORMALE"
	}
	tid := uuid.NewString()
	_, err := h.db.ExecContext(ctx, `INSERT INTO support_tickets(id,tenant_id,subject,description,category,priority,status,created_by) VALUES($1,$2,$3,$4,$5,$6,'OPEN',$7)`, tid, tenant, in.Subject, in.Description, in.Category, priority, id.Email)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 201, map[string]any{"ok": true, "ticketId": tid})
}

func (h *FeatureHandler) ListSupportTickets(w http.ResponseWriter, r *http.Request) {
	_, tenant, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	rows, err := h.db.QueryContext(ctx, `SELECT id::text,subject,description,category,priority,status,created_by::text,assigned_to::text,to_char(created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),to_char(updated_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM support_tickets WHERE tenant_id=$1 ORDER BY created_at DESC`, tenant)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	var items []SupportTicketItem
	for rows.Next() {
		var t SupportTicketItem
		if err := rows.Scan(&t.ID, &t.Subject, &t.Description, &t.Category, &t.Priority, &t.Status, &t.CreatedBy, &t.AssignedTo, &t.CreatedAt, &t.UpdatedAt); err == nil {
			items = append(items, t)
		}
	}
	reply(w, 200, items)
}

func (h *FeatureHandler) AdminListSupportTickets(w http.ResponseWriter, r *http.Request) {
	id, _, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if id.Role != "SUPERADMIN" {
		fail(w, 403, errors.New("Accès réservé au SuperAdmin"))
		return
	}
	rows, err := h.db.QueryContext(ctx, `SELECT st.id::text,st.subject,st.description,st.category,st.priority,st.status,st.created_by::text,st.assigned_to::text,to_char(st.created_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),to_char(st.updated_at,'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM support_tickets st ORDER BY st.created_at DESC`)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer rows.Close()
	var items []SupportTicketItem
	for rows.Next() {
		var t SupportTicketItem
		if err := rows.Scan(&t.ID, &t.Subject, &t.Description, &t.Category, &t.Priority, &t.Status, &t.CreatedBy, &t.AssignedTo, &t.CreatedAt, &t.UpdatedAt); err == nil {
			items = append(items, t)
		}
	}
	reply(w, 200, items)
}

type AdminAddSupportMessageInput struct {
	Message string `json:"message"`
	SenderRole string `json:"senderRole"`
}

func (h *FeatureHandler) AdminAddSupportMessage(w http.ResponseWriter, r *http.Request) {
	id, _, _, ok := h.scope(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if id.Role != "SUPERADMIN" {
		fail(w, 403, errors.New("Accès réservé au SuperAdmin"))
		return
	}
	ticketID := chi.URLParam(r, "id")
	if ticketID == "" {
		fail(w, 400, errors.New("ID ticket requis"))
		return
	}
	var in AdminAddSupportMessageInput
	if !decodeBody(w, r, &in) {
		return
	}
	if in.Message == "" || in.SenderRole == "" {
		fail(w, 400, errors.New("Message et rôle expéditeur requis"))
		return
	}
	mid := uuid.NewString()
	_, err := h.db.ExecContext(ctx, `INSERT INTO support_messages(id,ticket_id,sender_id,sender_role,message) VALUES($1,$2,$3,$4,$5)`, mid, ticketID, id.Email, in.SenderRole, in.Message)
	if err != nil {
		fail(w, 500, err)
		return
	}
	_ = id
	reply(w, 201, map[string]any{"ok": true, "messageId": mid})
}

func (h *FeatureHandler) getCachedIdempotency(ctx context.Context, tenant, key, endpoint string) (map[string]any, error) {
	var responseJSON []byte
	err := h.db.QueryRowContext(ctx, `SELECT response_json FROM idempotency_records WHERE tenant_id=$1 AND idempotency_key=$2 AND endpoint=$3`, tenant, key, endpoint).Scan(&responseJSON)
	if err != nil {
		return nil, err
	}
	var resp map[string]any
	if err := json.Unmarshal(responseJSON, &resp); err != nil {
		return nil, err
	}
	return resp, nil
}

var errIdempotencyConflict = errors.New("Clé d'idempotence déjà utilisée")

func failIdempotency(w http.ResponseWriter, err error) {
	if errors.Is(err, errIdempotencyConflict) {
		fail(w, 409, err)
		return
	}
	fail(w, 500, err)
}

func (h *FeatureHandler) recordIdempotency(ctx context.Context, exec sqlExecutor, tenant, key, endpoint string, response map[string]any) error {
	responseJSON, err := json.Marshal(response)
	if err != nil {
		return err
	}
	result, err := exec.ExecContext(ctx, `INSERT INTO idempotency_records(tenant_id,idempotency_key,endpoint,response_json) VALUES($1,$2,$3,$4) ON CONFLICT (tenant_id,idempotency_key) DO NOTHING`, tenant, key, endpoint, responseJSON)
	if err != nil {
		return err
	}
	if affected, err := result.RowsAffected(); err != nil {
		return err
	} else if affected == 0 {
		return errIdempotencyConflict
	}
	return nil
}
