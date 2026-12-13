import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { featureGroups, features, releases } from "@/lib/pace-updates";

export const Route = createFileRoute("/_authenticated/updates")({
  staticData: { sitemap: false },
  head: () => ({ meta: [{ title: "Updates — Pace" }] }),
  component: UpdatesPage,
});

const dateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});

function UpdatesPage() {
  return (
    <div>
      <header className="page-intro mb-7 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1>Updates</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            See what changed and find tools you can use today.
          </p>
        </div>
        <a
          className="text-sm font-medium text-primary underline underline-offset-4"
          href="#features"
        >
          Explore features
        </a>
      </header>

      <section aria-labelledby="release-heading" className="page-section space-y-4 p-4 sm:p-5">
        <h2 id="release-heading" className="text-lg font-semibold">
          What’s new
        </h2>
        <div className="divide-y divide-border">
          {releases.map((release) => (
            <article
              key={`${release.date}-${release.title}`}
              className="grid gap-1 py-4 first:pt-0 last:pb-0 sm:grid-cols-[8rem_1fr] sm:gap-4"
            >
              <time dateTime={release.date} className="pt-0.5 text-sm text-muted-foreground">
                {dateFormat.format(new Date(release.date))}
              </time>
              <div>
                <h3 className="font-semibold">{release.title}</h3>
                <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
                  {release.changes.map((change) => {
                    const feature = change.feature && features[change.feature];
                    return (
                      <li key={change.text}>
                        {change.text}
                        {feature && (
                          <>
                            {" "}
                            <Link
                              className="font-medium text-primary underline underline-offset-4"
                              {...feature.destination}
                            >
                              Open {feature.name}
                            </Link>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section
        id="features"
        aria-labelledby="feature-heading"
        tabIndex={-1}
        className="mt-8 scroll-mt-4"
      >
        <h2 id="feature-heading" className="mb-4 text-lg font-semibold">
          Explore features
        </h2>
        <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {featureGroups.map((group) => (
            <section key={group.name} className="page-section px-4 py-4 sm:px-5">
              <h3 className="mb-2 font-semibold">{group.name}</h3>
              <ul className="divide-y divide-border">
                {group.features.map((id) => {
                  const feature = features[id];
                  return (
                    <li key={id}>
                      <Link
                        {...feature.destination}
                        aria-labelledby={`feature-${id}`}
                        aria-describedby={`feature-description-${id}`}
                        className="group block rounded-md py-3 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        <span
                          id={`feature-${id}`}
                          className="flex items-center justify-between gap-2 text-sm font-semibold group-hover:text-primary group-hover:underline group-hover:underline-offset-4"
                        >
                          {feature.name}
                          <ArrowRight
                            aria-hidden="true"
                            className="size-4 shrink-0 text-muted-foreground group-hover:text-primary"
                          />
                        </span>
                        <span
                          id={`feature-description-${id}`}
                          className="mt-1 block text-sm text-muted-foreground"
                        >
                          {feature.description}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </section>
    </div>
  );
}
