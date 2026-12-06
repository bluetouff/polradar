package main

import (
	"regexp"
	"strings"
	"time"
)

type radarDateKind uint8

const (
	radarNoDate radarDateKind = iota
	radarArchiveDate
	radarSurveyDate
	radarUnclearDate
	radarFutureDate
)

type radarDateRequest struct {
	kind   radarDateKind
	cutoff time.Time
	label  string
}

var (
	radarDayWords = regexp.MustCompile(`\b` + answerAsOfCalendar + `\b`)
	radarDaySlash = regexp.MustCompile(`\b[0-9]{1,2}/[0-9]{1,2}(?:/[0-9]+)?\b`)
	radarYear     = regexp.MustCompile(`(?:^|/)[0-9]{4}$`)
	// Keep invalid or incomplete instants out of calendar-day matching. A
	// malformed time must never extend the cutoff to the end of that day.
	radarInstantToken = regexp.MustCompile(`\b[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}[Tt][^[:space:]\x{00a0}\x{202f}«»"'?!,;()]*`)
	radarInstant      = regexp.MustCompile(`^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,9})?(?:Z|[+-](?:[01][0-9]|2[0-3]):[0-5][0-9])$`)
	radarCutoffMarker = regexp.MustCompile(`\b(au|en date du|a la date du|jusqu au|avant le) (?:` + answerAsOfCalendar + `|datefrancaise|instantradar|[0-9]{4})\b`)
)

func radarParseInstant(raw string) time.Time {
	raw = strings.ToUpper(strings.TrimSuffix(raw, "."))
	if !radarInstant.MatchString(raw) || strings.HasPrefix(raw, "0000-") {
		return time.Time{}
	}
	at, _ := time.Parse(time.RFC3339Nano, raw)
	return at
}

func radarRequestedDate(question, route string, zone *time.Location, now time.Time) radarDateRequest {
	now = now.In(zone)
	today := now.Format(time.DateOnly)
	instants := radarInstantToken.FindAllString(question, -1)
	withoutInstants := radarInstantToken.ReplaceAllString(question, " instantradar ")
	slashDays := radarDaySlash.FindAllString(withoutInstants, -1)
	text := normalize(radarDaySlash.ReplaceAllString(withoutInstants, " datefrancaise "))
	wordDays := radarDayWords.FindAllString(text, -1)
	markers := radarCutoffMarker.FindAllStringSubmatch(text, -1)
	relative := answerHas(text, "aujourd hui", "a ce jour")
	explicitCutoff := len(markers) > 0 || relative || len(instants) > 0 ||
		answerHas(text, "etait disponible", "etaient disponibles", "a l epoque", "affichait", "connues", "connus")

	if route == "chronologie" && !explicitCutoff {
		// Calendar dates can identify an event or its announcement on the
		// timeline. Only retrospective requests choose a Radar edition.
		return radarDateRequest{}
	}
	count := len(instants) + len(slashDays) + len(wordDays)
	if relative {
		if count > 0 {
			return radarDateRequest{kind: radarUnclearDate}
		}
		return radarDateRequest{kind: radarArchiveDate, cutoff: now, label: "aujourd’hui · " + today}
	}
	if count != 1 {
		if explicitCutoff || count > 1 {
			return radarDateRequest{kind: radarUnclearDate}
		}
		return radarDateRequest{}
	}

	exclusive := len(markers) == 1 && markers[0][1] == "avant le"
	if len(instants) > 0 {
		at := radarParseInstant(instants[0])
		switch {
		case at.IsZero():
			return radarDateRequest{kind: radarUnclearDate}
		case at.After(now):
			return radarDateRequest{kind: radarFutureDate, label: instants[0]}
		case exclusive:
			return radarDateRequest{kind: radarArchiveDate, cutoff: at.Add(-time.Nanosecond), label: "avant " + instants[0]}
		default:
			return radarDateRequest{kind: radarArchiveDate, cutoff: at, label: instants[0]}
		}
	}

	var day time.Time
	if len(slashDays) > 0 {
		if radarYear.MatchString(slashDays[0]) {
			day, _ = time.ParseInLocation("2/1/2006", slashDays[0], zone)
		}
	} else if dates, ok := historyDates(wordDays[0]); ok {
		day, _ = time.ParseInLocation(time.DateOnly, dates[0], zone)
	}
	if day.IsZero() || day.Year() == 0 {
		return radarDateRequest{kind: radarUnclearDate}
	}
	date := day.Format(time.DateOnly)
	if date > today {
		return radarDateRequest{kind: radarFutureDate, label: date}
	}
	if !explicitCutoff && (route == "paire" || route == "preoccupations-programmes" &&
		answerHas(text, "enquete", "sondage", "etude")) {
		return radarDateRequest{kind: radarSurveyDate, label: date}
	}
	if exclusive {
		return radarDateRequest{kind: radarArchiveDate, cutoff: day.Add(-time.Nanosecond), label: "avant le " + date}
	}
	cutoff := day.AddDate(0, 0, 1).Add(-time.Nanosecond)
	if cutoff.After(now) {
		cutoff = now
	}
	return radarDateRequest{kind: radarArchiveDate, cutoff: cutoff, label: date}
}

func radarAvailability(row record) time.Time {
	seen := radarParseInstant(row.str("observedAt"))
	if seen.IsZero() {
		return time.Time{}
	}
	stamp := row.str("publishedAt")
	if stamp == "" {
		return seen
	}
	published := radarParseInstant(stamp)
	if published.After(seen) {
		return time.Time{}
	}
	return published
}

func radarArchiveAt(rows []record, cutoff time.Time, zone *time.Location) record {
	var selected record
	var latest time.Time
	day := cutoff.In(zone).Format(time.DateOnly)
	for _, row := range rows {
		if status := row.str("status"); status != "edition-verifiee" && status != "edition-retiree" {
			continue
		}
		available := radarAvailability(row)
		closed := row.str("asOf")
		if !available.IsZero() && dayOK(closed) && closed <= day && !available.After(cutoff) &&
			(available.After(latest) || available.Equal(latest) && row.str("id") < selected.str("id")) {
			selected, latest = row, available
		}
	}
	return selected
}
