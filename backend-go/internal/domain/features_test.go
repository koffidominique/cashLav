package domain

import "testing"

func TestIvorianPhoneAndSMSRendering(t *testing.T) {
	for _, v := range []struct{ phone, carrier string }{{"+225 07 01 02 03 04", "Orange CI"}, {"00225 05 01 02 03 04", "MTN CI"}, {"0101020304", "Moov Africa CI"}} {
		normalized, carrier, ok := NormalizeIvorianPhone(v.phone)
		if !ok || carrier != v.carrier || len(normalized) != 19 {
			t.Fatalf("%s: %s %s %t", v.phone, normalized, carrier, ok)
		}
	}
	for _, phone := range []string{"+33123456789", "+225 27 01 02 03 04", "+225"} {
		if _, _, ok := NormalizeIvorianPhone(phone); ok {
			t.Fatalf("invalid phone accepted: %s", phone)
		}
	}
	if got := FormatFCFA(5000); got != "5 000 FCFA" {
		t.Fatal(got)
	}
	if got := RenderSMS("{client} {plaque}", map[string]string{"client": "Awa", "plaque": "AA-1"}); got != "Awa AA-1" {
		t.Fatal(got)
	}
}
func TestPlanningDatesAndTransitions(t *testing.T) {
	if ValidDate("2026-02-30") || !ValidDate("2026-12-16") {
		t.Fatal("date validation")
	}
	monday, err := Monday("2026-12-20")
	if err != nil || monday.Format("2006-01-02") != "2026-12-14" {
		t.Fatal(monday, err)
	}
	if !CanTransition(StatusWashing, StatusDrying) || !CanTransition(StatusDrying, StatusReadyToPay) || !CanTransition(StatusWashing, StatusReadyToPay) || CanTransition(StatusPaidCash, StatusWashing) {
		t.Fatal("transition")
	}
	if _, _, attendance, ok := ShiftWindow(LeaveShift("MALADIE")); !ok || attendance != "ABSENT" {
		t.Fatal("leave shift")
	}
}
