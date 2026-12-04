package main

type passageDocument struct{ id, version, person, author, status string }

func (item answerItem) passageDocument() passageDocument {
	return passageDocument{item.ID, item.Version, item.Person, item.Author, item.Status}
}

func mergePassages(target *answerItem, other answerItem) {
	if target.passageDocument() != other.passageDocument() {
		return
	}
	target.addIndexedPassage(other.Passage)
	for i := range other.Passages {
		target.addIndexedPassage(&other.Passages[i])
	}
	target.PassagesTruncated = target.PassagesTruncated || other.PassagesTruncated
}
