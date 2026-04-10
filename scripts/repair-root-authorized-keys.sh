#!/usr/bin/env bash
# Run on SERVER as root. Fixes authorized_keys when two keys were glued on one line
# (e.g. "...commentssh-ed25519 AAAA..." → newline before the second key type).
set -euo pipefail

AUTH=/root/.ssh/authorized_keys
[[ -f "$AUTH" ]] || { echo "No file: $AUTH"; exit 1; }

cp -a "$AUTH" "${AUTH}.bak.$(date +%s)"
echo "Backup created. Repairing merged lines in $AUTH ..."

# Insert newline before ssh-ed25519 / ssh-rsa / ecdsa-* only when not already at line start
perl -i -0777 -pe '
  s/([^\n])(ssh-ed25519 )/$1\n$2/g;
  s/([^\n])(ssh-rsa )/$1\n$2/g;
  s/([^\n])(ecdsa-sha2-nistp256 )/$1\n$2/g;
  s/([^\n])(ecdsa-sha2-nistp384 )/$1\n$2/g;
  s/([^\n])(ecdsa-sha2-nistp521 )/$1\n$2/g;
' "$AUTH"

echo "Done. Verify:"
ssh-keygen -lf "$AUTH"
echo ""
echo "If this looks wrong, restore: cp ${AUTH}.bak.* $AUTH  (pick the newest .bak)"
