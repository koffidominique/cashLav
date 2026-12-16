package handlers

import "testing"

func TestStationCodeFromNameIsBoundedAndSafeForShortNames(t *testing.T) {
	tests := []struct {
		name string
		want string
	}{
		{name: "X", want: "X"},
		{name: "Cocody", want: "COCODY"},
		{name: "Marcory Station", want: "MARCORYS"},
		{name: "洗車場", want: "STATION"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := stationCodeFromName(test.name); got != test.want {
				t.Fatalf("stationCodeFromName(%q) = %q, want %q", test.name, got, test.want)
			}
		})
	}
}
