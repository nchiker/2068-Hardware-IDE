#!/bin/bash
# Turns a fresh Raspberry Pi OS Lite 64-bit into the 2068 kiosk (docs/PI_CARD_BUILD_PLAN.md). It runs INSIDE the card
# image being built, as root, started by tools/pi-image-build.sh; never on a running computer. NOT tried on a Pi 400.
#
#   pi-kiosk-setup.sh public|dev
# It expects: the image's boot partition at /boot/firmware with the lab already in /boot/firmware/2068-Hardware-IDE,
# and for "dev" the public ssh key in /tmp/ts2068-dev.pub.
set -euo pipefail

stop() { echo "STOP: $*" >&2; exit 1; }

USER_NAME=ts2068
LAB=/boot/firmware/2068-Hardware-IDE
FILES_AT=/mnt/ts2068-files                  # pi/labwc/autostart names the same folder
FILES_LABEL=TS2068FILES
# The working card's groups; those the image does not have are left out and named.
GROUPS_WANTED="adm dialout cdrom audio video plugdev games users netdev gpio i2c spi render input lpadmin"
PACKAGES="labwc chromium adwaita-icon-theme foot seatd xdg-user-dirs fonts-dejavu-core plymouth swaybg"
BOOT_WORDS="overlayroot=tmpfs quiet loglevel=3 logo.nologo vt.global_cursor_default=0 systemd.show_status=false consoleblank=0 splash plymouth.ignore-serial-consoles"
MODULES_CONF=/etc/initramfs-tools/conf.d/ts2068-build
POLICY=/usr/sbin/policy-rc.d

MODE=${1:-}
[ "$MODE" = public ] || [ "$MODE" = dev ] || stop "use: pi-kiosk-setup.sh public|dev"
[ "${TS2068_IMAGE_BUILD:-}" = 1 ] && ischroot || stop "this only runs inside an image that tools/pi-image-build.sh is building"
[ "$(id -u)" = 0 ] || stop "not root inside the image"
[ -f "$LAB/pi/ts2068-kiosk.service" ] || stop "the lab is not on the boot partition"
[ "$(id -u pi 2> /dev/null)" = 1000 ] || stop "the stock image has no user pi with id 1000: is this the expected release?"

export DEBIAN_FRONTEND=noninteractive
APT=(apt-get -y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold)

echo "--- packages"
# No services start while building.
printf '#!/bin/sh\nexit 101\n' > "$POLICY"
chmod 755 "$POLICY"
# MODULES=dep (the stock setting) cannot work out the root device inside a build; the file goes again below.
echo 'MODULES=most' > "$MODULES_CONF"
"${APT[@]}" update
# cloud-init left on would make a user "pi" with sudo at every start of a read-only system.
"${APT[@]}" purge cloud-init rpi-cloud-init-mods
rm -rf /etc/cloud /var/lib/cloud
# shellcheck disable=SC2086  # the list is meant to be split
"${APT[@]}" install --no-install-recommends $PACKAGES
"${APT[@]}" install overlayroot

echo "--- user"
usermod -l "$USER_NAME" -d "/home/$USER_NAME" -m -s /bin/bash pi
groupmod -n "$USER_NAME" pi
sed -i "s/^pi:/$USER_NAME:/" /etc/subuid /etc/subgid
groups=
for g in $GROUPS_WANTED; do
  if getent group "$g" > /dev/null; then groups=$groups${groups:+,}$g; else echo "note: no group $g in this image"; fi
done
[ "$MODE" = dev ] && groups=$groups,sudo
usermod -G "$groups" -p '!' "$USER_NAME"           # exactly these groups; the password stays locked
rm -f /etc/sudoers.d/010_pi-nopasswd
install -o "$USER_NAME" -g "$USER_NAME" -m 644 /dev/null "/home/$USER_NAME/.hushlogin"

