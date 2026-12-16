package handlers

import (
	"context"
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/ivoirewash/erp-backend/internal/auth"
	"github.com/ivoirewash/erp-backend/internal/service"
)

type ERPHandler struct {
	svc *service.CarWashService
}

func NewERPHandler(svc *service.CarWashService) *ERPHandler {
	return &ERPHandler{svc: svc}
}

func (h *ERPHandler) RegisterRoutes(r chi.Router) {
	r.Post("/api/tickets", h.CreateTicket)
	r.Post("/api/tickets/{id}/checkout-cash", h.CheckoutCash)
}

func legacyScope(w http.ResponseWriter, r *http.Request) bool {
	id, ok := auth.FromContext(r.Context())
	if !ok {
		http.Error(w, "Authentification requise", 401)
		return false
	}
	tenant, station, err := id.Scope(r.Header.Get("X-Tenant-Id"), r.Header.Get("X-Station-Id"))
	if err != nil {
		http.Error(w, err.Error(), 403)
		return false
	}
	id.TenantID = tenant
	id.StationID = station
	*r = *r.WithContext(context.WithValue(r.Context(), auth.ScopeKey{}, id))
	return true
}
func (h *ERPHandler) CreateTicket(w http.ResponseWriter, r *http.Request) {
	if !legacyScope(w, r) {
		return
	}
	var in service.CreateTicketInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "payload JSON invalide", http.StatusBadRequest)
		return
	}
	ticket, err := h.svc.CreateTicket(r.Context(), in)
	if err != nil {
		http.Error(w, err.Error(), http.StatusUnprocessableEntity)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(ticket)
}

func (h *ERPHandler) CheckoutCash(w http.ResponseWriter, r *http.Request) {
	if !legacyScope(w, r) {
		return
	}
	ticketID := chi.URLParam(r, "id")
	var body struct {
		CashReceivedFCFA int `json:"cash_received_fcfa"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		http.Error(w, "payload JSON invalide", http.StatusBadRequest)
		return
	}
	ticket, err := h.svc.CheckoutCash(r.Context(), ticketID, body.CashReceivedFCFA)
	if err != nil {
		http.Error(w, err.Error(), http.StatusUnprocessableEntity)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(ticket)
}
