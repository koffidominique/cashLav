package domain

import (
	"errors"
	"math"
)

const MaxWasherCommissionPercent = 80

// CommissionRateFromPercent converts the API's whole-percent contract into the
// fractional representation stored in PostgreSQL (30% -> 0.30).
func CommissionRateFromPercent(percent float64) (float64, error) {
	if math.IsNaN(percent) || math.IsInf(percent, 0) || percent < 0 || percent > MaxWasherCommissionPercent {
		return 0, errors.New("taux de commission invalide")
	}
	return percent / 100, nil
}

// NormalizeStoredCommissionRate accepts the historical fraction (0.30) and the
// percentage values written by older API versions (30), then returns a fraction.
func NormalizeStoredCommissionRate(rate float64) (float64, error) {
	if math.IsNaN(rate) || math.IsInf(rate, 0) || rate < 0 {
		return 0, errors.New("taux de commission invalide")
	}
	if rate >= 1 {
		if rate > 100 {
			return 0, errors.New("taux de commission hors limites")
		}
		rate /= 100
	}
	if rate > float64(MaxWasherCommissionPercent)/100 {
		return 0, errors.New("taux de commission hors limites")
	}
	return rate, nil
}

// CommissionRatePercent converts the persisted fraction (or a legacy whole
// percentage) to the integer-percent DTO consumed by the frontend.
func CommissionRatePercent(rate float64) float64 {
	normalized, err := NormalizeStoredCommissionRate(rate)
	if err != nil {
		return 0
	}
	return normalized * 100
}

func CommissionForAmount(amount int, storedRate float64) (int, error) {
	rate, err := NormalizeStoredCommissionRate(storedRate)
	if err != nil {
		return 0, err
	}
	return int(math.Round(float64(amount) * rate)), nil
}
