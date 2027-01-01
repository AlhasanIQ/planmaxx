// Package revisions supports importing PlanMaxx's former bare Git stores.
package revisions

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/AlhasanIQ/planmaxx/internal/gitstore"
)

var ErrHeadChanged = errors.New("revision head changed in another PlanMaxx process")

type Store struct{ path string }

func Open(path string) (*Store, error) {
	release, err := acquireFileLock(repositoryLockPath(path))
	if err != nil {
		return nil, err
	}
	defer release()
	if _, err := os.Stat(filepath.Join(path, "HEAD")); errors.Is(err, os.ErrNotExist) {
		if _, err = gitstore.Output("", nil, "init", "--bare", "--object-format=sha1", "--", path); err != nil {
			return nil, err
		}
	} else if err != nil {
		return nil, err
	}
	return &Store{path: path}, nil
}

func OpenExisting(path string) (*Store, bool, error) {
	if _, err := os.Stat(filepath.Join(path, "HEAD")); errors.Is(err, os.ErrNotExist) {
		return nil, false, nil
	} else if err != nil {
		return nil, false, err
	}
	if _, err := gitstore.Output(path, nil, "rev-parse", "--git-dir"); err != nil {
		return nil, false, err
	}
	return &Store{path: path}, true, nil
}

func PlanID(path string) string {
	sum := sha256.Sum256([]byte(path))
	return fmt.Sprintf("%x", sum[:16])
}

// PlanRef is the legacy ref imported into a per-plan review bundle.
func PlanRef(planID string) string { return "refs/planmaxx/plans/" + planID + "/head" }

// Path exposes the legacy repository location for a one-time native Git fetch.
func (s *Store) Path() string { return s.path }

func (s *Store) HasPlan(id string) bool {
	h, err := s.Head(id)
	return err == nil && h != ""
}

func (s *Store) Head(id string) (string, error) {
	return gitstore.RefOID(s.path, PlanRef(id))
}

func (s *Store) Commit(id, parent, content, message string) (string, error) {
	var commit string
	err := s.withRepositoryWriteLock(func() error {
		current, err := s.Head(id)
		if err != nil {
			return err
		}
		if current != parent {
			return ErrHeadChanged
		}
		blob, err := gitstore.HashObject(s.path, []byte(content))
		if err != nil {
			return err
		}
		tree, err := gitstore.MakeTree(s.path, map[string]string{gitstore.PlanFile: blob})
		if err != nil {
			return err
		}
		commit, err = gitstore.CommitTree(s.path, tree, parent, message, time.Now())
		if err != nil {
			return err
		}
		_, err = gitstore.Output(s.path, nil, "update-ref", PlanRef(id), commit, parent)
		return err
	})
	if err != nil {
		return "", err
	}
	return commit, nil
}

// WithPlanTransaction serializes all durable work for one logical plan across
// PlanMaxx processes. Callers hold it across Git, journal, and autosave writes.
func (s *Store) WithPlanTransaction(planID string, fn func() error) error {
	release, err := acquireFileLock(runtimeLockPath("plan-"+planID, s.path))
	if err != nil {
		return err
	}
	defer release()
	return fn()
}

func (s *Store) withRepositoryWriteLock(fn func() error) error {
	release, err := acquireFileLock(repositoryLockPath(s.path))
	if err != nil {
		return err
	}
	defer release()
	return fn()
}

func repositoryLockPath(path string) string { return runtimeLockPath("repository", path) }

func runtimeLockPath(kind, path string) string {
	abs, err := filepath.Abs(path)
	if err != nil {
		abs = path
	}
	sum := sha256.Sum256([]byte(filepath.Clean(abs)))
	return filepath.Join(os.TempDir(), "planmaxx-locks", fmt.Sprintf("legacy-%s-%x.lock", kind, sum[:16]))
}

func (s *Store) Read(hash string) (string, error) {
	if _, err := hex.DecodeString(hash); err != nil || len(hash) != 40 {
		return "", errors.New("invalid legacy commit ID")
	}
	return gitstore.ReadPlanAt(s.path, hash)
}

// MigratePlanFrom copies the named history without replacing an existing head.
func (s *Store) MigratePlanFrom(source *Store, id string) error {
	if source == nil || source.path == s.path {
		return nil
	}
	head, err := source.Head(id)
	if err != nil || head == "" {
		return err
	}
	return s.withRepositoryWriteLock(func() error {
		if current, err := s.Head(id); err != nil || current != "" {
			return err
		}
		if _, err := gitstore.Output(s.path, nil, "fetch", "--no-tags", "--no-write-fetch-head", "--", source.path, head); err != nil {
			return err
		}
		_, err := gitstore.Output(s.path, nil, "update-ref", PlanRef(id), head, "")
		return err
	})
}

// Restore appends the selected historical content as a new commit. It never
// rewrites history and therefore remains safe for durable review metadata.
func (s *Store) Restore(planID string, current, historical string) (string, error) {
	content, err := s.Read(historical)
	if err != nil {
		return "", fmt.Errorf("read revision to restore: %w", err)
	}
	return s.Commit(planID, current, content, "restore plan revision")
}
