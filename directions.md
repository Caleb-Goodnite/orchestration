# Directions: get Claude Orchestra connected and working

You have one **coordinator** (the boss, runs on one machine) and several
**workers** (one per Claude account, each on its own machine). You send a job,
and the least-busy worker runs it with the `claude` command.

Replace `YOUR-PASSWORD` with any word you choose. It must be the **same on
every machine**. Your coordinator may already be running with `dev-secret`.
If so, use `dev-secret` everywhere instead.

## Part A: Check what you have (steps 1-10)

1. Open the Terminal app (macOS: Cmd+Space, type Terminal, press Enter).
2. Type `node --version` and press Enter.
3. If it prints `v18` or higher (v20, v22), go on. If it says "command not found" or a lower number, install Node from https://nodejs.org and reopen Terminal.
4. Type `git --version` and press Enter. If it asks to install developer tools, accept.
5. Type `claude --version` and press Enter.
6. If `claude` is "command not found", install Claude Code on this machine (see https://docs.claude.com/en/docs/claude-code) and reopen Terminal.
7. Type `claude` and press Enter once. If it asks you to log in, log in with the Claude account this machine should use.
8. Type `/exit` (or press Ctrl+C twice) to leave Claude.
9. Repeat steps 1-8 on **every machine** that will be a worker.
10. All machines must be on the same Wi-Fi or network as the coordinator.

## Part B: Get the project folder on each machine (steps 11-18)

11. On each machine, choose where the code lives, for example your home folder.
12. In Terminal, type `cd ~` and press Enter.
13. Type `git clone https://github.com/Caleb-Goodnite/orchestration.git` and press Enter.
14. Type `cd orchestration` and press Enter.
15. Type `ls` and press Enter. You should see `package.json`, `src`, `web`, and `README.md`.
16. Type `pwd` and press Enter. Write down this path. It is your project folder.
17. If you already have the project somewhere, `cd` into it instead.
18. Check for the launcher: type `ls src`. If you see `setup.js`, go to Part C. If not, skip to Part D (manual commands).

## Part C: Use the launcher, `setup.js` (steps 19-49)

The launcher asks for every setting. It saves your answers in
`~/.claude-orchestra.json` and suggests them next time. Press Enter to accept
the value in `[brackets]`.

19. In Terminal, make sure you are in the project folder (`cd ~/orchestration`).
20. Type `npm run setup` and press Enter.
21. You see a menu: 1 coordinator, 2 worker, 3 dashboard, 4 send a job, 5 show workers, q quit.

### Start the coordinator (one machine only)

22. On the coordinator machine, type `1` and press Enter.
23. "Shared password (token)": type `YOUR-PASSWORD` and press Enter.
24. "Port": press Enter to accept `7777`.
25. It prints `Workers should use http://<some-ip>:7777`. Write that address down.
26. It then prints `[orchestra] listening on ...`. Leave this window open. Closing it stops the coordinator.
27. If it says `EADDRINUSE`, something already uses port 7777. Either use that running coordinator, or stop it (see Part G).

### Start a worker (every worker machine)

28. Open a **new** Terminal window on the worker machine (Cmd+T for a new tab).
29. `cd ~/orchestration`
30. `npm run setup`
31. Type `2` and press Enter.
32. If it warns that `claude` was not found, stop. Go back to Part A, step 6.
33. "Coordinator address": type the address from step 25, for example `http://192.168.1.20:7777`.
34. "Shared password": type the same `YOUR-PASSWORD`.
35. "Name for this worker": type a short name like `account-1`. Use a different name on each machine.
36. "Project folder Claude should work in": type the full path to the repo the jobs should change. Press Enter to use the current folder.
37. "Tags": leave empty unless you want to limit what the worker takes. Example: `frontend`.
38. "Disable Claude thinking": type `y` only if your model or gateway rejects Claude Code's `thinking` parameter. Otherwise press Enter.
39. It prints `[worker account-1] registered as ...`. Leave the window open.
40. Repeat steps 28-39 on each other account's machine.
41. If you see `401` or `unauthorized`, the password differs from the coordinator's. Rerun with the right one.
42. If you see `ECONNREFUSED` or `fetch failed`, the address is wrong or the coordinator is not running. Recheck step 25.

### Check that workers are connected

43. Open another Terminal window and `cd ~/orchestration`.
44. `npm run setup`, then type `5`.
45. Enter the coordinator address and password.
46. Each worker should show `on` next to its name.
47. If a worker shows `off`, restart it (steps 28-39).

### Send a job

48. `npm run setup`, type `4`, enter the address and password, then type what Claude should do. It prints a job id.
49. Watch the worker window. It prints `job ... done` when finished.

## Part D: Manual commands, if there is no launcher (steps 50-71)

50. On the coordinator machine: `cd ~/orchestration`
51. Run: `ORCH_TOKEN=YOUR-PASSWORD node src/server.js`
52. Leave it running. It prints `listening on http://0.0.0.0:7777`.
53. Find this machine's address: `ipconfig getifaddr en0` (macOS Wi-Fi) or `hostname -I` (Linux).
54. If the macOS command prints nothing, try `ipconfig getifaddr en1`.
55. Your coordinator address is `http://<that-ip>:7777`.
56. On a worker machine, open Terminal and `cd ~/orchestration`.
57. Run all of this as one command (the backslashes continue the line):

```sh
ORCH_SERVER=http://<coordinator-ip>:7777 \
ORCH_TOKEN=YOUR-PASSWORD \
ORCH_WORKER_NAME=account-1 \
ORCH_PROJECT=/full/path/to/project \
node src/worker.js
```

58. Use a different `ORCH_WORKER_NAME` on each machine.
59. Optional: add `ORCH_WORKER_TAGS=frontend` to limit which jobs it takes.
60. Optional: add `ORCH_CLAUDE_DISABLE_THINKING=1` if your model rejects Claude Code's `thinking` parameter.
61. Wait for `registered as ...`. Leave it running.
62. Repeat 56-61 on every worker machine.
63. Check workers from any machine:

```sh
ORCH_SERVER=http://<coordinator-ip>:7777 ORCH_TOKEN=YOUR-PASSWORD node src/cli.js workers
```

64. Send a job:

```sh
ORCH_SERVER=http://<coordinator-ip>:7777 ORCH_TOKEN=YOUR-PASSWORD \
  node src/cli.js submit "Add a README section for deploy steps"
```

65. List jobs: same prefix, then `node src/cli.js list`.
66. See one job in full: `node src/cli.js get <job-id>`.
67. Tell all workers something: `node src/cli.js broadcast "I merged the auth rewrite"`.
68. To send a job only to tagged workers, add `--tag frontend` to `submit`.
69. To avoid retyping, export once per Terminal window: `export ORCH_SERVER=http://<ip>:7777 ORCH_TOKEN=YOUR-PASSWORD`.
70. Then you can run just `node src/cli.js workers`.
71. The same commands exist as `npm run server`, `npm run worker`, and `npm run submit -- workers`.
72. Tokens set inline apply to that one command only.

## Part E: The web dashboard (steps 73-86)

73. The dashboard is optional. The coordinator must already be running.
74. Use the machine you want to browse from. `cd ~/orchestration/web`
75. Run `npm install` once and wait for it to finish.
76. Run:

```sh
ORCH_SERVER=http://<coordinator-ip>:7777 ORCH_TOKEN=YOUR-PASSWORD npm run dev
```

77. Or use the launcher: `npm run setup` in the project root, then option `3`.
78. Open http://localhost:3000 in your browser.
79. You should see workers on the left and jobs in the middle.
80. Type a task in the box at the bottom and press Cmd+Enter (Ctrl+Enter on Windows/Linux) to dispatch.
81. Click "Dark" or "Light" in the top bar to switch themes. It remembers your choice.
82. A red banner saying the coordinator rejected the request means `ORCH_TOKEN` for the dashboard does not match the coordinator's. Stop the dashboard (Ctrl+C) and restart it with the right password.
83. The password is set when the dashboard starts. Changing it in the browser does nothing.
84. The built-in simpler dashboard is at `http://<coordinator-ip>:7777/`. It has a token field where you paste the password.
85. To stop the dashboard, click its Terminal window and press Ctrl+C.
86. Port 3000 busy? Run `npm run dev -- -p 3001` and open port 3001.

## Part F: Everyday use (steps 87-94)

87. Start order: coordinator first, then workers, then the dashboard.
88. Jobs go to the online worker with the fewest running jobs.
89. Each job runs `claude -p "<your text>"` inside the worker's project folder.
90. When a job finishes, a short summary is added to other workers' `context/updates.md` so they know what changed.
91. Workers do not sync code. Each machine should `git pull` its own copy regularly.
92. The coordinator keeps jobs in memory. Restarting it clears the queue. Workers reconnect on their own within a few seconds.
93. There is no encryption. Use this only on a network you trust.
94. Change the password when you can. Restart the coordinator, every worker, and the dashboard with the new one.

## Part G: Troubleshooting (steps 95-106)

95. **"unauthorized" / 401:** the password differs between machines. Find what the coordinator uses: `ps eww -p $(lsof -tiTCP:7777 -sTCP:LISTEN) | grep -o 'ORCH_TOKEN=[^ ]*'`.
96. Use that exact value for workers, the CLI, and the dashboard.
97. **Nothing connects from another machine:** check the coordinator's address with `ipconfig getifaddr en0`. Do not use `127.0.0.1` from other machines.
98. Test reachability from a worker: `curl http://<coordinator-ip>:7777/health -H "authorization: Bearer YOUR-PASSWORD"`.
99. A JSON reply means the network is fine. No reply means a firewall or wrong IP.
100. macOS firewall: System Settings, Network, Firewall. Allow incoming connections for `node`.
101. **Jobs fail immediately:** the `claude` command is missing or not logged in on that worker. Run `claude` by hand in Terminal to check.
102. If `claude` is installed in an odd place, set `ORCH_CLAUDE_BIN=/full/path/to/claude` when starting the worker.
103. **Port 7777 in use:** find it with `lsof -nP -iTCP:7777 -sTCP:LISTEN`, then `kill <PID>`. Only kill your own orchestra processes.
104. **Port 3000 in use:** same with `3000`.
105. **A worker was renamed and shows twice:** the worker id is saved in `~/.claude-orchestra-worker-id`. Delete that file on that machine and restart the worker to get a new identity.
106. **Saved launcher answers are wrong:** delete `~/.claude-orchestra.json` and rerun `npm run setup`.
