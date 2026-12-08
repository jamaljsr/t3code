# Personal fork on a Linux server

> This file exists only on the personal fork.

`minix` (hostname `TWINMINIX`, `ssh minix`) is a Linux x64 box that runs a T3 Code server for the desktop app over the LAN. It must run this fork, not upstream: the desktop app's diff panel reads the personal review fields and RPCs (see [Personal overlay](../internals/personal-overlay.md#protocol)), and an upstream server fails it with `Missing key at ["value"]["sources"][0]["manifest"]`.

## How it is installed

- t3 was installed with the official script (`curl -fsSL https://t3.codes/install.sh | sh`). The script sets up the parts the fork reuses:
  - the systemd user unit `t3code.service`, which runs `~/.t3/runtime/versions/<version>/t3 __service-launcher`
  - the launcher link `~/.local/bin/t3`
  - `~/.t3/runtime/service-state.json`, which records the active version
- The runtime folder holds the fork's build in place of upstream's. It has the same layout as upstream's archive: the `t3` executable, `client/`, `resource-monitor/`, `node_modules/`, and the `.install-complete` sentinel. The service launcher refuses a runtime unless that sentinel contains its version.
- The fork checkout is `~/dev/t3code` on the `personal` branch. `vp` is installed in `~/.vite-plus`.
- The Linux build bundles `libatomic` into the archive with `patchelf`, so the server needs it installed: `sudo apt-get install -y patchelf`.
- `/etc/t3code/policy.json` is a [managed policy](../user/managed-policy.md) that turns updates off (`"limits": { "updates": { "mode": "off" } }`). Clients' update prompts skip the server, and the server refuses `t3 update` and update requests from clients, both of which would install upstream's build. The update script does not use either path.
- The server is not linked to T3 Connect. Local builds have no Clerk or relay configuration (the release job injects those), so a fork build cannot serve T3 Connect.

## Updating the server

Updates are manual. Run them after merging upstream and pushing `personal`, or after any other change to `personal` the server should pick up.

1. Back up the runtime the service runs now. When a new version starts, the server deletes the other runtimes in `~/.t3/runtime/versions/`, so this copy is the only way back to the old build without rebuilding it:

   ```sh
   ssh minix 'v=$(sed -n "s/.*\"activeVersion\": *\"\([^\"]*\)\".*/\1/p" ~/.t3/runtime/service-state.json) &&
     mkdir -p ~/.t3/runtime-backups &&
     cp -a ~/.t3/runtime/versions/$v ~/.t3/runtime-backups/$v-$(date +%Y%m%d-%H%M%S)'
   ```

2. Back up the database. A new version can migrate it, and an older build cannot open a migrated database. The SQLite backup API takes a consistent copy while the server keeps running (the server has no `sqlite3` CLI, so this uses Node's built-in `node:sqlite`):

   ```sh
   ssh minix 'd=~/.t3/runtime-backups/userdata-$(date +%Y%m%d-%H%M%S) && mkdir -p $d &&
     cp -p ~/.t3/userdata/settings.json $d/ &&
     cd ~/dev/t3code && ~/.vite-plus/bin/vp exec node -e "
       const s = require(\"node:sqlite\");
       const src = new s.DatabaseSync(process.env.HOME + \"/.t3/userdata/statev2.sqlite\", { readOnly: true });
       s.backup(src, process.argv[1]).then(() => console.log(\"backed up\"));
     " $d/statev2.sqlite'
   ```

3. Run the update:

   ```sh
   ssh minix '~/dev/t3code/scripts/personal-update-server.sh'
   ```

[`scripts/personal-update-server.sh`](../../scripts/personal-update-server.sh) pulls `personal`, builds the CLI archive, smoke-tests it, and installs it as `~/.t3/runtime/versions/<version>`. A runtime already in that folder moves to `~/.t3/runtime-backups/`. When the version is the one the service runs, the script restarts the service. When the version is new, the new runtime's own `t3 service install` points the unit and the service state at it, and the script repoints `~/.local/bin/t3`. If the service does not stay up and answer HTTP, the script returns to the previous runtime. A run takes a couple of minutes and drops the server for under a minute, which interrupts running turns.

The script downloads upstream's release archive of the same version only to take its prebuilt resource monitor, a Rust binary, so the fork's version must match a stable upstream release. Every fold of a release tag does.

## Rules

- Never remove the managed policy to run `t3 update` or accept a client's update prompt. Both install upstream's build, which breaks the desktop diff panel.
- Build from the repo root. The single executable must embed the Node that the root `package.json` pins, and `vp` selects a different Node inside `apps/server`.
- Each update leaves backups of a few hundred MB each in `~/.t3/runtime-backups/`. Delete old ones by hand.

## Rolling back by hand

Restoring the runtime alone is enough unless the new version migrated the database. Restore both when the old build fails to start with a migration error, or when in doubt. Restoring the database loses every change made since the backup.

1. Stop the service: `systemctl --user stop t3code.service`. If restarts hit the unit's start limit, clear it with `systemctl --user reset-failed t3code.service`.
2. Restore the runtime. Move the bad runtime out of `~/.t3/runtime/versions/`, then move the backup into `~/.t3/runtime/versions/<its version>` (drop the date suffix).
3. Restore the database if needed. Move `statev2.sqlite`, `statev2.sqlite-wal`, and `statev2.sqlite-shm` out of `~/.t3/userdata/`, then copy the backup's `statev2.sqlite` in.
4. If the restored runtime has a different version than the one the service ran, point the service and the launcher at it:

   ```sh
   ~/.t3/runtime/versions/<version>/t3 service install --base-dir ~/.t3 --allow-downgrade
   ln -sfn ~/.t3/runtime/versions/<version>/t3 ~/.local/bin/t3
   ```

   Otherwise start it with `systemctl --user start t3code.service`.

Without a runtime backup, rebuild the old version instead: check out the commit of its fold on `personal` on the server and run the update script from that checkout.

Check the result with `systemctl --user status t3code.service` and `tail ~/.t3/userdata/logs/boot-service.log`.
