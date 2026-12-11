-- Adds sanitized error_message and W3C trace_id columns to api_usage_events
-- so /dev can show clear failure reasons and correlate rows with Grafana LGTM.

ALTER TABLE public.api_usage_events
  ADD COLUMN IF NOT EXISTS error_message text,
  ADD COLUMN IF NOT EXISTS trace_id text;

CREATE INDEX IF NOT EXISTS api_usage_events_errors_idx
  ON public.api_usage_events (occurred_at DESC)
  WHERE outcome <> 'ok';
