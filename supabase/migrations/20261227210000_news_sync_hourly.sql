-- Headlines every hour instead of every two: on a weekday most refreshes bring some.
-- Keeps the job itself, so its runs stay together in Dev.
BEGIN;

SELECT cron.alter_job(jobid, schedule := '15 * * * *')
FROM cron.job
WHERE jobname = 'news-sync';

COMMIT;
