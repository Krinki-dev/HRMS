BEGIN;

ALTER TABLE public.payment_webhook_events
  DROP CONSTRAINT IF EXISTS payment_webhook_events_status_check;

ALTER TABLE public.payment_webhook_events
  ADD CONSTRAINT payment_webhook_events_status_check
  CHECK (status IN ('received', 'processing', 'processed', 'ignored', 'failed'));

ALTER TABLE public.payment_webhook_events
  ADD COLUMN IF NOT EXISTS processing_started_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_payment_webhook_processing_lease
  ON public.payment_webhook_events (processing_started_at)
  WHERE status = 'processing';

COMMIT;
