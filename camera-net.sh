#!/bin/bash
set -eu
cd /
if ! nmcli -g NAME connection show | grep -Fxq foodwaste-camera; then
  nmcli connection add type ethernet ifname eth0 con-name foodwaste-camera ipv4.method manual ipv4.addresses 192.168.77.1/24 ipv4.never-default yes ipv6.method disabled connection.autoconnect-priority 90
fi
nmcli connection up foodwaste-camera
cat >/etc/systemd/system/foodwaste-camera-dhcp.service <<'EOF'
[Unit]
Description=Direct camera DHCP on eth0 only
After=NetworkManager.service
Wants=NetworkManager.service
[Service]
ExecStart=/usr/sbin/dnsmasq --keep-in-foreground --conf-file=/dev/null --port=0 --interface=eth0 --except-interface=lo --bind-dynamic --dhcp-range=192.168.77.2,192.168.77.2,255.255.255.0,12h --dhcp-option=3 --dhcp-option=6 --dhcp-leasefile=/var/lib/foodwaste-camera/leases --log-dhcp
StateDirectory=foodwaste-camera
Restart=on-failure
RestartSec=5
[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now foodwaste-camera-dhcp.service
sleep 1
systemctl is-active foodwaste-camera-dhcp.service
