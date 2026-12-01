# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **src/app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Other setup steps

- To set up ESLint for linting, run `npx expo lint`, or follow our guide on ["Using ESLint and Prettier"](https://docs.expo.dev/guides/using-eslint/)
- If you'd like to set up unit testing, follow our guide on ["Unit Testing with Jest"](https://docs.expo.dev/develop/unit-testing/)
- Learn more about the TypeScript setup in this template in our guide on ["Using TypeScript"](https://docs.expo.dev/guides/typescript/)

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.

## Backend server

The backend runs on one home server: one uvicorn process reached through a Cloudflare Tunnel, which handles TLS and needs no open ports (it works behind CGNAT). Files are in `backend/deploy/`.

1. Install `uv` at `/usr/local/bin/uv` with `curl -LsSf https://astral.sh/uv/install.sh | sudo env UV_INSTALL_DIR=/usr/local/bin UV_NO_MODIFY_PATH=1 sh` (the default installer puts it in your home folder, where root and the timer can't find it), and Node system-wide in `/usr/bin` or `/usr/local/bin` (yt-dlp uses Node for YouTube's JavaScript challenge; the service can't see a Node installed in a home folder, such as with nvm).
2. Clone the repo to `/opt/musika`, then run `UV_PYTHON_INSTALL_DIR=/opt/musika-python uv sync --no-dev --directory /opt/musika/backend` as root. The variable keeps any Python that uv downloads out of `/root`, where the service user can't read it.
3. Create the service user and its group: `useradd --system --no-create-home --user-group --shell /usr/sbin/nologin musika`.
4. Run `install -d -m 755 /etc/musika`, then create `/etc/musika/backend.env` from `backend/.env.example`, owned by root with mode `600`. Make the key with `openssl rand -base64 32`. Share it only with the people who use the app.
5. Copy `musika-backend.service`, `musika-ytdlp-upgrade.service` and `musika-ytdlp-upgrade.timer` to `/etc/systemd/system/`, then run `systemctl daemon-reload` and `systemctl enable --now musika-backend.service musika-ytdlp-upgrade.timer`.
6. Add your domain to Cloudflare. In the Zero Trust dashboard, go to Networks → Tunnels, create a Cloudflared tunnel, and run the Debian install commands it shows on the server. Add a public hostname (for example `musika.<your domain>`) with service type `HTTP` and URL `127.0.0.1:8000`.
7. Check: `curl https://<your domain>/health` returns `{"status":"ok"}`.

### Automatic deploys

`.github/workflows/deploy-backend.yml` redeploys the backend when a push to `main` changes `backend/`, or when run by hand from the Actions tab. It runs on a GitHub self-hosted runner on the home server, which connects out to GitHub, so it works behind CGNAT. The runner can run one command as root: `backend/deploy/musika-deploy`, which resets `uv.lock`, pulls `main`, syncs dependencies and restarts the service.

1. Give root read-only access to the repository: run `install -d -m 700 /root/.ssh` and `ssh-keygen -t ed25519 -N '' -f /root/.ssh/musika_deploy` as root, add `/root/.ssh/musika_deploy.pub` under the repository's Settings → Deploy keys (read access only), and add to `/root/.ssh/config`:
   ```
   Host github.com
     IdentityFile /root/.ssh/musika_deploy
     IdentitiesOnly yes
   ```
   Then run `ssh-keyscan github.com >> /root/.ssh/known_hosts`, and make sure the clone pulls over SSH: `git -C /opt/musika remote set-url origin git@github.com:seodowa/musika.git`. `/opt/musika` must be owned by root (it is, if you cloned it as root in step 2 of Backend server): the deploy runs git as root, and git refuses a repository another user owns.
2. Pull this setup once by hand: `git -C /opt/musika pull --ff-only origin main` as root.
3. Create the runner user: `useradd --system --create-home --shell /bin/bash github-runner`.
4. In the repository settings, go to Actions → Runners → New self-hosted runner, pick Linux, and run its download and `config.sh` commands as `github-runner` in that user's home (open a shell with `sudo -iu github-runner`). When `config.sh` asks for labels, add `musika-server`. Then install it as a service: `sudo ./svc.sh install github-runner` and `sudo ./svc.sh start`.
5. Install the deploy script owned by root, so the runner can't change it: `install -o root -g root -m 755 /opt/musika/backend/deploy/musika-deploy /usr/local/sbin/musika-deploy`. Copy the updated `musika-ytdlp-upgrade.service` to `/etc/systemd/system/` and run `systemctl daemon-reload`; both now share one lock. Repeat this step when either file changes in the repository.
6. Allow only that command, with no arguments: run `visudo -f /etc/sudoers.d/musika-deploy` and add `github-runner ALL=(root) NOPASSWD: /usr/local/sbin/musika-deploy ""`.
7. Check: in the Actions tab, run "Deploy backend" by hand. Both steps go green.

Keep the repository private while the runner is installed, and give write access only to people you trust with the server. A self-hosted runner runs workflow code on the server. This workflow triggers only on pushes to `main` and by hand, but a change to any workflow that sets `runs-on: self-hosted` would also run there, so review workflow changes before merging. A deploy keeps yt-dlp at its newest version, like the weekly timer.

uvicorn listens on `127.0.0.1:8000` only and trusts `X-Forwarded-For` only from `cloudflared` on the same machine, so the rate limit counts each phone's own address. Cloudflare decrypts the traffic at its edge, so it can see the API key and every request. The timer upgrades yt-dlp weekly and restarts the backend, because YouTube changes break old yt-dlp versions; the upgrade changes `uv.lock` on the server.
