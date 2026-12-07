package main

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"os"
	"sync"
	"syscall"
)

const answerCursorLength = 48
const answerCursorKeyFile = "answer-cursor.key"

type cursorSigningKey [sha256.Size]byte

var errAnswerCursor = errors.New("Ce curseur ne correspond plus à la requête ou à l’édition. Recommencez avec cursor=debut.")

var ephemeralAnswerCursorKey = sync.OnceValue(newCursorSigningKey)

func newCursorSigningKey() *cursorSigningKey {
	key := new(cursorSigningKey)
	rand.Read(key[:])
	return key
}

func ownsCursorFile(info os.FileInfo) bool {
	st, ok := info.Sys().(*syscall.Stat_t)
	return ok && st.Uid == uint32(os.Geteuid())
}

func readAnswerCursorKey(root *os.Root) (*cursorSigningKey, error) {
	info, err := root.Lstat(answerCursorKeyFile)
	if err != nil {
		return nil, err
	}
	if info.Mode() != 0600 || info.Size() != sha256.Size || !ownsCursorFile(info) {
		return nil, errors.New("fichier de clé des curseurs invalide")
	}
	// Refuse symlinks and special files before opening. The opened file must
	// still be the same private inode inside the state directory.
	f, err := root.OpenFile(answerCursorKeyFile, os.O_RDONLY|syscall.O_NONBLOCK, 0)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	opened, err := f.Stat()
	if err != nil || !os.SameFile(info, opened) || opened.Mode() != 0600 || !ownsCursorFile(opened) {
		return nil, errors.New("fichier de clé des curseurs remplacé")
	}
	raw, err := io.ReadAll(io.LimitReader(f, sha256.Size+1))
	if err != nil || len(raw) != sha256.Size {
		return nil, errors.New("taille de clé des curseurs invalide")
	}
	key := cursorSigningKey(raw)
	return &key, nil
}

func loadOrCreateAnswerCursorKey(stateDir string) (*cursorSigningKey, error) {
	root, err := os.OpenRoot(stateDir)
	if err != nil {
		return nil, err
	}
	defer root.Close()
	dir, err := root.Open(".")
	if err != nil {
		return nil, err
	}
	defer dir.Close()
	info, err := dir.Stat()
	if err != nil || info.Mode() != os.ModeDir|0700 || !ownsCursorFile(info) {
		return nil, errors.New("répertoire de clé des curseurs invalide")
	}
	if key, err := readAnswerCursorKey(root); !errors.Is(err, os.ErrNotExist) {
		return key, err
	}

	key := newCursorSigningKey()
	name := ".answer-cursor-" + rand.Text()
	temp, err := root.OpenFile(name, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return nil, err
	}
	defer root.Remove(name)
	if _, err = temp.Write(key[:]); err == nil {
		err = temp.Sync()
	}
	if closeErr := temp.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return nil, err
	}
	// Link publishes the complete, synced key without replacing a key
	// another process may have created first.
	if err := root.Link(name, answerCursorKeyFile); err != nil {
		if !errors.Is(err, os.ErrExist) {
			return nil, err
		}
		key, err = readAnswerCursorKey(root)
		if err != nil {
			return nil, err
		}
	}
	if err := root.Remove(name); err != nil {
		return nil, err
	}
	if err := dir.Sync(); err != nil {
		return nil, err
	}
	return key, nil
}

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
	key := c.answerCursorSecret
	if key == nil {
		key = ephemeralAnswerCursorKey()
	}
	mac := hmac.New(sha256.New, key[:])
	mac.Write(position)
	// This tuple is part of the authenticated cursor format. It includes the
	// original question because punctuation and quoted terms can affect ranking.
	json.NewEncoder(mac).Encode([]any{c.commit, serviceCommit, a.Question, a.Mode, a.Format, a.Language, a.Constraints})
	return mac.Sum(nil)
}
