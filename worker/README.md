# Contact form Worker

Cloudflare Worker that receives the contact form from ghatoleaakruti.github.io and emails it to me through Resend.

## What it does

- Accepts `POST` requests only, and only from the origins listed in `ALLOWED_ORIGINS` (CORS).
- Validates name (≤100 characters), email (≤200, valid format) and message (10–3,000 characters).
- Drops spam that fills the hidden `company` honeypot field.
- Rate-limits each IP address to 3 messages per minute.
- Sends a plain-text email through the Resend API, with the visitor's address as reply-to.

## Secrets

Stored in Cloudflare only, never in this repo:

| Name | Value |
| --- | --- |
| `RESEND_API_KEY` | Resend API key with sending access |
| `TO_EMAIL` | Address that receives messages (must be the Resend account email until a domain is verified) |

## Deploy

```bash
cd worker
npx wrangler login
npx wrangler deploy
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put TO_EMAIL
```

`wrangler deploy` prints the Worker URL. Put it in `FORM_ENDPOINT` in `/main.js`.

## Logs

```bash
npx wrangler tail
```
