package sms

import (
	"regexp"
	"strings"
)

var carrierMap = map[string]string{
	"07": "Orange CI",
	"05": "MTN CI",
	"01": "Moov Africa CI",
}

// DetectIvorianCarrier validates and classifies Côte d'Ivoire mobile/fixed MSISDN
func DetectIvorianCarrier(rawPhone string) CarrierDetectionResult {
	trimmed := strings.TrimSpace(rawPhone)
	digitsOnly := regexp.MustCompile(`\D`).ReplaceAllString(trimmed, "")

	localDigits := digitsOnly
	if strings.HasPrefix(trimmed, "+") && !strings.HasPrefix(trimmed, "+225") {
		return CarrierDetectionResult{
			Valid:       false,
			NormalizedPhone: rawPhone,
			CarrierLabel: "Numéro invalide",
			ErrorReason: "Seuls les numéros mobiles Côte d'Ivoire (+225) sont acceptés.",
		}
	}
	if strings.HasPrefix(localDigits, "00225") {
		localDigits = localDigits[5:]
	} else if strings.HasPrefix(localDigits, "225") && len(localDigits) == 13 {
		localDigits = localDigits[3:]
	}

	if len(localDigits) != 10 {
		return CarrierDetectionResult{
			Valid:       false,
			NormalizedPhone: rawPhone,
			CarrierLabel: "Numéro invalide",
			ErrorReason: "Numéro Côte d'Ivoire incomplet (10 chiffres attendus après +225).",
		}
	}

	prefix := localDigits[:2]
	carrierLabel, ok := carrierMap[prefix]
	if !ok {
		return CarrierDetectionResult{
			Valid:       false,
			NormalizedPhone: rawPhone,
			CarrierLabel: "Numéro invalide",
			ErrorReason: "Numéro mobile CI invalide : préfixes 01, 05 ou 07 attendus.",
		}
	}

	// Format pairs
	pairs := strings.Join(strings.Split(localDigits, ""), " ")
	pairs = strings.ReplaceAll(pairs, " ", "")

	return CarrierDetectionResult{
		Valid:       true,
		NormalizedPhone: "+225 " + pairs,
		CarrierLabel: carrierLabel,
	}
}

// CarrierDetectionResult represents the result of carrier detection
type CarrierDetectionResult struct {
	Valid       bool
	NormalizedPhone string
	CarrierLabel string
	ErrorReason string
}