echo "--- kiosk"
install -m 644 "$LAB/pi/ts2068-kiosk.service" /etc/systemd/system/ts2068-kiosk.service
systemctl enable ts2068-kiosk.service seatd.service
systemctl set-default multi-user.target
systemctl mask getty@tty1.service userconfig.service
rm -f /etc/ssh/sshd_config.d/rename_user.conf
# The logo stays on the screen until the kiosk draws.
mkdir -p /etc/systemd/system/plymouth-quit.service.d
printf '[Service]\nExecStart=\nExecStart=-/usr/bin/plymouth quit --retain-splash\n' > /etc/systemd/system/plymouth-quit.service.d/retain.conf
mkdir -p /usr/share/plymouth/themes/ts2068
install -m 644 "$LAB"/pi/plymouth/ts2068/* /usr/share/plymouth/themes/ts2068/
plymouth-set-default-theme ts2068

echo "--- off"
# Timed jobs and start-up jobs that write to a system that forgets, or fail on it.
systemctl disable apt-daily.timer apt-daily-upgrade.timer man-db.timer
systemctl mask apt-daily.timer apt-daily-upgrade.timer man-db.timer apt-daily.service apt-daily-upgrade.service man-db.service
systemctl disable rpi-eeprom-update.service rpi-resize.service regenerate_ssh_host_keys.service sshswitch.service
systemctl mask rpi-eeprom-update.service rpi-resize.service regenerate_ssh_host_keys.service sshswitch.service sshd-keygen.service systemd-remount-fs.service

echo "--- settings"
HOST=ts2068
[ "$MODE" = dev ] && HOST=ts2068-dev
echo "$HOST" > /etc/hostname
sed -i "s/^127\.0\.1\.1.*/127.0.1.1\t$HOST/" /etc/hosts
ln -sfn /usr/share/zoneinfo/Etc/UTC /etc/localtime
echo Etc/UTC > /etc/timezone
sed -i 's/^XKBLAYOUT=.*/XKBLAYOUT="us"/' /etc/default/keyboard
# A machine id of its own: with none, every start counts as the first (new ssh keys, resize jobs).
tr -d '-' < /proc/sys/kernel/random/uuid > /etc/machine-id
if [ -e /var/lib/dbus/machine-id ] && [ ! -L /var/lib/dbus/machine-id ]; then ln -sfn /etc/machine-id /var/lib/dbus/machine-id; fi

mkdir -p "$FILES_AT"
grep -q "LABEL=$FILES_LABEL " /etc/fstab ||
  echo "LABEL=$FILES_LABEL $FILES_AT vfat uid=1000,gid=1000,umask=022,flush,nofail 0 2" >> /etc/fstab
# The public image never writes to the boot partition; the developer one must (tools/pi-kit.mjs).
if [ "$MODE" = public ]; then
  sed -i '\|[[:space:]]/boot/firmware[[:space:]]| s/\(vfat[[:space:]]\+\)defaults/\1defaults,ro/' /etc/fstab
  grep -q '/boot/firmware[[:space:]]\+vfat[[:space:]]\+defaults,ro[[:space:]]' /etc/fstab || stop "could not make /boot/firmware read-only in fstab"
fi

echo "--- ssh"
rm -f /etc/ssh/ssh_host_*
if [ "$MODE" = dev ]; then
  [ -s /tmp/ts2068-dev.pub ] || stop "no public key"
  install -d -o "$USER_NAME" -g "$USER_NAME" -m 700 "/home/$USER_NAME/.ssh"
  install -o "$USER_NAME" -g "$USER_NAME" -m 600 /tmp/ts2068-dev.pub "/home/$USER_NAME/.ssh/authorized_keys"
  ssh-keygen -A
  printf 'PasswordAuthentication no\n' > /etc/ssh/sshd_config.d/ts2068.conf
  systemctl enable ssh.service
  printf '%s ALL=(ALL) NOPASSWD: ALL\n' "$USER_NAME" > /etc/sudoers.d/010_ts2068-dev
  chmod 440 /etc/sudoers.d/010_ts2068-dev
else
  systemctl disable ssh.service ssh.socket
  systemctl mask ssh.service ssh.socket
fi

echo "--- boot settings"
CMDLINE=/boot/firmware/cmdline.txt
line=$(head -n 1 "$CMDLINE")
words=
for w in $line; do
  case $w in
    resize) continue ;;               # stretches the system partition and changes the disk id at first start
    console=tty1) w=console=tty3 ;;
  esac
  words=$words${words:+ }$w
done
printf '%s %s\n' "$words" "$BOOT_WORDS" > "$CMDLINE"
printf '\n[all]\ndisable_splash=1\n' >> /boot/firmware/config.txt

echo "--- boot images"
rm -f /boot/firmware/initramfs8 /boot/firmware/initramfs_2712      # so an old one cannot pass for a new one
update-initramfs -u -k all
rm -f "$MODULES_CONF" "$POLICY"
[ -s /boot/firmware/initramfs8 ] && [ -s /boot/firmware/initramfs_2712 ] || stop "the new boot images did not reach the boot partition"

dpkg --audit
"${APT[@]}" clean
echo "--- setup done"
