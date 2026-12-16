package planning

import (
	"errors"
	"fmt"
	"strconv"
	"time"
)

// ShiftType represents the type of work shift
type ShiftType string

const (
	ShiftMATIN      ShiftType = "MATIN"
	ShiftAPRES_MIDI ShiftType = "APRES_MIDI"
	ShiftJOURNEE    ShiftType = "JOURNEE"
	ShiftREPOS_HEBDO  ShiftType = "REPOS_HEBDO"
	ShiftCONGE_ANNUEL ShiftType = "CONGE_ANNUEL"
	ShiftABSENCE_JUSTIFIEE ShiftType = "ABSENCE_JUSTIFIEE"
	ShiftABSENCE_INJUSTIFIEE ShiftType = "ABSENCE_INJUSTIFIEE"
	ShiftCONGE_COMPENSATEUR ShiftType = "REPOS_COMPENSATEUR"
	ShiftPERMISSION_EXCEPTIONNELLE ShiftType = "PERMISSION_EXCEPTIONNELLE"
	ShiftMALADIE ShiftType = "MALADIE"
)

// AttendanceState represents the attendance state
type AttendanceState string

const (
	AttendancePLANIFIE AttendanceState = "PLANIFIE"
	AttendancePRESENT  AttendanceState = "PRESENT"
	AttendanceEN_RETARD  AttendanceState = "EN_RETARD"
	AttendanceCONGE     AttendanceState = "CONGE"
	AttendanceABSENT    AttendanceState = "ABSENT"
)

// IsValidISODate validates that a string is a valid ISO date (YYYY-MM-DD)
func IsValidISODate(value string) bool {
	if value == "" {
		return false
	}
	if len(value) != 10 {
		return false
	}
	if value[4] != '-' || value[7] != '-' {
		return false
	}
	// Check that all other characters are digits
	for i, c := range value {
		if i == 4 || i == 7 {
			continue
		}
		if c < '0' || c > '9' {
			return false
		}
	}
	// Validate the date
	parsed, err := time.Parse("2006-01-02", value)
	if err != nil {
		return false
	}
	return parsed.Format("2006-01-02") == value
}

// getMondayISO returns the Monday ISO date for a given date
func getMondayISO(dateInput time.Time) string {
	day := dateInput.UTC().Weekday()
	// 0=Sun..6=Sat, so we need: diffToMonday = day == 0 ? -6 : 1 - day
	diffToMonday := 1 - int(day)
	if day == time.Sunday {
		diffToMonday = -6
	}
	monday := dateInput.UTC().AddDate(0, 0, diffToMonday)
	return monday.Format("2006-01-02")
}

// AddDaysISO adds a number of days to an ISO date string
func AddDaysISO(baseISO string, days int) (string, error) {
	date, err := time.Parse("2006-01-02", baseISO)
	if err != nil {
		return "", fmt.Errorf("date invalide: %w", err)
	}
	newDate := date.AddDate(0, 0, days)
	return newDate.Format("2006-01-02"), nil
}

// BuildWeekDates builds the dates for a week starting from a Monday
func BuildWeekDates(weekStartISO string) ([]map[string]string, error) {
	monday, err := time.Parse("2006-01-02", weekStartISO)
	if err != nil {
		return nil, fmt.Errorf("date de lundi invalide: %w", err)
	}

	shortDays := []string{"Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"}
	var result []map[string]string

	for i := 0; i < 7; i++ {
		date := monday.AddDate(0, 0, i)
		dayIndex := i
		shortDay := shortDays[i]
		dayNumber := strconv.Itoa(date.Day())

		result = append(result, map[string]string{
			"dayIndex":      strconv.Itoa(dayIndex),
			"dateISO":       date.Format("2006-01-02"),
			"shortDay":      shortDay,
			"dayNumber":     dayNumber,
		})
	}

	return result, nil
}

// GetShiftDefaultWindow returns the default window for a shift type
func GetShiftDefaultWindow(shiftType ShiftType) (startTime string, endTime string, defaultAttendance AttendanceState) {
	switch shiftType {
	case ShiftMATIN:
		return "07:00", "14:30", AttendancePLANIFIE
	case ShiftAPRES_MIDI:
		return "13:30", "21:00", AttendancePLANIFIE
	case ShiftJOURNEE:
		return "08:00", "18:00", AttendancePLANIFIE
	case ShiftREPOS_HEBDO, ShiftCONGE_ANNUEL:
		return "00:00", "00:00", AttendanceCONGE
	case ShiftABSENCE_JUSTIFIEE, ShiftABSENCE_INJUSTIFIEE:
		return "00:00", "00:00", AttendanceABSENT
	default:
		return "00:00", "00:00", AttendanceABSENT
	}
}

// LeaveTypeToShiftType converts a leave type to a shift type
func LeaveTypeToShiftType(leaveType string) (ShiftType, error) {
	switch leaveType {
	case "CONGE_ANNUEL":
		return ShiftCONGE_ANNUEL, nil
	case "REPOS_COMPENSATEUR":
		return ShiftREPOS_HEBDO, nil
	case "PERMISSION_EXCEPTIONNELLE", "MALADIE":
		return ShiftABSENCE_JUSTIFIEE, nil
	default:
		return "", errors.New("type de congé invalide: " + leaveType)
	}
}