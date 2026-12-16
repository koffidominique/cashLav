package handlers

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/ivoirewash/erp-backend/internal/auth"
)

// AnalyticsOverview is the server-computed authoritative analytics payload.
// Zéro calcul financier dans le navigateur : tout est agrégé ici depuis les
// tickets encaissés et le grand livre immuable.
type AnalyticsOverview struct {
	Scope             string                 `json:"scope"`
	Period            string                 `json:"period"`
	StationID         string                 `json:"stationId,omitempty"`
	GeneratedAt       string                 `json:"generatedAt"`
	KPIs              AnalyticsKPIs          `json:"kpis"`
	Series            []AnalyticsSeriesPoint `json:"series"`
	DailyRevenue      []AnalyticsDailyPoint  `json:"dailyRevenueSeries"`
	CategoryMix       []AnalyticsCategoryMix `json:"categoryMix"`
	WasherLeaderboard []AnalyticsWasherRow   `json:"washerLeaderboard"`
	StationComparison []AnalyticsStationRow  `json:"stationComparison"`
	Events            chan AnalyticsEvent    `json:"-"`
}

type AnalyticsKPIs struct {
	GeneratedRevenueFCFA  int  `json:"generatedRevenueFCFA"`
	CashCollectedFCFA     int  `json:"cashCollectedFCFA"`
	RefundedFCFA          int  `json:"refundedFCFA"`
	ExpensesFCFA          int  `json:"expensesFCFA"`
	NetCashResultFCFA     int  `json:"netCashResultFCFA"`
	WasherCommissionsFCFA int  `json:"washerCommissionsFCFA"`
	ConsumablesCostFCFA   int  `json:"consumablesCostFCFA"`
	EstimatedMarginFCFA   int  `json:"estimatedMarginFCFA"`
	PaidTicketsCount      int  `json:"paidTicketsCount"`
	AvgTicketFCFA         int  `json:"avgTicketFCFA"`
	ActiveBaysCount       int  `json:"activeBaysCount"`
	TotalBaysCount        int  `json:"totalBaysCount"`
	WaitingQueueCount     int  `json:"waitingQueueCount"`
	ReadyToPayCount       int  `json:"readyToPayCount"`
	OpenDrawerTheoretical *int `json:"openDrawerTheoreticalFCFA"`
}

type AnalyticsSeriesPoint struct {
	Label        string `json:"label"`
	CashInFCFA   int    `json:"cashInFCFA"`
	RefundsFCFA  int    `json:"refundsFCFA"`
	ExpensesFCFA int    `json:"expensesFCFA"`
	WashCount    int    `json:"washCount"`
}

type AnalyticsDailyPoint struct {
	DateISO          string `json:"dateISO"`
	Label            string `json:"label"`
	FullDate         string `json:"fullDate"`
	GrossRevenueFCFA int    `json:"grossRevenueFCFA"`
	CashInFCFA       int    `json:"cashInFCFA"`
	ExpensesFCFA     int    `json:"expensesFCFA"`
	RefundsFCFA      int    `json:"refundsFCFA"`
	NetRevenueFCFA   int    `json:"netRevenueFCFA"`
	WashCount        int    `json:"washCount"`
	AvgTicketFCFA    int    `json:"avgTicketFCFA"`
}

type AnalyticsCategoryMix struct {
	Category     string  `json:"category"`
	Label        string  `json:"label"`
	Count        int     `json:"count"`
	RevenueFCFA  int     `json:"revenueFCFA"`
	SharePercent float64 `json:"sharePercent"`
}

type AnalyticsWasherRow struct {
	WasherID             string `json:"washerId"`
	FullName             string `json:"fullName"`
	StationName          string `json:"stationName"`
	WashCount            int    `json:"washCount"`
	GeneratedRevenueFCFA int    `json:"generatedRevenueFCFA"`
	CommissionsFCFA      int    `json:"commissionsFCFA"`
	AdvancesFCFA         int    `json:"advancesFCFA"`
	NetPayableFCFA       int    `json:"netPayableFCFA"`
}

type AnalyticsStationRow struct {
	StationID       string `json:"stationId"`
	StationName     string `json:"stationName"`
	Commune         string `json:"commune"`
	WashCount       int    `json:"washCount"`
	CashInFCFA      int    `json:"cashInFCFA"`
	RefundsFCFA     int    `json:"refundsFCFA"`
	ExpensesFCFA    int    `json:"expensesFCFA"`
	NetCashFCFA     int    `json:"netCashFCFA"`
	ActiveBays      int    `json:"activeBays"`
	TotalBays       int    `json:"totalBays"`
	DrawerBalance   *int   `json:"drawerBalanceFCFA"`
	CashSessionOpen bool   `json:"cashSessionOpen"`
}

