/** Which build of the site this tab is running (set in vite.config.ts). */
export function BuildInfo() {
  const { commit, runId, repository, builtAt } = __BUILD__;
  const built = new Date(builtAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return (
    <p className="flex flex-wrap items-center gap-x-2 font-mono text-xs text-muted-foreground">
      <span>
        This page is version <span className="text-foreground">{commit ? commit.slice(0, 7) : 'local'}</span>, built {built}
      </span>
      {repository && runId && (
        <a
          href={`https://github.com/${repository}/actions/runs/${runId}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center rounded-sm underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          See the run
        </a>
      )}
    </p>
  );
}
