"use client";

import { useState, type FormEvent } from "react";
import type { UiStrings } from "@/lib/ui-strings";

export default function ContactForm({ t }: { t: UiStrings }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const trimmedEmail = email.trim();
    const trimmedMessage = message.trim();
    if (!trimmedEmail || !trimmedMessage) {
      setError(t.contactRequired);
      setStatus("");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError(t.contactInvalidEmail);
      setStatus("");
      return;
    }
    setError("");
    setSending(true);
    setStatus(t.contactSending);
    try {
      const response = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: trimmedEmail, message: trimmedMessage, path: "/contact/" }),
      });
      if (!response.ok) throw new Error(`status_${response.status}`);
      setStatus(t.contactSent);
      setName("");
      setEmail("");
      setMessage("");
    } catch {
      setStatus(t.contactFailed);
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="csg-contact-form" data-shipsite-contact onSubmit={onSubmit} noValidate>
      <div className="csg-field">
        <label htmlFor="contact-name">{t.contactName}</label>
        <input
          id="contact-name"
          name="name"
          type="text"
          autoComplete="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <div className="csg-field">
        <label htmlFor="contact-email">{t.contactEmail}</label>
        <input
          id="contact-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>
      <div className="csg-field">
        <label htmlFor="contact-message">{t.contactMessage}</label>
        <textarea
          id="contact-message"
          name="message"
          rows={6}
          required
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          aria-describedby="contact-message-hint"
        />
        <p className="csg-hint" id="contact-message-hint">
          {t.contactMessageHint}
        </p>
      </div>
      {error ? (
        <p className="csg-error" role="alert">
          {error}
        </p>
      ) : null}
      <button className="csg-btn csg-btn-primary" type="submit" aria-busy={sending} disabled={sending}>
        {sending ? t.contactSending : t.contactSubmit}
      </button>
      <p className="csg-status" data-shipsite-status role="status" aria-live="polite">
        {status}
      </p>
    </form>
  );
}
