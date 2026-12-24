/* Portfolio contact form handler (Cloudflare Worker).
   Receives the form from ghatoleaakruti.github.io and emails it to me through Resend.
   Secrets (set with `wrangler secret put`, never stored in this repo):
     RESEND_API_KEY  Resend API key with sending access
     TO_EMAIL        the address that receives messages (my Resend account email) */

const LIMITS = { name: 100, email: 200, message: 3000, body: 10000 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const originOk = allowed.includes(origin);

    const cors = originOk
      ? {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
          Vary: 'Origin',
        }
      : { Vary: 'Origin' };

    const reply = (status, body) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json', ...cors },
      });

    // CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: originOk ? 204 : 403, headers: cors });
    }
    if (request.method !== 'POST') {
      return reply(405, { error: 'Only POST requests are accepted.' });
    }
    if (!originOk) {
      return reply(403, { error: 'Requests from this site are not allowed.' });
    }

    // Basic rate limiting: a few messages per minute per IP address.
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (env.CONTACT_LIMITER) {
      const { success } = await env.CONTACT_LIMITER.limit({ key: ip });
      if (!success) {
        return reply(429, { error: 'Too many messages. Wait a minute, then send again.' });
      }
    }

    if (!(request.headers.get('Content-Type') || '').includes('application/json')) {
      return reply(415, { error: 'The form must be sent as JSON.' });
    }

    const raw = await request.text();
    if (raw.length > LIMITS.body) {
      return reply(413, { error: 'The message is too long.' });
    }

    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return reply(400, { error: 'The form data could not be read.' });
    }

    // Honeypot: real people never fill this hidden field. Pretend success, send nothing.
    if (data.company) {
      return reply(200, { ok: true });
    }

    const name = String(data.name ?? '').trim();
    const email = String(data.email ?? '').trim();
    const message = String(data.message ?? '').trim();

    if (!name) return reply(400, { error: 'Your name is missing.' });
    if (name.length > LIMITS.name) return reply(400, { error: 'Your name is longer than 100 characters.' });
    if (!email || email.length > LIMITS.email || !EMAIL_RE.test(email)) {
      return reply(400, { error: 'The email address isn’t valid.' });
    }
    if (message.length < 10) return reply(400, { error: 'The message is shorter than 10 characters.' });
    if (message.length > LIMITS.message) return reply(400, { error: 'The message is longer than 3,000 characters.' });

    if (!env.RESEND_API_KEY || !env.TO_EMAIL) {
      console.error('Missing RESEND_API_KEY or TO_EMAIL secret');
      return reply(500, { error: 'The form is not configured.' });
    }

    // Line breaks in a subject line could inject email headers, so flatten them.
    const safeName = name.replace(/[\r\n]+/g, ' ');

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'Portfolio contact form <onboarding@resend.dev>',
        to: [env.TO_EMAIL],
        reply_to: email,
        subject: `Portfolio message from ${safeName}`,
        text: `Name: ${safeName}\nEmail: ${email}\n\n${message}`,
      }),
    });

    if (!res.ok) {
      console.error('Resend error', res.status, await res.text());
      return reply(502, { error: 'The email service didn’t accept the message.' });
    }

    return reply(200, { ok: true });
  },
};
