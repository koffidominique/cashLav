package handlers

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math/rand"
	"net/http"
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
func (h *FeatureHandler) RegisterRoutes(r chi.Router) {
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
	if h.db == nil {
		fail(w, 503, errors.New("PostgreSQL non configuré"))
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
	if !id.Manager() {
		fail(w, 403, errors.New("Permission insuffisante"))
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
	Total                                                                 int
}

func (h *FeatureHandler) ticket(ctx context.Context, tenant, station, id string) (*Ticket, error) {
	var t Ticket
	err := h.db.QueryRowContext(ctx, `SELECT t.id::text,t.ticket_number,t.license_plate,t.vehicle_model,t.client_name,t.client_phone,s.name,t.status,t.total_fcfa,COALESCE(t.bay_id,''),COALESCE(t.washer_id::text,'') FROM wash_tickets t JOIN stations s ON s.id=t.station_id WHERE t.id=$1 AND t.tenant_id=$2 AND t.station_id=$3`, id, tenant, station).Scan(&t.ID, &t.Number, &t.Plate, &t.Model, &t.Client, &t.Phone, &t.Station, &t.Status, &t.Total, &t.Bay, &t.Washer)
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
	tx, err := h.db.BeginTx(r.Context(), nil)
	if err != nil {
		fail(w, 500, err)
		return
	}
	defer tx.Rollback()
	var t Ticket
	err = tx.QueryRowContext(r.Context(), `SELECT t.id::text,t.ticket_number,t.license_plate,t.vehicle_model,t.client_name,t.client_phone,s.name,t.status,t.total_fcfa,COALESCE(t.bay_id,''),COALESCE(t.washer_id::text,'') FROM wash_tickets t JOIN stations s ON s.id=t.station_id WHERE t.id=$1 AND t.tenant_id=$2 AND t.station_id=$3 FOR UPDATE OF t`, chi.URLParam(r, "id"), tenant, station).Scan(&t.ID, &t.Number, &t.Plate, &t.Model, &t.Client, &t.Phone, &t.Station, &t.Status, &t.Total, &t.Bay, &t.Washer)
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
	if !id.Manager() {
		fail(w, 403, errors.New("Manager requis"))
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
	tx, err := h.db.BeginTx(r.Context(), nil)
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
	if !id.Manager() {
		fail(w, 403, errors.New("Manager requis"))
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
	tx, err := h.db.BeginTx(r.Context(), nil)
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
	if !id.Manager() {
		fail(w, 403, errors.New("Manager requis"))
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
