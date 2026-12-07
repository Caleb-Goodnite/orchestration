# Using Orchestra

One laptop runs the **server**. Everyone (the server laptop too, if it has
Claude) joins as a **worker** with their own Claude account. You type jobs into
the dashboard; each one goes to a free Claude, or queues on whichever will be
free soonest. When a job finishes, the orchestrator briefs the other Claudes.

## Everyone needs

- A Mac or Linux laptop on the same Wi-Fi as the server laptop
- Node 18 or newer (`node -v`), from https://nodejs.org
- Claude Code installed and logged in (`claude --version`), for workers
- Their own copy of the project you're all working on (for example `git clone` it)
- This folder, unzipped anywhere

## 1. Server laptop

Open Terminal in this folder and run, with any password you choose:

```sh
./host.sh pick-a-password
```

The first run installs the dashboard (needs internet). It then prints the
dashboard address and the join command. Leave the window open; Ctrl-C stops it.

## 2. Everyone joins

Open Terminal in this folder and run the command the server printed, ending
with the path to your copy of the project:

```sh
./join.sh <server-ip> <password> <your-name> ~/path/to/project
```

Answer **y** when asked whether Claude may edit files there, or jobs can only
read and answer. Leave the window open; Ctrl-C leaves.

## 3. Use it

Open the dashboard address in any browser on the Wi-Fi (laptop, phone, iPad).
Type a job, pick a model, press Enter.

To see who's connected from a Terminal: `./status.sh <server-ip> <password>`.
Add `--ping` to send a tiny job and check a worker answers.

## Good to know

- Each laptop edits **its own copy** of the project. Changes aren't shared
  automatically; only the orchestrator's briefings are. Push and pull with git
  as you normally would, and give people separate parts of the project.
- One job at a time per laptop. Restarting the server clears the job list.
- Jobs running longer than 30 minutes are handed to another worker.
- Anyone on the Wi-Fi with the password can send jobs.

## If something goes wrong

- **Can't reach the server:** same Wi-Fi? Is `./host.sh` still running? Some
  guest or office networks block laptops from talking to each other; a phone
  hotspot works instead.
- **Jobs finish but change nothing:** that person answered `n`. Ctrl-C and run
  `./join.sh` again.
- **Server log:** `logs/server.log` on the server laptop.
- **Worker problems:** that person's Terminal window.
