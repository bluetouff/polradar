package main

import (
	"math"
	"regexp"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

type scenarioQuantityState uint8

const (
	scenarioQuantityAbsent scenarioQuantityState = iota
	scenarioQuantityValid
	scenarioQuantityAmbiguous
	scenarioQuantityInvalid
	scenarioQuantityOutside
)

type scenarioQuantityResult struct {
	state scenarioQuantityState
	value int64
}

func (r scenarioQuantityResult) valuePtr() *int64 {
	if r.state != scenarioQuantityValid {
		return nil
	}
	return &r.value
}

var (
	scenarioKVA     = regexp.MustCompile(`(?i)kva\b`)
	scenarioKWh     = regexp.MustCompile(`(?i)kwh\b`)
	scenarioPercent = regexp.MustCompile(`(?i)%|pour[\p{Zs}]+cent\b`)
	scenarioGross   = regexp.MustCompile(`(?i)(?:€|euros?\b)[\p{Zs}]*bruts?\b`)
	scenarioEuro    = regexp.MustCompile(`(?i)€|euros?\b`)
	// Match the complete token, so punctuation cannot restart a failed amount.
	economicQuantityPattern  = regexp.MustCompile(`^([+−-]?)([0-9]+|[0-9]{1,3}(?:[ \x{00a0}\x{202f}][0-9]{3})+)(?:[,.]([0-9]+))?$`)
	scenarioCurrencySpace    = strings.NewReplacer(" ", "", "\u00a0", "", "\u202f", "")
	scenarioQuantityChoice   = regexp.MustCompile(`(?i)\pN[\p{Zs}]*(?:[àa]|ou|et)[\p{Zs}]*$`)
	scenarioQuantityExponent = regexp.MustCompile(`(?i)\pNe$`)
	scenarioCentimeAmount    = regexp.MustCompile(`(?i)^[\p{Zs}]*(?:et[\p{Zs}]+)?([\pN\pP\pS\p{Cf}\p{Zs}]+?)centimes?\b`)
	scenarioOtherEnergyUnit  = regexp.MustCompile(`(?i)(?:[mg]?wh|[kmg]?w|m?va)\b`)
	scenarioOtherMoneyUnit   = regexp.MustCompile(`(?i)(?:usd|gbp|chf|cad|dollars?|livres?|francs?)\b|[$£¥]`)
	scenarioOtherMoneyPrefix = regexp.MustCompile(`(?i)(?:\b(?:usd|gbp|chf|cad)\b|[$£¥])[\p{Zs}]*[+−-]?[0-9]`)
)

// Find the complete number-like token immediately before a supported unit.
// The scanner includes unsupported numeric punctuation; only validation can
// reject it. This prevents a second attempt from a suffix of the same token.
func scenarioNumberBefore(prefix string) (token, earlier string, attached bool) {
	prefix = strings.TrimRightFunc(prefix, unicode.IsSpace)
	start := len(prefix)
	for start > 0 {
		r, size := utf8.DecodeLastRuneInString(prefix[:start])
		if !unicode.IsNumber(r) && !unicode.IsSpace(r) && !unicode.Is(unicode.Cf, r) && !strings.ContainsRune(".,'’+−–—/_-", r) {
			break
		}
		start -= size
	}
	token, earlier = strings.TrimSpace(prefix[start:]), prefix[:start]
	if strings.IndexFunc(token, unicode.IsNumber) == -1 {
		return "", earlier, false
	}
	before, beforeSize := utf8.DecodeLastRuneInString(earlier)
	if unicode.IsLetter(before) && len(token) > 1 {
		r, _ := utf8.DecodeRuneInString(token[1:])
		if (token[0] == '.' || token[0] == ',') && unicode.IsSpace(r) {
			// A punctuation mark after a word, followed by space, is prose.
			return strings.TrimSpace(token[1:]), earlier, false
		}
	}
	rawStart, _ := utf8.DecodeRuneInString(prefix[start:])
	if unicode.IsSpace(rawStart) {
		return token, earlier, false
	}
	if unicode.IsPunct(before) || unicode.IsSymbol(before) {
		previous, _ := utf8.DecodeLastRuneInString(earlier[:len(earlier)-beforeSize])
		if unicode.IsNumber(previous) {
			return token, earlier, true
		}
	}
	return token, earlier, unicode.IsLetter(before)
}

func parseScenarioNumber(token string, cents bool) scenarioQuantityResult {
	match := economicQuantityPattern.FindStringSubmatch(token)
	if match == nil {
		return scenarioQuantityResult{state: scenarioQuantityInvalid}
	}
	sign, whole, decimals := match[1], match[2], match[3]
	if len(decimals) == 3 && len(whole) <= 3 {
		// 2.200 and 2,200 can mean a grouping or a decimal. Never guess.
		return scenarioQuantityResult{state: scenarioQuantityAmbiguous}
	}
	if len(decimals) > 2 || !cents && len(decimals) != 0 {
		return scenarioQuantityResult{state: scenarioQuantityInvalid}
	}
	value, err := strconv.ParseInt(scenarioCurrencySpace.Replace(whole), 10, 64)
	if err != nil {
		return scenarioQuantityResult{state: scenarioQuantityOutside}
	}
	if cents {
		fraction, _ := strconv.ParseInt((decimals + "00")[:2], 10, 64)
		if value > (math.MaxInt64-fraction)/100 {
			return scenarioQuantityResult{state: scenarioQuantityOutside}
		}
		value = value*100 + fraction
	}
	if sign == "-" || sign == "−" {
		value = -value
	}
	return scenarioQuantityResult{state: scenarioQuantityValid, value: value}
}

func scenarioQuantity(question string, unit *regexp.Regexp, cents bool) scenarioQuantityResult {
	var result scenarioQuantityResult
	for _, match := range unit.FindAllStringIndex(question, -1) {
		token, earlier, attached := scenarioNumberBefore(question[:match[0]])
		if token == "" {
			continue
		}
		if attached || scenarioQuantityExponent.MatchString(earlier) {
			return scenarioQuantityResult{state: scenarioQuantityInvalid}
		}
		if scenarioQuantityChoice.MatchString(earlier) {
			return scenarioQuantityResult{state: scenarioQuantityAmbiguous}
		}
		parsed := parseScenarioNumber(token, cents)
		if parsed.state != scenarioQuantityValid {
			return parsed
		}
		if cents {
			centimes := scenarioCentimeAmount.FindStringSubmatch(question[match[1]:])
			if centimes != nil {
				part := parseScenarioNumber(strings.TrimSpace(centimes[1]), false)
				if part.state != scenarioQuantityValid || part.value < 0 || part.value > 99 ||
					strings.ContainsAny(token, ".,") {
					return scenarioQuantityResult{state: scenarioQuantityInvalid}
				}
				if math.MaxInt64-part.value < parsed.value || math.MinInt64+part.value > parsed.value {
					return scenarioQuantityResult{state: scenarioQuantityOutside}
				}
				if strings.HasPrefix(token, "-") || strings.HasPrefix(token, "−") {
					parsed.value -= part.value
				} else {
					parsed.value += part.value
				}
			}
		}
		if parsed.value < 0 || !cents && parsed.value > 1_000_000 ||
			cents && parsed.value > 100_000_099 {
			return scenarioQuantityResult{state: scenarioQuantityOutside}
		}
		if result.state == scenarioQuantityValid && result.value != parsed.value {
			return scenarioQuantityResult{state: scenarioQuantityAmbiguous}
		}
		result = parsed
	}
	return result
}
