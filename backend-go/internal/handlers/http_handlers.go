package handlers

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"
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

func (h *ERPHandler) CreateTicket(w http.ResponseWriter, r *http.Request) {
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