// AnalyticsEvent is pushed over SSE whenever business data changes.
type AnalyticsEvent struct {
	Type      string `json:"type"`
	TenantID  string `json:"tenantId"`
	StationID string `json:"stationId,omitempty"`
	TicketID  string `json:"ticketId,omitempty"`
	At        string `json:"at"`
}

// analyticsBroker fans out SSE events per tenant.
type analyticsBroker struct {
	mu map[string]map[chan AnalyticsEvent]struct{}
}

var broker = newAnalyticsBroker()

func newAnalyticsBroker() *analyticsBroker {
	return &analyticsBroker{mu: map[string]map[chan AnalyticsEvent]struct{}{}}
}

func (b *analyticsBroker) subscribe(tenantID string) chan AnalyticsEvent {
	ch := make(chan AnalyticsEvent, 16)
	if b.mu == nil {
		b.mu = map[string]map[chan AnalyticsEvent]struct{}{}
	}
	if b.mu[tenantID] == nil {
		b.mu[tenantID] = map[chan AnalyticsEvent]struct{}{}
	}
	b.mu[tenantID][ch] = struct{}{}
	return ch
}

func (b *analyticsBroker) unsubscribe(tenantID string, ch chan AnalyticsEvent) {
	if set, ok := b.mu[tenantID]; ok {
		delete(set, ch)
		if len(set) == 0 {
			delete(b.mu, tenantID)
		}
	}
}

// Publish notifies every SSE listener of a tenant. Non-blocking : un client
// lent ne doit jamais ralentir une écriture métier.
func (b *analyticsBroker) Publish(tenantID string, evt AnalyticsEvent) {
	if b == nil || tenantID == "" {
		return
	}
	evt.At = time.Now().UTC().Format(time.RFC3339)
	for ch := range b.mu[tenantID] {
		select {
		case ch <- evt:
		default:
		}
	}
}

var categoryLabels = map[string]string{
	"BERLINE": "Berline", "SUV_4X4": "SUV / 4x4", "PICKUP": "Pick-Up",
	"MOTO": "Moto / Tricycle", "MINICAR": "Minicar / Transport",
}

func periodStart(period string) (time.Time, error) {
	now := time.Now().UTC()
	switch period {
	case "today":
		return time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC), nil
	case "7d":
		return now.AddDate(0, 0, -6).Truncate(24 * time.Hour), nil
	case "30d":
		return now.AddDate(0, 0, -29).Truncate(24 * time.Hour), nil
	default:
		return time.Time{}, errors.New("Période invalide")
	}
}

func (h *FeatureHandler) AnalyticsOverview(w http.ResponseWriter, r *http.Request) {
	id, tenant, stationScope, ok := h.scope(w, r)
	if !ok {
		return
	}
	stationParam := r.URL.Query().Get("stationId")
	if stationParam == "" {
		stationParam = stationScope
	}
	scope := "station"
	stationFilter := stationParam
	if stationParam == "ALL" {
		if !canViewCrossStation(id) {
			fail(w, 403, errors.New("Accès inter-stations réservé au propriétaire de l'entreprise"))
			return
		}
		scope = "tenant"
		stationFilter = ""
	} else if _, _, err := id.Scope(tenant, stationParam); err != nil {
		fail(w, 403, err)
		return
	}
	period := r.URL.Query().Get("period")
	if period == "" {
		period = "today"
	}
	from, err := periodStart(period)
	if err != nil {
		fail(w, 400, err)
		return
	}
	overview, err := h.computeAnalytics(r.Context(), id, tenant, stationFilter, scope, period, from)
	if err != nil {
		fail(w, 500, err)
		return
	}
	reply(w, 200, overview)
}

func canViewCrossStation(id auth.Identity) bool {
	return id.Role == "TENANT_ADMIN" || id.Role == "OWNER" || id.Role == "SUPERADMIN"
}

func stationClause(stationFilter string, idx int) (string, []any) {
	if stationFilter == "" {
		return "", nil
	}
	return fmt.Sprintf(` AND t.station_id=$%d`, idx), []any{stationFilter}
}

