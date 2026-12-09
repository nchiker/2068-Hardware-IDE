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
DATA_AT=/mnt/ts2068-data                    # the settings partition; pi/labwc/autostart and the helper name the same folder
DATA_LABEL=TS2068DATA
SYSTEM=/usr/lib/ts2068                       # root's, read-only: the launcher, the helper and the kiosk's own settings (pi/system)
# The kiosk user's groups: the working card's, less those that let it change networks or read logs and files it need not
# (netdev, adm, lpadmin, cdrom, games). Those the image does not have are left out and named.
GROUPS_WANTED="dialout audio video plugdev users gpio i2c spi render input"
PACKAGES="labwc chromium adwaita-icon-theme seatd xdg-user-dirs fonts-dejavu-core plymouth swaybg iw openssh-client systemd-zram-generator"
BOOT_WORDS="overlayroot=tmpfs quiet loglevel=3 logo.nologo vt.global_cursor_default=0 systemd.show_status=false consoleblank=0 splash plymouth.ignore-serial-consoles"
MODULES_CONF=/etc/initramfs-tools/conf.d/ts2068-build
POLICY=/usr/sbin/policy-rc.d

MODE=${1:-}
[ "$MODE" = public ] || [ "$MODE" = dev ] || stop "use: pi-kiosk-setup.sh public|dev"
[ "${TS2068_IMAGE_BUILD:-}" = 1 ] && ischroot || stop "this only runs inside an image that tools/pi-image-build.sh is building"
[ "$(id -u)" = 0 ] || stop "not root inside the image"
[ -f "$LAB/pi/ts2068-kiosk.service" ] && [ -f "$LAB/pi/system/helper" ] || stop "the lab is not on the boot partition"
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
# Root's own files, in the read-only system: never run from the FAT boot partition or from an update. The kiosk's window
# manager settings are here too (an update cannot change them; Ctrl+Alt+Shift+F12 asks the helper for the factory lab).
echo "--- system files"
[ -x /usr/bin/nmcli ] || stop "the image has no NetworkManager (nmcli)"
[ -x /usr/bin/ssh-keygen ] || stop "the image has no ssh-keygen (it checks the signature of an update)"
# The helper's test-only options are never in a unit file (a person at the kiosk cannot change one, but nothing here should ask).
! grep -qE -e '--(update-base|die-after|allow-unmounted|keys|owner-uid|trial-seconds|boot-lab|data)' "$LAB/pi/system/ts2068-helper.service" "$LAB/pi/ts2068-kiosk.service" || stop "a unit file names a test-only option of the helper"
install -d -m 755 "$SYSTEM" "$SYSTEM/labwc"
install -m 755 "$LAB/pi/system/start" "$LAB/pi/system/helper" "$LAB/pi/system/ask" "$LAB/pi/system/end-session" "$LAB/pi/system/limit-tmpfs" "$SYSTEM/"
install -m 644 "$LAB/pi/system/rc.xml" "$LAB/pi/system/menu.xml" "$LAB/pi/labwc/autostart" "$LAB/pi/labwc/environment" "$SYSTEM/labwc/"
printf '%s\n' 1 > "$SYSTEM/version"
install -m 644 "$LAB/pi/system/update-keys" "$SYSTEM/update-keys"
install -m 644 "$LAB/pi/system/ts2068-helper.service" /etc/systemd/system/ts2068-helper.service
install -d -m 755 /etc/polkit-1/rules.d /etc/chromium/policies/managed
install -m 644 "$LAB/pi/system/00-ts2068.rules" /etc/polkit-1/rules.d/00-ts2068.rules
install -m 644 "$LAB/pi/system/chromium-policy.json" /etc/chromium/policies/managed/ts2068.json
# The private developer card may be inspected (tools/pi-kit.mjs demos, speed measuring: the debugging port is on only while the flag file exists);
# the public card never.
[ "$MODE" = dev ] && sed -i 's/"DeveloperToolsAvailability": 2/"DeveloperToolsAvailability": 1/' /etc/chromium/policies/managed/ts2068.json
# Memory (docs/STEP_V_PLAN.md item 3): compressed swap in RAM, the folders held in RAM capped, read-ahead off for it.
install -m 644 "$LAB/pi/system/ts2068-limits.service" /etc/systemd/system/ts2068-limits.service
install -d /etc/systemd/zram-generator.conf.d /etc/rpi/swap.conf.d
rm -f /etc/systemd/zram-generator.conf
install -m 644 "$LAB/pi/system/zram-generator.conf" /etc/systemd/zram-generator.conf.d/30-ts2068.conf
install -m 644 "$LAB/pi/system/rpi-swap.conf" /etc/rpi/swap.conf.d/50-ts2068.conf
install -m 644 "$LAB/pi/system/sysctl-ts2068.conf" /etc/sysctl.d/90-ts2068.conf
systemctl enable ts2068-helper.service NetworkManager.service ts2068-kiosk.service seatd.service ts2068-limits.service
# No Bluetooth: nothing in the 2068 uses it.
systemctl disable bluetooth.service hciuart.service 2> /dev/null || true
systemctl mask bluetooth.service hciuart.service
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

mkdir -p "$FILES_AT" "$DATA_AT"
grep -q "LABEL=$FILES_LABEL " /etc/fstab ||
  echo "LABEL=$FILES_LABEL $FILES_AT vfat uid=1000,gid=1000,umask=022,flush,nofail 0 2" >> /etc/fstab
# The settings partition: nofail (a card without it still starts, and the lab says its choices are not kept), and nothing on it
# may be run or be a device. The helper and the bridge check that it is mounted before they write.
grep -q "LABEL=$DATA_LABEL " /etc/fstab ||
  echo "LABEL=$DATA_LABEL $DATA_AT ext4 defaults,nofail,nodev,nosuid,noexec 0 2" >> /etc/fstab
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
printf '\n[all]\ndisable_splash=1\ndtoverlay=disable-bt\n' >> /boot/firmware/config.txt

echo "--- boot images"
rm -f /boot/firmware/initramfs8 /boot/firmware/initramfs_2712      # so an old one cannot pass for a new one
update-initramfs -u -k all
rm -f "$MODULES_CONF" "$POLICY"
[ -s /boot/firmware/initramfs8 ] && [ -s /boot/firmware/initramfs_2712 ] || stop "the new boot images did not reach the boot partition"

dpkg --audit
"${APT[@]}" clean
echo "--- setup done"
