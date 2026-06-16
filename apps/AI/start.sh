#!/bin/bash

# LYFTRR AI Service - Start Script
# Usage:
#   ./start.sh           - Start service (auto-installs if venv missing)
#   ./start.sh --install - Force reinstall dependencies
#   ./start.sh --clean   - Clean venv and reinstall from scratch

set -e
cd "$(dirname "$0")"

FORCE_INSTALL=false
CLEAN=false

for arg in "$@"; do
    case $arg in
        --install|-i)
            FORCE_INSTALL=true
            ;;
        --clean|-c)
            CLEAN=true
            ;;
        --help|-h)
            echo "Usage: ./start.sh [OPTIONS]"
            echo ""
            echo "Options:"
            echo "  --install, -i    Force reinstall dependencies"
            echo "  --clean, -c      Clean venv and reinstall from scratch"
            echo "  --help, -h       Show this help"
            exit 0
            ;;
    esac
done

if [ "$CLEAN" = true ]; then
    echo "Cleaning virtual environment..."
    rm -rf .venv
fi

if [ ! -d ".venv" ] || [ "$FORCE_INSTALL" = true ]; then
    echo "Setting up virtual environment (Python 3.12)..."
    /opt/homebrew/bin/python3.12 -m venv .venv

    echo "Installing dependencies..."
    .venv/bin/pip install --upgrade pip -q
    .venv/bin/pip install -r requirements.txt

    echo "Dependencies installed"
fi

if [ ! -f ".env" ]; then
    cp .env.example .env 2>/dev/null || true
    echo "Created .env from .env.example — update DATABASE_URL and LYFTRR_INTERNAL_API_KEY before starting"
    exit 1
fi

# Fix macOS Homebrew expat symbol mismatch (affects Python 3.13/3.14)
if [ -d "/opt/homebrew/opt/expat/lib" ]; then
    export DYLD_LIBRARY_PATH="/opt/homebrew/opt/expat/lib:${DYLD_LIBRARY_PATH}"
fi

echo ""
echo "Starting LYFTRR AI Service..."
echo "   API:    http://localhost:8000"
echo "   Docs:   http://localhost:8000/docs"
echo "   Health: http://localhost:8000/health"
echo ""
.venv/bin/uvicorn app.main:app --reload --port 8000