func (h *FeatureHandler) computeAnalytics(ctx context.Context, id auth.Identity, tenant, stationFilter, scope, period string, from time.Time) (*AnalyticsOverview, error) {
	out := &AnalyticsOverview{Scope: scope, Period: period, StationID: stationFilter, GeneratedAt: time.Now().UTC().Format(time.RFC3339)}
	out.KPIs = AnalyticsKPIs{}
	base := ` FROM wash_tickets t WHERE t.tenant_id=$1 AND t.created_at>=$2 AND t.status<>'ANNULE'`
	args := []any{tenant, from}
	extra, sargs := stationClause(stationFilter, 3)
	args = append(args, sargs...)

	// KPIs from tickets + immutable ledger.
	var gross sql.NullInt64
	kpisQuery := `SELECT COALESCE(SUM(t.total_fcfa),0), COALESCE(SUM(t.washer_commission_fcfa),0), COUNT(*) FILTER (WHERE t.status='PAYE_ESPECES'), COUNT(*) FILTER (WHERE t.status='EN_ATTENTE'), COUNT(*) FILTER (WHERE t.status='PRET_A_ENCAISSER')` + base
	if err := h.db.QueryRowContext(ctx, kpisQuery, args...).Scan(&gross, &sql.NullInt64{}, &out.KPIs.PaidTicketsCount, &out.KPIs.WaitingQueueCount, &out.KPIs.ReadyToPayCount); err != nil {
		return nil, err
	}
	out.KPIs.GeneratedRevenueFCFA = int(gross.Int64)
	if out.KPIs.PaidTicketsCount > 0 {
		out.KPIs.AvgTicketFCFA = out.KPIs.GeneratedRevenueFCFA / out.KPIs.PaidTicketsCount
	}

	ledgerQuery := `SELECT COALESCE(SUM(l.amount_fcfa) FILTER (WHERE l.entry_type='PAYMENT_IN'),0), COALESCE(SUM(l.amount_fcfa) FILTER (WHERE l.entry_type='REFUND_OUT'),0), COALESCE(SUM(l.amount_fcfa) FILTER (WHERE l.entry_type='EXPENSE_OUT'),0) FROM cash_ledger_entries l WHERE l.tenant_id=$1 AND l.created_at>=$2` + strings.Replace(extra, "t.station_id", "l.station_id", 1)
	var cashIn, refunds, expenses sql.NullInt64
	if err := h.db.QueryRowContext(ctx, ledgerQuery, append([]any{tenant, from}, sargs...)...).Scan(&cashIn, &refunds, &expenses); err != nil {
		return nil, err
	}
	out.KPIs.CashCollectedFCFA = int(cashIn.Int64)
	out.KPIs.RefundedFCFA = int(refunds.Int64)
	out.KPIs.ExpensesFCFA = int(expenses.Int64)
	out.KPIs.NetCashResultFCFA = out.KPIs.CashCollectedFCFA - out.KPIs.RefundedFCFA - out.KPIs.ExpensesFCFA
	out.KPIs.EstimatedMarginFCFA = out.KPIs.GeneratedRevenueFCFA - out.KPIs.WasherCommissionsFCFA - out.KPIs.ExpensesFCFA

	// Bays + open drawer.
	var activeBays, totalBays int
	baysQuery := `SELECT COUNT(*) FILTER (WHERE b.status='OCCUPEE'), COUNT(*) FROM wash_bays b WHERE b.tenant_id=$1` + strings.Replace(extra, "t.station_id", "b.station_id", 1)
	if err := h.db.QueryRowContext(ctx, baysQuery, append([]any{tenant}, sargs...)...).Scan(&activeBays, &totalBays); err != nil {
		return nil, err
	}
	out.KPIs.ActiveBaysCount = activeBays
	out.KPIs.TotalBaysCount = totalBays
	if stationFilter != "" {
		var drawer sql.NullInt64
		if err := h.db.QueryRowContext(ctx, `SELECT COALESCE(SUM(CASE WHEN entry_type IN ('OPENING_FLOAT','PAYMENT_IN') THEN amount_fcfa ELSE -amount_fcfa END),0) FROM cash_ledger_entries WHERE tenant_id=$1 AND station_id=$2`, tenant, stationFilter).Scan(&drawer); err == nil {
			v := int(drawer.Int64)
			out.KPIs.OpenDrawerTheoretical = &v
		}
	}

	// Daily series.
	dailyFrom := from.Format("2006-01-02")
	rows, err := h.db.QueryContext(ctx, `SELECT to_char(d.day,'YYYY-MM-DD'), COALESCE(SUM(t.total_fcfa),0), COUNT(*) FROM generate_series($2::date, CURRENT_DATE, '1 day') d(day) LEFT JOIN wash_tickets t ON t.tenant_id=$1 AND t.created_at>=d.day AND t.created_at<d.day+interval '1 day' AND t.status<>'ANNULE'`+strings.Replace(extra, "t.station_id=$3", "t.station_id=$3", 1)+` GROUP BY d.day ORDER BY d.day`, append([]any{tenant, dailyFrom}, sargs...)...)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var p AnalyticsDailyPoint
			var cnt int
			if err := rows.Scan(&p.DateISO, &p.GrossRevenueFCFA, &cnt); err != nil {
				return nil, err
			}
			p.WashCount = cnt
			p.FullDate = p.DateISO
			if t, err := time.Parse("2006-01-02", p.DateISO); err == nil {
				p.Label = t.Format("02/01")
			}
			p.NetRevenueFCFA = p.GrossRevenueFCFA
			out.DailyRevenue = append(out.DailyRevenue, p)
		}
	}

	// Category mix.
	catQuery := `SELECT t.category, COUNT(*), COALESCE(SUM(t.total_fcfa),0)` + base + ` GROUP BY t.category ORDER BY 3 DESC`
	if rows, err = h.db.QueryContext(ctx, catQuery, args...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var m AnalyticsCategoryMix
			if err := rows.Scan(&m.Category, &m.Count, &m.RevenueFCFA); err == nil {
				m.Label = categoryLabels[m.Category]
				if out.KPIs.GeneratedRevenueFCFA > 0 {
					m.SharePercent = float64(m.RevenueFCFA) / float64(out.KPIs.GeneratedRevenueFCFA) * 100
				}
				out.CategoryMix = append(out.CategoryMix, m)
			}
		}
	}

	// Washer leaderboard.
	washerQuery := `SELECT COALESCE(t.washer_id::text,''), COALESCE(w.full_name,'—'), COALESCE(st.name,''), COUNT(*), COALESCE(SUM(t.total_fcfa),0), COALESCE(SUM(t.washer_commission_fcfa),0)` + base + ` LEFT JOIN washers w ON w.id=t.washer_id LEFT JOIN stations st ON st.id=t.station_id AND t.washer_id IS NOT NULL GROUP BY 1,2,3 HAVING COUNT(*)>0 ORDER BY 5 DESC LIMIT 10`
	if rows, err = h.db.QueryContext(ctx, washerQuery, args...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var wrow AnalyticsWasherRow
			if err := rows.Scan(&wrow.WasherID, &wrow.FullName, &wrow.StationName, &wrow.WashCount, &wrow.GeneratedRevenueFCFA, &wrow.CommissionsFCFA); err == nil {
				wrow.NetPayableFCFA = wrow.CommissionsFCFA
				out.WasherLeaderboard = append(out.WasherLeaderboard, wrow)
			}
		}
	}

	// Station comparison (tenant scope or current station only).
	stQuery := `SELECT st.id::text, st.name, COALESCE(st.commune,''), COUNT(t.id) FILTER (WHERE t.status<>'ANNULE'), COALESCE(SUM(t.total_fcfa) FILTER (WHERE t.status<>'ANNULE'),0), COUNT(b.id), COUNT(b.id) FILTER (WHERE b.status='OCCUPEE'), EXISTS(SELECT 1 FROM cash_sessions cs WHERE cs.station_id=st.id AND cs.status='OUVERTE') FROM stations st LEFT JOIN wash_tickets t ON t.station_id=st.id AND t.tenant_id=$1 AND t.created_at>=$2 LEFT JOIN wash_bays b ON b.station_id=st.id WHERE st.tenant_id=$1`
	stArgs := []any{tenant, from}
	if stationFilter != "" {
		stQuery += ` AND st.id=$3`
		stArgs = append(stArgs, stationFilter)
	}
	stQuery += ` GROUP BY st.id, st.name, st.commune ORDER BY st.name`
	if rows, err = h.db.QueryContext(ctx, stQuery, stArgs...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var s AnalyticsStationRow
			if err := rows.Scan(&s.StationID, &s.StationName, &s.Commune, &s.WashCount, &s.CashInFCFA, &s.TotalBays, &s.ActiveBays, &s.CashSessionOpen); err == nil {
				out.StationComparison = append(out.StationComparison, s)
			}
		}
	}
	return out, nil
}

