package domain

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"fmt"
	"strings"

	"golang.org/x/crypto/scrypt"
)

const (
	scryptAlgorithm = "scrypt"
	scryptN         = 16384
	scryptR         = 8
	scryptP         = 1
	scryptKeyLen    = 64
	scryptSaltBytes = 16
	dummyScryptSalt = "0123456789abcdef0123456789abcdef"
)

// HashPassword derives a password hash compatible with the existing Node.js
// scryptSync format ("scrypt:<hex-salt>:<hex-key>").
func HashPassword(password string) (string, error) {
	saltBytes := make([]byte, scryptSaltBytes)
	if _, err := rand.Read(saltBytes); err != nil {
		return "", fmt.Errorf("generate password salt: %w", err)
	}
	saltHex := hex.EncodeToString(saltBytes)
	derived, err := scrypt.Key([]byte(password), []byte(saltHex), scryptN, scryptR, scryptP, scryptKeyLen)
	if err != nil {
		return "", fmt.Errorf("derive scrypt key: %w", err)
	}
	return fmt.Sprintf("%s:%s:%s", scryptAlgorithm, saltHex, hex.EncodeToString(derived)), nil
}

// VerifyPasswordDummy runs a constant-cost scrypt derivation when a login email
// does not exist, preventing user-enumeration via response timing.
func VerifyPasswordDummy(password string) {
	_, _ = scrypt.Key([]byte(password), []byte(dummyScryptSalt), scryptN, scryptR, scryptP, scryptKeyLen) //nolint:errcheck // fixed valid scrypt parameters
}

// VerifyPassword compares a plaintext password against a stored scrypt hash in constant time.
func VerifyPassword(password, storedHash string) bool {
	if storedHash == "" {
		return false
	}
	parts := strings.Split(storedHash, ":")
	if len(parts) != 3 || parts[0] != scryptAlgorithm || parts[1] == "" || parts[2] == "" {
		return false
	}
	expected, err := hex.DecodeString(parts[2])
	if err != nil || len(expected) != scryptKeyLen {
		return false
	}
	// Note: Node.js scryptSync(password, saltHex, 64) passed the UTF-8 hex salt string directly.
	derived, err := scrypt.Key([]byte(password), []byte(parts[1]), scryptN, scryptR, scryptP, scryptKeyLen)
	if err != nil || len(derived) != len(expected) {
		return false
	}
	return subtle.ConstantTimeCompare(expected, derived) == 1
}

// ValidatePasswordUpdate checks password change/set rules matching app/lib/validation/auth.ts.
func ValidatePasswordUpdate(currentPassword, newPassword, confirmPassword string, requireCurrent bool) map[string]string {
	errs := map[string]string{}
	if currentPassword == "" && newPassword == "" && confirmPassword == "" {
		return errs
	}
	if requireCurrent && currentPassword == "" {
		errs["currentPassword"] = "Enter your current password."
	}
	if len(newPassword) < 8 {
		errs["newPassword"] = "Password must be at least 8 characters."
	} else if len(newPassword) > 128 {
		errs["newPassword"] = "Password must be 128 characters or fewer."
	}
	if confirmPassword == "" {
		errs["confirmPassword"] = "Confirm your new password."
	} else if newPassword != confirmPassword {
		errs["confirmPassword"] = "Passwords do not match."
	}
	return errs
}
