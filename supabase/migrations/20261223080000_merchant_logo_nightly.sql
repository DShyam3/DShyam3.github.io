-- Fetch logos for new merchants every night, twenty minutes after the 05:00
-- bank sync that brings them in. Until now only a sync pressed in the app did.
-- Same Vault-held key as truelayer-daily-sync (20260908200000).

SELECT cron.unschedule('merchant-logo-nightly')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'merchant-logo-nightly');

SELECT cron.schedule(
  'merchant-logo-nightly',
  '20 5 * * *',
  $job$
  SELECT net.http_post(
    url := 'https://yvtiybyuifkiwyrnjebe.supabase.co/functions/v1/merchant-logo-cache',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'service_role_key')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000
  ) AS request_id;
  $job$
);

COMMENT ON TABLE "public"."finance_merchant_logos" IS
    'Index of cached merchant logos in the merchant-logos bucket. A row with a NULL storage_path is a recorded miss: no source had a logo, and the resolver asks again after 30 days.';
