# Run the lab server on a cloud VM (or a college server)

You need: a Linux machine (Ubuntu 22.04 or 24.04), a domain name pointing at it, and your image on GitHub.
Suggested size for 50+ students: 4 CPU cores and 4 GB RAM (an estimate - test with a real class).

## 1. Get the image onto GitHub
Push the repo. The "Build lab server image" workflow builds `ghcr.io/<owner>/<repo>:latest`.
If `docker pull` later says *denied*, open the package on GitHub (your profile > Packages > the image >
Package settings) and make it Public, or log in on the VM with a token that has `read:packages`:

    echo <TOKEN> | docker login ghcr.io -u <github-user> --password-stdin

## 2. Prepare the VM
1. Create the VM and open ports **80** and **443** in the provider firewall (not 3000).
2. Point a DNS record (for example `lab.your-domain.com`) at the public IP of the VM.
3. Install Docker, following the official guide for Ubuntu (docs.docker.com/engine/install/ubuntu).

## 3. Start it

    mkdir lab && cd lab
    # copy deploy/docker-compose.prod.yml and deploy/Caddyfile from this repo into this folder
    # edit docker-compose.prod.yml: replace OWNER/REPO (lowercase)
    # edit Caddyfile: replace lab.your-domain.com with your domain
    docker compose -f docker-compose.prod.yml up -d

Caddy gets the HTTPS certificate automatically. Open `https://lab.your-domain.com`.

## 4. Check it works
- `https://lab.your-domain.com/api/health` should show `{"ok":true,...}`.
- Log in to the faculty page, make a class link, and run a C, a Java and a Python program as a test student.

## 5. Update later

    docker compose -f docker-compose.prod.yml pull
    docker compose -f docker-compose.prod.yml up -d

## Good to know
- The compiler container sits on an internal network, so student programs cannot reach the internet.
- Watch the load during a lab with `docker stats` and
  `docker compose -f docker-compose.prod.yml logs -f lab`.
  If students see "server busy", raise `PARALLEL` (and the CPU count) or move to a bigger VM.
- Costs and free tiers differ by provider and change over time. Check the provider pricing page before creating the VM.
- To use the GitHub Pages copy of the page with this server, set `https://lab.your-domain.com/api/run`
  as the Compiler endpoint in the faculty page before generating links (HTTPS is required).
