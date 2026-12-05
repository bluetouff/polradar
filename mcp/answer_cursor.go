package main

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"sync"
)

const answerCursorLength = 48

var errAnswerCursor = errors.New("Ce curseur ne correspond plus à la requête ou à l’édition. Recommencez avec cursor=debut.")

var answerCursorKey = sync.OnceValue(func() []byte {
	key := make([]byte, sha256.Size)
	rand.Read(key)
	return key
})

func validAnswerCursor(cursor string) bool {
	if cursor == "debut" {
		return true
	}
	if len(cursor) != answerCursorLength {
		return false
	}
	decoded, err := base64.RawURLEncoding.DecodeString(cursor)
	return err == nil && len(decoded) == 4+sha256.Size
}

func (c *snapshot) encodeAnswerCursor(a answerArgs, offset int) string {
	var position [4]byte
	binary.BigEndian.PutUint32(position[:], uint32(offset))
	return base64.RawURLEncoding.EncodeToString(append(position[:], c.answerCursorMAC(a, position[:])...))
}

func (c *snapshot) answerCursorOffset(a answerArgs) (int, error) {
	decoded, err := base64.RawURLEncoding.DecodeString(a.Cursor)
	if err != nil || len(decoded) != 4+sha256.Size {
		return 0, errFilter
	}
	position, signature := decoded[:4], decoded[4:]
	offset := int(binary.BigEndian.Uint32(position))
	if offset <= 0 || offset > maxPageOffset || !hmac.Equal(signature, c.answerCursorMAC(a, position)) {
		return 0, errAnswerCursor
	}
	return offset, nil
}

func (c *snapshot) answerCursorMAC(a answerArgs, position []byte) []byte {
	mac := hmac.New(sha256.New, answerCursorKey())
	mac.Write(position)
	// This tuple is part of the authenticated cursor format. It includes the
	// original question because punctuation and quoted terms can affect ranking.
	json.NewEncoder(mac).Encode([]any{c.commit, serviceCommit, a.Question, a.Mode, a.Format, a.Language, a.Constraints})
	return mac.Sum(nil)
}
