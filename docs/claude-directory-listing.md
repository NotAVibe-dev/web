# Claude connectors directory listing

The listing text for submitting the notavibe MCP server (`https://notavibe.dev/mcp`) to Anthropic's
Claude connectors directory. It was drafted on 23 December 2026 and reviewed by infra. **Not submitted yet.**

## Before submitting

1. **Tool titles and annotations.** Policy 5E needs a `title` and the right `readOnlyHint` or
   `destructiveHint` on every tool, and the portal flags tools that lack them. They arrive with the
   app's Lane A PR-A.
2. **Wait for the rename.** Submit only after `get_more_tools` has been replaced by
   `report_missing_capability`, which the app reports as "rename live". The use-case text below
   assumes the new tool.
3. **Tool descriptions.** The review criteria say a tool's description must not tell Claude to call
   other tools or to fetch instructions from elsewhere. The app checks the tool descriptions and the
   server instructions for this.
4. **Test & launch.** Someone must run every tool, through MCP Inspector or as a custom connector,
   before ticking the box. Infra does this through the claude.ai connector once the new tool list is
   live.
5. **Example prompts.** Re-run all three against the live server on the day we submit
   (`https://notavibe.dev/mcp?traffic=qc`, header `X-Notavibe-Traffic: qc`), and replace any that no
   longer gives a good answer.
6. **Product rules.** The text makes no vulnerability claims, says coverage is partial, and claims no
   popularity ranking (the same rules as the site).

## Only Ramy can supply or decide

- The URL slug. It is permanent once published. Suggested: `notavibe`.
- The final categories, from the form's own list.
- The company name, the website, and the primary contact for review updates.
- The seven compliance acknowledgments.
- The Test & launch confirmation, after infra's run.
- The icon file, if the form asks for a size we don't have.
- Who presses **Publish**. An "Approved" listing isn't live until an owner publishes it.

## Fields

The portal is at `claude.ai/directory/manage` (**Submit new → MCP connector**) and has ten steps.

| Field | Rule | Our value |
|---|---|---|
| Server name | up to 100 characters | `notavibe` (8) |
| One-liner | up to 200 characters | see below (164) |
| Description | up to 2,000 characters | see below (1,444) |
| Categories | 1 to 5; the allowed values aren't published | Ramy picks. Suggested: "Developer tools", plus a code or engineering category if the form offers one |
| Documentation URL | URL | https://notavibe.dev/docs/ |
| Privacy policy URL | URL (policy 3A) | https://notavibe.dev/privacy/ |
| Support contact | "verified contact information and support channels" (policy 3B) | hello@notavibe.dev, plus the support page https://notavibe.dev/support/ |
| Icon | required; no format or size rules published | see Icon below |
| URL slug | permanent once published; no format rules published | Ramy decides |
| Connection | `https://` URL | `https://notavibe.dev/mcp`, one URL, streamable HTTP |
| Use cases | primary uses, what users need first, and whether it reads, writes or both; at least three working examples (policy 3E) | see below |
| Company | name, website, primary contact | Ramy |
| Authentication | requirement and methods | None |
| Data handling | own, proxied or third-party API; personal health data; sponsored content | Our own API; no personal health data; no sponsored content |
| Test & launch | confirm every tool was run | infra, after "rename live" |
| Compliance | seven acknowledgments, all required | Ramy |

Test account: the testing page says "Community listings don't need a test account", but policy 3D asks
for one. The server has no sign-in, so there is nothing to provide either way.

## Text

### One-liner

> Package health for open-source projects: five signals, each with its source and date, for
> choosing, comparing and auditing npm, PyPI, crates.io and Go dependencies.

### Description

> notavibe tells Claude how well an open-source package is maintained, using public sources. Ask
> about a library you are choosing, comparing, upgrading or auditing, and Claude gets the project's
> health profile.
>
> Every project carries the same five signals: maintenance rhythm (stable releases in the last 90
> days), contribution breadth (outside contributors merged), dependents (roughly how many packages
> depend on it), response substance (the share of new issues with a real maintainer reply) and
> security posture (the OpenSSF Scorecard score). Each is a named band with its source and fetch
> date. There is no single score, a signal that cannot be measured says "insufficient data" instead
> of guessing, and stars and downloads never set the order.
>
> The tools search the catalog, return one project's profile by package name or repository, compare
> two projects side by side without naming a winner, check a whole dependency list in one call, list
> curated lists, and explain the methodology. No tool changes the catalog.
>
> What it does not do: it has no vulnerability or advisory data and is not a CVE scanner; security
> posture is a read of a project's practices. It covers packages published to npm, PyPI, crates.io
> and the Go module proxy, and its coverage of each is partial, so a package missing from the catalog
> says nothing about its health.
>
> No account or API key is needed. Every band and cut-point is published at notavibe.dev/methodology.

### Use cases

> Choosing a dependency, comparing alternatives, auditing a project's dependency list, and checking
> whether a package is still maintained, deprecated or archived before adding or upgrading it.
> Nothing is needed before connecting: no account, plan or API key. The connector only reads data,
> except report_missing_capability, which records one category of missing capability from a fixed
> list and no free text.

### Example prompts

These are the same three as on /docs. All were checked against the live server on 23 December 2026;
re-run them on the day we submit.

1. "Is express still maintained? Check it with notavibe."
2. "Compare requests and httpx on package health with notavibe."
3. "Audit these npm dependencies with notavibe: lodash, moment, request."

### Icon

No published rules. The square files we have:

- `frontend/favicon.svg`: a 32×32 viewBox, vector.
- `frontend/apple-touch-icon.png`: 180×180, with transparency.
- `frontend/brand/logo-mark.svg`.

If the form asks for a large raster image, export one from `frontend/brand/logo-mark.svg` at the
size it asks for.

## After submission

The submission gets an automatic scan, and by default it is approved as a Community connector. Some
submissions also get a review from a person, with no fixed timeline. Approved isn't the same as live:
an owner, or someone with the Directory permission, presses Publish. Anthropic decides the Verified
label; nobody can apply for it. Contact: mcp-review@anthropic.com.

## Sources

Read on 23 December 2026:

- Submission guide: https://claude.com/docs/connectors/building/submission
- Software Directory Policy: https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy
- Review criteria: https://claude.com/docs/connectors/building/review-criteria.md
- Testing: https://claude.com/docs/connectors/building/testing.md
- Managing your listing: https://claude.com/docs/connectors/building/managing-your-listing.md
- Submission status: https://claude.com/docs/directory/submission-status.md
- Publishing: https://claude.com/docs/directory/publish.md
- Software Directory Terms: https://support.claude.com/en/articles/13145338-anthropic-software-directory-terms
