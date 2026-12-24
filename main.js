/* Aakruti Ghatole — portfolio
   Contact form: validation, submission, status messages, analytics event. */
(() => {
  'use strict';

  // Cloudflare Worker that emails form messages (see /worker).
  const FORM_ENDPOINT = 'https://portfolio-contact.aakruti.workers.dev';
  const TIMEOUT_MS = 15000;

  const form = document.getElementById('contact-form');
  if (!form) return;

  const status = document.getElementById('form-status');
  const button = form.querySelector('button[type="submit"]');
  const buttonLabel = button.textContent;

  const fields = {
    name: {
      el: form.elements.name,
      check: (v) => {
        if (!v) return 'Enter your name.';
        if (v.length > 100) return 'Shorten your name to 100 characters or fewer.';
        return '';
      },
    },
    email: {
      el: form.elements.email,
      check: (v) => {
        if (!v) return 'Enter your email address so I can reply.';
        if (v.length > 200) return 'Shorten your email address to 200 characters or fewer.';
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return 'Enter an email address in the form name@example.com.';
        return '';
      },
    },
    message: {
      el: form.elements.message,
      check: (v) => {
        if (!v) return 'Enter a message.';
        if (v.length < 10) return 'Add a little more detail (at least 10 characters).';
        if (v.length > 3000) return `Shorten your message to 3,000 characters (currently ${v.length.toLocaleString()}).`;
        return '';
      },
    },
  };

  function setFieldError(key, message) {
    const { el } = fields[key];
    const errorId = `${el.id}-error`;
    let errorEl = document.getElementById(errorId);

    if (message) {
      if (!errorEl) {
        errorEl = document.createElement('p');
        errorEl.className = 'error';
        errorEl.id = errorId;
        el.insertAdjacentElement('afterend', errorEl);
      }
      errorEl.textContent = message;
      el.setAttribute('aria-invalid', 'true');
      const describedBy = (el.getAttribute('aria-describedby') || '').split(' ').filter(Boolean);
      if (!describedBy.includes(errorId)) {
        describedBy.unshift(errorId);
        el.setAttribute('aria-describedby', describedBy.join(' '));
      }
    } else {
      if (errorEl) errorEl.remove();
      el.removeAttribute('aria-invalid');
      const describedBy = (el.getAttribute('aria-describedby') || '')
        .split(' ')
        .filter((id) => id && id !== errorId);
      if (describedBy.length) el.setAttribute('aria-describedby', describedBy.join(' '));
      else el.removeAttribute('aria-describedby');
    }
  }

  function validate() {
    let firstInvalid = null;
    for (const key of Object.keys(fields)) {
      const { el, check } = fields[key];
      const message = check(el.value.trim());
      setFieldError(key, message);
      if (message && !firstInvalid) firstInvalid = el;
    }
    return firstInvalid;
  }

  function showStatus(type, message) {
    status.className = `form-status is-${type}`;
    status.textContent = message;
  }

  function clearStatus() {
    status.className = 'form-status';
    status.textContent = '';
  }

  function setSending(isSending) {
    button.disabled = isSending;
    button.textContent = isSending ? 'Sending…' : buttonLabel;
  }

  function countSubmission() {
    if (window.goatcounter && typeof window.goatcounter.count === 'function') {
      window.goatcounter.count({
        path: 'contact-form-submitted',
        title: 'Contact form submitted',
        event: true,
      });
    }
  }

  // Clear a field's error as soon as the person fixes it.
  for (const key of Object.keys(fields)) {
    fields[key].el.addEventListener('input', () => {
      if (fields[key].el.getAttribute('aria-invalid') === 'true') {
        setFieldError(key, fields[key].check(fields[key].el.value.trim()));
      }
    });
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearStatus();

    const firstInvalid = validate();
    if (firstInvalid) {
      showStatus('error', 'Fix the highlighted fields, then send again.');
      firstInvalid.focus();
      return;
    }

    // Honeypot filled: almost certainly a bot. Pretend it worked, send nothing.
    if (form.elements.company.value) {
      form.reset();
      showStatus('success', 'Message sent. I’ll reply by email.');
      return;
    }

    if (!FORM_ENDPOINT) {
      showStatus('error', 'The contact form isn’t connected yet. Reach me on LinkedIn in the meantime.');
      return;
    }

    const payload = {
      name: fields.name.el.value.trim(),
      email: fields.email.el.value.trim(),
      message: fields.message.el.value.trim(),
      company: form.elements.company.value,
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    setSending(true);

    try {
      const response = await fetch(FORM_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      let data = {};
      try { data = await response.json(); } catch { /* non-JSON response */ }

      if (response.ok) {
        form.reset();
        showStatus('success', 'Message sent. I’ll reply by email.');
        countSubmission();
      } else if (response.status === 429) {
        showStatus('error', 'Too many messages from this connection. Wait a minute, then send again.');
      } else if (response.status === 400 && data.error) {
        showStatus('error', `${data.error} Fix it, then send again.`);
      } else {
        showStatus('error', `The message wasn’t sent (server error ${response.status}). Try again in a few minutes, or reach me on LinkedIn.`);
      }
    } catch (err) {
      if (err.name === 'AbortError') {
        showStatus('error', 'The server took too long to respond. Check your connection, then send again.');
      } else {
        showStatus('error', 'The message couldn’t reach the server. Check your internet connection, then send again.');
      }
    } finally {
      clearTimeout(timer);
      setSending(false);
    }
  });
})();
