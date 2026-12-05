-- Gullak never stores SMS text.
-- The iPhone Shortcut's text is read in memory by the ingest function; the Android app reads the SMS on the
-- phone and sends only the payment. sms_inbox keeps one row per bank SMS: when it came and what happened
-- to it (parsed, duplicate, ignored, unrecognised), never the message. This deletes every SMS text
-- stored so far.

alter table public.sms_inbox drop column body;

comment on table public.sms_inbox is
  'One row per bank SMS: when it arrived and what happened to it. The SMS text is never stored.';
