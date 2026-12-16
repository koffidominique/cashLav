package domain

import "testing"

func TestCommissionRateContract(t *testing.T) {
	tests := []struct {
		name         string
		storedRate   float64
		amount       int
		wantPercent  float64
		wantAmount   int
		wantError    bool
	}{
		{name: "fractional legacy rate", storedRate: 0.30, amount: 10000, wantPercent: 30, wantAmount: 3000},
		{name: "legacy whole percent", storedRate: 30, amount: 10000, wantPercent: 30, wantAmount: 3000},
		{name: "one percent legacy value", storedRate: 1, amount: 10000, wantPercent: 1, wantAmount: 100},
		{name: "above configured maximum", storedRate: 81, amount: 10000, wantError: true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := CommissionRatePercent(tt.storedRate); got != tt.wantPercent {
				t.Fatalf("displayed percent = %v, want %v", got, tt.wantPercent)
			}
			got, err := CommissionForAmount(tt.amount, tt.storedRate)
			if tt.wantError {
				if err == nil {
					t.Fatal("expected invalid stored rate to fail")
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if got != tt.wantAmount {
				t.Fatalf("commission = %d, want %d", got, tt.wantAmount)
			}
		})
	}
}

func TestCommissionRateFromPercent(t *testing.T) {
	got, err := CommissionRateFromPercent(30)
	if err != nil || got != 0.30 {
		t.Fatalf("converted rate = %v, error = %v; want 0.30", got, err)
	}
	if _, err = CommissionRateFromPercent(81); err == nil {
		t.Fatal("rate above the UI limit should fail")
	}
}
