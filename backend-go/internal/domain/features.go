package domain

import (
	"fmt"
	"regexp"
	"strings"
	"time"
)

const DefaultSMSTemplate = "Bonjour {client}, votre véhicule {modele} ({plaque}) est prêt à la station {station}. Ticket {ticket} · Total : {montant}. Merci de votre confiance !"

var mobile = regexp.MustCompile(`^(01|05|07)[0-9]{8}$`)
var datePattern = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
var timePattern = regexp.MustCompile(`^([01][0-9]|2[0-3]):[0-5][0-9]$`)

func NormalizeIvorianPhone(raw string) (string, string, bool) {
	trim := strings.TrimSpace(raw)
	if trim == "" {
		return raw, "Numéro invalide", false
	}
	if strings.HasPrefix(trim, "+") && !strings.HasPrefix(trim, "+225") {
		return raw, "Numéro invalide", false
	}
	digits := regexp.MustCompile(`[^0-9]`).ReplaceAllString(trim, "")
	if strings.HasPrefix(digits, "00225") {
		digits = strings.TrimPrefix(digits, "00225")
	} else if strings.HasPrefix(digits, "225") && len(digits) == 13 {
		digits = strings.TrimPrefix(digits, "225")
	}
	if len(digits) != 10 || !mobile.MatchString(digits) {
		return raw, "Numéro invalide", false
	}
	carrier := map[string]string{"07": "Orange CI", "05": "MTN CI", "01": "Moov Africa CI"}[digits[:2]]
	return "+225 " + digits[:2] + " " + digits[2:4] + " " + digits[4:6] + " " + digits[6:8] + " " + digits[8:], carrier, true
}
func FormatFCFA(n int) string {
	s := fmt.Sprint(n)
	var out []byte
	for i := len(s) - 1; i >= 0; i-- {
		if i < len(s)-1 && (len(s)-1-i)%3 == 0 {
			out = append(out, ' ')
		}
		out = append(out, s[i])
	}
	for i, j := 0, len(out)-1; i < j; i, j = i+1, j-1 {
		out[i], out[j] = out[j], out[i]
	}
	return string(out) + " FCFA"
}
func RenderSMS(template string, values map[string]string) string {
	if strings.TrimSpace(template) == "" {
		template = DefaultSMSTemplate
	}
	pairs := []string{}
	for k, v := range values {
		pairs = append(pairs, "{"+k+"}", v)
	}
	return strings.NewReplacer(pairs...).Replace(template)
}
func ValidDate(s string) bool {
	if !datePattern.MatchString(s) {
		return false
	}
	d, err := time.Parse("2006-01-02", s)
	return err == nil && d.Format("2006-01-02") == s
}
func ValidTime(s string) bool { return timePattern.MatchString(s) }
func Monday(s string) (time.Time, error) {
	d, err := time.Parse("2006-01-02", s)
	if err != nil {
		return time.Time{}, err
	}
	day := int(d.Weekday())
	if day == 0 {
		day = 7
	}
	return d.AddDate(0, 0, 1-day), nil
}
func ShiftWindow(st string) (string, string, string, bool) {
	switch st {
	case "MATIN":
		return "07:00", "14:30", "PLANIFIE", true
	case "APRES_MIDI":
		return "13:30", "21:00", "PLANIFIE", true
	case "JOURNEE":
		return "08:00", "18:00", "PLANIFIE", true
	case "REPOS_HEBDO", "CONGE_ANNUEL":
		return "00:00", "00:00", "CONGE", true
	case "ABSENCE_JUSTIFIEE", "ABSENCE_INJUSTIFIEE":
		return "00:00", "00:00", "ABSENT", true
	}
	return "", "", "", false
}
func ValidAttendance(s string) bool {
	switch s {
	case "PLANIFIE", "PRESENT", "EN_RETARD", "ABSENT", "CONGE":
		return true
	}
	return false
}
func LeaveShift(s string) string {
	switch s {
	case "CONGE_ANNUEL":
		return "CONGE_ANNUEL"
	case "REPOS_COMPENSATEUR":
		return "REPOS_HEBDO"
	case "PERMISSION_EXCEPTIONNELLE", "MALADIE":
		return "ABSENCE_JUSTIFIEE"
	}
	return ""
}
func ValidProvider(s string) bool {
	switch s {
	case "ORANGE_CI_SMS", "MTN_CI_SMS", "MOOV_CI_SMS", "LAFRICAINEMOBILE_CI":
		return true
	}
	return false
}
