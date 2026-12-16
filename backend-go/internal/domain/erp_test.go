package domain

import (
	"testing"
	"time"
)

func TestComputeSessionBalance_ImmutableLedger(t *testing.T) {
	entries := []CashLedgerEntry{
		{ID: "e1", SessionID: "s1", EntryType: LedgerOpeningFloat, Direction: "IN", AmountFCFA: 25000, CreatedAt: time.Now()},
		{ID: "e2", SessionID: "s1", EntryType: LedgerPaymentIn, Direction: "IN", AmountFCFA: 10000, CreatedAt: time.Now()},
		{ID: "e3", SessionID: "s1", EntryType: LedgerExpenseOut, Direction: "OUT", AmountFCFA: 3500, CreatedAt: time.Now()},
		{ID: "e4", SessionID: "s1", EntryType: LedgerRefundOut, Direction: "OUT", AmountFCFA: 2000, ParentEntryID: "e2", CreatedAt: time.Now()},
	}

	opening, in, out, refunds, theo := ComputeSessionBalance(entries, "s1")
	if opening != 25000 || in != 10000 || out != 3500 || refunds != 2000 || theo != 29500 {
		t.Fatalf("solde inattendu: opening=%d in=%d out=%d refunds=%d theo=%d", opening, in, out, refunds, theo)
	}
}

func TestValidateRefundAmount_PreventsOverRefund(t *testing.T) {
	entries := []CashLedgerEntry{
		{ID: "pay-1", EntryType: LedgerPaymentIn, Direction: "IN", AmountFCFA: 5000},
		{ID: "ref-1", EntryType: LedgerRefundOut, Direction: "OUT", AmountFCFA: 3000, ParentEntryID: "pay-1"},
	}

	if err := ValidateRefundAmount(entries, "pay-1", 2000); err != nil {
		t.Fatalf("remboursement partiel valide rejete: %v", err)
	}
	if err := ValidateRefundAmount(entries, "pay-1", 2500); err != ErrRefundExceedsPaid {
		t.Fatalf("attendu ErrRefundExceedsPaid, obtenu: %v", err)
	}
}

func TestCanCreateStation_Entitlements(t *testing.T) {
	starter := PlanEntitlements{MaxStations: 1}
	if err := CanCreateStation(starter, 1); err != ErrEntitlementExceeded {
		t.Fatalf("limite station Starter non appliquee")
	}
	enterprise := PlanEntitlements{MaxStations: 10}
	if err := CanCreateStation(enterprise, 5); err != nil {
		t.Fatalf("station autorisee rejetee: %v", err)
	}
}
