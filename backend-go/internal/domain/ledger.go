package domain

import (
	"errors"
	"time"
)

type LedgerEntryType string

const (
	LedgerOpeningFloat LedgerEntryType = "OPENING_FLOAT"
	LedgerPaymentIn    LedgerEntryType = "PAYMENT_IN"
	LedgerExpenseOut   LedgerEntryType = "EXPENSE_OUT"
	LedgerRefundOut    LedgerEntryType = "REFUND_OUT"
	LedgerCompensation LedgerEntryType = "COMPENSATION_ADJUSTMENT"
)

var (
	ErrDuplicateIdempotency = errors.New("requete deja traitee (cle d'idempotence)")
	ErrRefundExceedsPaid    = errors.New("le remboursement depasse le montant net encaisse")
	ErrTenantSuspended      = errors.New("entreprise suspendue : operations bloquees")
	ErrEntitlementExceeded  = errors.New("limite de l'abonnement atteinte")
)

type CashLedgerEntry struct {
	ID                 string          `json:"id"`
	TenantID           string          `json:"tenant_id"`
	StationID          string          `json:"station_id"`
	SessionID          string          `json:"session_id"`
	TicketID           string          `json:"ticket_id,omitempty"`
	EntryType          LedgerEntryType `json:"entry_type"`
	Direction          string          `json:"direction"` // IN | OUT
	AmountFCFA         int64           `json:"amount_fcfa"`
	CashReceivedFCFA   int64           `json:"cash_received_fcfa"`
	ChangeReturnedFCFA int64           `json:"change_returned_fcfa"`
	Reason             string          `json:"reason"`
	ParentEntryID      string          `json:"parent_entry_id,omitempty"`
	IdempotencyKey     string          `json:"idempotency_key"`
	OperatorName       string          `json:"operator_name"`
	CreatedAt          time.Time       `json:"created_at"`
}

type PlanEntitlements struct {
	MaxStations               int   `json:"max_stations"`
	MaxUsers                  int   `json:"max_users"`
	AllowCrossStationReport   bool  `json:"allow_cross_station_report"`
	AllowInventoryModule      bool  `json:"allow_inventory_module"`
	AllowLoyaltyCRM           bool  `json:"allow_loyalty_crm"`
	AllowCompensatingRefunds  bool  `json:"allow_compensating_refunds"`
}

// ComputeSessionBalance recalculates cash drawer balance purely from immutable ledger entries.
func ComputeSessionBalance(entries []CashLedgerEntry, sessionID string) (opening, cashIn, cashOut, refunds, theoretical int64) {
	for _, e := range entries {
		if e.SessionID != sessionID {
			continue
		}
		switch e.EntryType {
		case LedgerOpeningFloat:
			opening += e.AmountFCFA
		case LedgerPaymentIn:
			cashIn += e.AmountFCFA
		case LedgerExpenseOut:
			cashOut += e.AmountFCFA
		case LedgerRefundOut:
			refunds += e.AmountFCFA
		case LedgerCompensation:
			if e.Direction == "IN" {
				cashIn += e.AmountFCFA
			} else {
				cashOut += e.AmountFCFA
			}
		}
	}
	theoretical = opening + cashIn - cashOut - refunds
	return
}

// ValidateRefundAmount ensures compensating refunds never exceed remaining refundable balance.
func ValidateRefundAmount(entries []CashLedgerEntry, parentEntryID string, requestedAmount int64) error {
	if requestedAmount <= 0 {
		return errors.New("le montant du remboursement doit etre positif")
	}
	var originalPaid int64
	var alreadyRefunded int64
	for _, e := range entries {
		if e.ID == parentEntryID && e.EntryType == LedgerPaymentIn {
			originalPaid = e.AmountFCFA
		}
		if e.ParentEntryID == parentEntryID && e.EntryType == LedgerRefundOut {
			alreadyRefunded += e.AmountFCFA
		}
	}
	if originalPaid == 0 {
		return errors.New("paiement d'origine introuvable")
	}
	if alreadyRefunded+requestedAmount > originalPaid {
		return ErrRefundExceedsPaid
	}
	return nil
}

func CanCreateStation(ent PlanEntitlements, currentStations int) error {
	if ent.MaxStations > 0 && currentStations >= ent.MaxStations {
		return ErrEntitlementExceeded
	}
	return nil
}
