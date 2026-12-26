# Linen — Home Assistant Add-on Documentation

Linen runs entirely on your Home Assistant OS host with a single SQLite WAL database (`/data/linen.db`) included automatically in HAOS backups.

## Configuration Options

| Option | Description | Default |
| :--- | :--- | :--- |
| `timezone` | IANA timezone for local day boundaries & routine resets | `America/New_York` |
| `primary_member_name` | Display name for the primary household member | `Me` |
| `partner_member_name` | Display name for the partner household member | `Partner` |
| `primary_notify_service` | Optional HA `notify.*` service name (without `notify.` prefix, e.g. `mobile_app_phone`) | `""` |
| `partner_notify_service` | Optional HA `notify.*` service name for partner nudges | `""` |

## Remote Access via Cloudflare Tunnel + Zero Trust Access

Because the repository URL is `https://github.com/eblatner-arch/linen` (no trailing slash), Home Assistant computes the add-on's internal Docker hostname as `6bd7b11a-linen`.

1. In Home Assistant, open **Linen → Info** and confirm the **Hostname** (expected: `6bd7b11a-linen`).
2. In your Cloudflare Tunnel ingress configuration, route your subdomain to the add-on container:
   - `tasks.eblatner.com` → `http://6bd7b11a-linen:8000`
   - Do **not** use `localhost` inside Cloudflared — always use the add-on hostname.
   - Host LAN port `8000/tcp` is disabled by default; local access goes through HA **Ingress** behind HAOS auth.
3. Protect `tasks.eblatner.com` with a **Cloudflare Zero Trust Access** self-hosted application using Google SSO and allow only your household emails.
4. On iPhone: open `https://tasks.eblatner.com` in Safari, sign in via Google SSO, then tap **Share → Add to Home Screen** for a full-screen standalone PWA.
