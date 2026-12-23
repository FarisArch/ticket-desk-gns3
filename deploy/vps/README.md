# Ticket Desk on the VPS

This deployment uses the existing native OpenBot service and a separate Ticket Desk container. Run these steps on the VPS from the source root. Keep the existing site active while you verify the deployment with a copy of its database.

## Runtime configuration

Provide these values in an untracked Compose environment file:

| Variable | Value |
| --- | --- |
| `TICKET_DESK_UID`, `TICKET_DESK_GID` | Numeric IDs of the host OpenBot service user, from `id -u openbot` and `id -g openbot`. |
| `OPENBOT_AUTOMATION_DIR` | `/var/lib/openbot/.config/OpenBot/automation` on this VPS. Mount the directory so the app reads the new URL and token after OpenBot restarts. |
| `OPENBOT_SCRATCH_AGENT_ID` | `agent-6a18dca9-7d03-4c89-bfe0-5e5257e0e878`. |
| `OPENBOT_BRANCH_AGENT_ID` | Optional, the ID of a separate Small Branch agent with Local scripts enabled. |
| `TICKET_DESK_PUBLIC_ORIGIN` | Exact external HTTPS origin, with no path or trailing slash. |
| `TICKET_DESK_DATA_DIR` | Host directory writable by the configured service UID, with no unrelated data. |
| `TICKET_DESK_LIVE_CODE_FILE` | Host file containing the existing Ticket Desk access code, readable only by the intended service user and host administrators. |

The container shares host networking to reach OpenBot on loopback. The web server listens on `127.0.0.1:8097`. Point the VPS HTTPS reverse proxy at that address. Keep OpenBot and the application port on loopback. This assumes the reverse proxy runs on the VPS host or can already reach host loopback.

For a fresh install the entrypoint initializes the SQLite schema. To carry over tickets, use a consistent SQLite backup of the **Ticket Desk** D1 user database from the existing VM, including all committed WAL contents. Restore it as `tickets.sqlite` in the data directory **before** starting the container. Use a copy for verification and take a final backup after stopping writes on the old instance when cutting over. The startup check expects migrations through 0003 and adds the OpenBot claim table when needed.

```sh
docker compose --env-file /path/to/ticket-desk.env -f deploy/vps/compose.yaml up -d --build
```

## Verify before cutover

1. Open the new HTTPS URL and use **Unlock live history** with your existing access code. Check that an old live ticket appears. Guests receive a new browser session at the new domain.
2. Generate one scratch ticket and verify the delivery reaches **Lab ready** with the correct GNS3 project and topology. Respond to any agent approvals in OpenBot. Submit a test answer and verify that the feedback matches this ticket.
3. Archive the test ticket and confirm it in history. OpenBot tickets are archived in Ticket Desk. GNS3 project cleanup is manual on this deployment.
4. Retain the existing site until the new workflow and the final database restore are verified.

Old BoxCompute run IDs and assessment results are retained as history. The VPS does not replay those runs through OpenBot. A new OpenBot lab needs to be generated for a new assessment in this deployment.

Ticket Desk serializes its own submissions to each OpenBot agent. Avoid sending other prompts to the agent while it handles a Ticket Desk run. If an interrupted start stays pending, use **Retry lab setup** on that ticket and check the OpenBot conversation before attempting a new request. An ambiguous request that reaches the provider's deduplication window needs manual reconciliation.