// AnalyticsEvents SSE : flux temps réel filtré par tenant. Le périmètre est
// déduit du JWT, jamais d'un paramètre client.
func (h *FeatureHandler) AnalyticsEvents(w http.ResponseWriter, r *http.Request) {
	id, ok := auth.FromContext(r.Context())
	if !ok || id.TenantID == "" {
		fail(w, 401, errors.New("Authentification requise"))
		return
	}
	flusher, ok := w.(http.Flusher)
	if !ok {
		fail(w, 500, errors.New("SSE non supporté"))
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")

	ch := broker.subscribe(id.TenantID)
	defer broker.unsubscribe(id.TenantID, ch)
	ping := time.NewTicker(20 * time.Second)
	defer ping.Stop()
	if _, err := fmt.Fprint(w, ": connecté\n\n"); err != nil {
		return
	}
	flusher.Flush()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-ping.C:
			if _, err := fmt.Fprint(w, ": ping\n\n"); err != nil {
				return
			}
			flusher.Flush()
		case evt := <-ch:
			payload, err := json.Marshal(evt)
			if err != nil {
				continue
			}
			if _, err := fmt.Fprintf(w, "event: analytics\ndata: %s\n\n", payload); err != nil {
				return
			}
			flusher.Flush()
		}
	}
}

// ensure chi import used for URL params in future analytics sub-routes.
var _ = chi.URLParam
