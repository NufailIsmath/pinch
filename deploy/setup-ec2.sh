#!/usr/bin/env bash
# One-time preparation of a fresh Ubuntu 24.04 EC2 instance. Run with sudo.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run with sudo."; exit 1; }

apt-get update
DEBIAN_FRONTEND=noninteractive apt-get upgrade -y
DEBIAN_FRONTEND=noninteractive apt-get install -y docker.io docker-compose-v2 docker-buildx unattended-upgrades openssl
dpkg-reconfigure -f noninteractive unattended-upgrades # automatic security updates
systemctl enable --now docker

# A little swap so image builds don't run out of memory on small instances.
if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# SSH keys only.
printf 'PasswordAuthentication no\nPermitRootLogin no\n' > /etc/ssh/sshd_config.d/00-pinch.conf
systemctl reload ssh

[ -n "${SUDO_USER:-}" ] && usermod -aG docker "$SUDO_USER"
echo "Done. Log out and back in, then run ./deploy.sh"
