# Canonical task entrypoint for AI coding agents (ohmygo)

set shell := ["bash", "-euo", "pipefail", "-c"]

default:
  @just --list

# Format in place (gofmt + goimports via golangci-lint v2 formatters).
fmt:
  golangci-lint fmt ./...

# Read-only format check; used by gate and CI.
fmt-check:
  @test -z "$(gofmt -l .)" || { echo "gofmt needed for:"; gofmt -l .; exit 1; }

vet:
  go vet ./...

lint:
  golangci-lint run ./...

test:
  go test -race -shuffle=on ./...

vuln:
  govulncheck ./...

# Fails when go.mod / go.sum are not tidy (go mod tidy -diff needs Go 1.23+).
tidy-check:
  go mod tidy -diff

cover:
  go test -race -covermode=atomic -coverprofile=coverage.out ./...
  go tool cover -func=coverage.out

# Adjust ./cmd/ohmygo to the actual main package path.
build:
  go build -trimpath -o dist/ohmygo ./cmd/ohmygo

# Everything CI runs, in order. Read-only: nothing is rewritten here.
gate: fmt-check vet lint test vuln tidy-check build
