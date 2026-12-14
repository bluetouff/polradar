package main

import (
	"regexp"
	"slices"
	"strings"
	"time"
)

type documentaryDays struct {
	first, last string
}

func closedDocumentaryDays(first, last string) (documentaryDays, bool) {
	if !dayOK(first) || !dayOK(last) || first > last {
		return documentaryDays{}, false
	}
	return documentaryDays{first, last}, true
}

func (days documentaryDays) contains(date string) bool {
	return date >= days.first && date <= days.last
}

func (days documentaryDays) overlaps(other documentaryDays) bool {
	return days.first <= other.last && other.first <= days.last
}

func documentedFactDays(text string) (documentaryDays, bool) {
	for _, separator := range []string{" – ", " — ", " au ", "/"} {
		if first, last, found := strings.Cut(text, separator); found {
			return closedDocumentaryDays(strings.TrimPrefix(first, "du "), last)
		}
	}
	// An annual or quarterly aggregate does not describe any one day.
	return closedDocumentaryDays(text, text)
}

func calendarPeriodDays(period string) (documentaryDays, bool) {
	if days, ok := documentedFactDays(period); ok {
		return days, true
	}
	value, layout, months := period, "2006-01", 1
	switch {
	case len(period) == 4:
		layout, months = "2006", 12
	case len(period) == 7 && period[4:6] == "-Q" && period[6] >= '1' && period[6] <= '4':
		value, months = period[:5]+[4]string{"01", "04", "07", "10"}[period[6]-'1'], 3
	}
	first, err := time.Parse(layout, value)
	if err != nil {
		return documentaryDays{}, false
	}
	return closedDocumentaryDays(first.Format(time.DateOnly), first.AddDate(0, months, -1).Format(time.DateOnly))
}

type pollDateRole uint8

const (
	pollDateUnqualified pollDateRole = iota
	pollDateFieldwork
	pollDatePublication
)

type pollDateConstraint struct {
	date string
	role pollDateRole
}

var documentaryMonth = regexp.MustCompile(`\b(` + strings.Join(answerMonths, "|") + `) ([12][0-9]{3})\b`)
var documentaryDayMention = regexp.MustCompile(`\b(?:[0-9]{4} [0-9]{2} [0-9]{2}|[0-9]{1,2}(?:er)? (?:` + strings.Join(answerMonths, "|") + `) [0-9]{4})\b`)

var (
	pollDatedPublication = regexp.MustCompile(`\b(?:publiee?s?|diffusee?s?|publication|diffusion)(?: le| du| en date du)? $`)
	pollDatedFieldwork   = regexp.MustCompile(`\b(?:terrain|realisee?s?|menee?s?|interrogee?s?)(?: le| du| en date du)? $`)
	explicitQuarter      = regexp.MustCompile(`(?i)\b[0-9]{4}-Q[0-9]+\b`)
	lawValidityYear      = regexp.MustCompile(`\b(?:en|avant|apres|depuis|jusqu en) [0-9]{4}\b`)
	economicYearPair     = regexp.MustCompile(`\b([0-9]{4}) (?:et|ou|a|au) ([0-9]{4})\b`)
)

func asksDatedLawValidity(topic string) bool {
	return documentaryDayMention.MatchString(topic) || lawValidityYear.MatchString(topic) ||
		answerHas(topic, "a cette date", "a l epoque")
}

func documentaryDayValue(normalized string) string {
	if answerISOWords.MatchString(normalized) {
		date := strings.ReplaceAll(normalized, " ", "-")
		if dayOK(date) {
			return date
		}
	} else if dates := answerDates(normalized); len(dates) == 1 {
		return dates[0]
	}
	return ""
}

func pollDateConstraints(question string, defaultRole pollDateRole) ([]pollDateConstraint, bool) {
	text := normalize(question)
	var constraints []pollDateConstraint
	for _, match := range documentaryDayMention.FindAllStringIndex(text, -1) {
		date := documentaryDayValue(text[match[0]:match[1]])
		if date == "" {
			return nil, false
		}
		role := defaultRole
		switch prefix := text[:match[0]]; {
		case pollDatedPublication.MatchString(prefix):
			role = pollDatePublication
		case pollDatedFieldwork.MatchString(prefix):
			role = pollDateFieldwork
		}
		constraint := pollDateConstraint{date, role}
		if !slices.Contains(constraints, constraint) {
			constraints = append(constraints, constraint)
		}
	}
	return constraints, true
}

func pollFieldworkDays(row record) (documentaryDays, bool) {
	first, last := row.str("fieldworkStart"), row.str("fieldworkEnd")
	if first == "" {
		first = last
	} else if last == "" {
		last = first
	}
	return closedDocumentaryDays(first, last)
}

func (constraint pollDateConstraint) matches(row record) bool {
	days, ok := pollFieldworkDays(row)
	return constraint.matchesPeriod(row.str("published"), days, ok)
}

func (constraint pollDateConstraint) matchesPeriod(publication string, fieldwork documentaryDays, validFieldwork bool) bool {
	if !dayOK(constraint.date) {
		return false
	}
	if constraint.role != pollDateFieldwork && publication == constraint.date {
		return true
	}
	return constraint.role != pollDatePublication && validFieldwork && fieldwork.contains(constraint.date)
}

func pollPeriodMatches(row record, period string, terrain bool) bool {
	requested, ok := calendarPeriodDays(period)
	if !ok {
		return false
	}
	if !terrain {
		date := row.str("published")
		return dayOK(date) && requested.contains(date)
	}
	fieldwork, ok := pollFieldworkDays(row)
	return ok && fieldwork.overlaps(requested)
}

func economicObservationPeriod(question string) (string, bool) {
	text := normalize(question)
	var periods []string
	add := func(period string) {
		if !slices.Contains(periods, period) {
			periods = append(periods, period)
		}
	}
	for _, match := range documentaryDayMention.FindAllString(text, -1) {
		date := documentaryDayValue(match)
		if date == "" {
			return "", false
		}
		add(date)
	}
	withoutDays := answerISODate.ReplaceAllString(question, " ")
	for _, match := range explicitQuarter.FindAllString(withoutDays, -1) {
		add(strings.ToUpper(match))
	}
	for _, match := range answerMonthPeriod.FindAllString(withoutDays, -1) {
		add(match)
	}
	text = documentaryDayMention.ReplaceAllString(text, " ")
	for _, match := range answerNamedQuarter.FindAllString(text, -1) {
		add(economyPeriod(match))
	}
	for _, match := range answerPeriodInText.FindAllStringSubmatch(text, -1) {
		if match[1] != "" || slices.Contains(answerMonths, match[3]) {
			add(economyPeriod(match[0]))
		}
	}
	if len(periods) > 1 || economicYearPair.MatchString(text) {
		return "", false
	}
	period := economyPeriod(question)
	if len(periods) == 1 {
		period = periods[0]
	}
	_, valid := calendarPeriodDays(period)
	return period, period == "" || valid
}
