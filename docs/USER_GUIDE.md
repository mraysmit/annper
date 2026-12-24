# annper user guide

**Version 1.1 · Prototype and deployment guide · Updated 24 December 2026**

The [controlled document register](controlled/annper-document-control.md#3-document-register) governs scope, precedence and approvals. This working document records no new approvals. Use the local prototype to explore Workspace and Studio. The deployment procedures below describe the planned application lifecycle.

**Contents**

- [Start the prototype](#start-the-prototype) · [Live automatic demo](#live-automatic-demo) · [Application deployment](#application-deployment) · [1. Summary](#1-summary)
- [2. Terms](#2-terms) · [3. Who does what in annper Studio](#3-who-does-what-in-annper-studio) · [4. Before the first deployment: platform prerequisites](#4-before-the-first-deployment-platform-prerequisites) · [5. First deployment of an application](#5-first-deployment-of-an-application)
- [6. Subsequent deployments](#6-subsequent-deployments) · [7. What happens in annper Workspace when a version is published](#7-what-happens-in-annper-workspace-when-a-version-is-published) · [8. Common access changes](#8-common-access-changes) · [9. Removing access urgently](#9-removing-access-urgently)
- [10. Rollback, withdrawal, and retirement](#10-rollback-withdrawal-and-retirement) · [11. Checklist before publishing](#11-checklist-before-publishing) · [12. Open decisions that affect deployment](#12-open-decisions-that-affect-deployment) · [13. Where each rule is defined](#13-where-each-rule-is-defined)

## Start the prototype

Open [Workspace](../prototype/annper-web-mockup.html) to explore the sample applications, then [Studio](../prototype/annper-admin-mockup.html) to inspect the configuration behind them. Work with sample records only. These pages demonstrate interactions in memory. They do not connect to a live business database.

1. In Workspace, open **Daily work → Order register**. Filter the list and inspect a record. Check the available commands before switching identity.
2. Open **Customer records** in a separate view. Compare the editor's available actions with those of a reader. Return to the original view and check the filter and selection.
3. In Studio, open the application catalogue and inspect a screen, its fields, actions and lookups. Review the proposed change and its impact before publishing. Cancel to leave the current version in place.

## Live automatic demo

On Windows, double-click [Start-Annper-Demo.cmd](../Start-Annper-Demo.cmd)
with Node.js 22 or newer and Chrome or Edge installed. From a terminal
with `ANNPER_BROWSER` set, use `node tests/browser/run.cjs --demo`.

The browser opens the ordinary Workspace and Studio pages in a temporary
profile. Watch the pointer, click ring, typing and result captions. The
journey uses the visible Prototype tools to simulate service failures and
switches sample identities in Studio. It cancels at the publication dialog.
The prototype uses in-memory sample data.

Choose **Topics** (Alt+G) to jump to any of 10 examples. The menu pauses
playback. Click a topic, press 1–9 or 0 for the last one, or press Escape
to return. Changing topics opens a fresh sample page, closes the previous
one and continues from there. In-memory edits stay with their example.

| Topic | Start ID | What you can watch |
|---|---|---|
| 1 | `orders` | Inspect and filter orders, choose a customer, create and remove a temporary customer |
| 2 | `tools` | Pin a shortcut, save and reuse a filter, search, sort, group and acknowledge messages |
| 3 | `stock` | Update stock, assign a product and inspect the regional tree |
| 4 | `analysis` | Fix an invalid rate, run repricing, filter a chart and prepare an export |
| 5 | `risk` | Switch application, edit a risk and compare a passing limit check with a breach |
| 6 | `recovery` | Resolve conflicting edits and retry an uncertain save safely |
| 7 | `design` | Change shell options, create and preview navigation, rename a field and check its audit trail |
| 8 | `data` | Check a connection, edit query and export settings, fix a duplicate code and compare versions |
| 9 | `access` | Create and assign a draft role, inspect Studio identities, applications and system settings |
| 10 | `release` | Rename a screen, validate, record three sample reviews and cancel at confirmation |

For example, `node tests/browser/run.cjs --demo --topic stock` starts at
inventory and continues through the remaining topics. The 35 chapters
exercise all nine sample Workspace screens and visit all 18 Studio pages.
Printing, detached windows, scheduling, rollback and retirement remain
outside the tour. See the [coverage notes](TECHNICAL_DESIGN.md#live-browser-journey).

Choose **Pause** (Alt+P), **Next step** (Alt+N), or the speed button.
**Take over** (Alt+T) ends automation and leaves the application usable.
Close the demo browser when finished. Run the launcher again to start over.
The [earlier player](../prototype/annper-demo.html) is preserved for reference.

[Accessibility walkthrough and remaining checks](../docs/reviews/2026-12-19-usability/index.html#assistive)

## Application deployment

This guide summarizes the controlled documents listed in [document
control](controlled/annper-document-control.md). Those documents govern if wording differs.

## 1. Summary

- Deploying means **publishing a version of one application's configuration**. annper Studio and annper Workspace are two front ends of one platform, so nothing is copied from one to the other. annper Workspace always applies the version of each application that is currently published.
- An application configuration is self-contained. Its **application roles** and **application users** are part of it and are deployed with it. Nothing is shared between applications.
- A change to roles or users is made in the application's draft. It has no effect in annper Workspace until that draft is validated, approved, and published.
- Who may carry out each step in annper Studio is decided by **Studio roles**, which have nothing to do with any application.

## 2. Terms

| Term | Meaning |
|---|---|
| Application configuration | Everything that defines one business application: its properties, navigation, screens, DataClasses, connections, value lists, reports, application roles, and application users |
| Application role | A named set of permissions on that application's screens, commands, and fields |
| Application user | A person allowed to use that application. The entry holds the person's identity-provider subject, whether they are active, the application roles they hold, whether this application opens first for them, and any per-screen overrides. It holds no password |
| Draft | The editable version of an application configuration |
| Candidate | A validated draft with a fixed digest, waiting for approval |
| Published version | The version annper Workspace applies. Each application has exactly one at a time |
| Studio user, Studio role | A person who works in annper Studio, and the fixed platform role that says what they may do there |

## 3. Who does what in annper Studio

| Studio role | Part in a deployment |
|---|---|
| Platform administrator | Appoints Studio users by granting Studio roles. Each grant needs the approval of a second platform administrator |
| Configurator | Creates the application. Edits everything in the draft except connections, roles, and users. Validates, publishes, rolls back, and retires |
| Database owner | Edits the draft's connections |
| Security administrator | Edits the draft's application roles and application users |
| Approver | Approves the candidate. An approver cannot approve a draft they edited |

The reference prototype asks for Product, Security and Test reviews. In the first production slice, each changed area needs an independent approval for the exact candidate. An edit invalidates those approvals. See [the publication review decision](controlled/annper-architecture-decisions.md#adr-019--publication-reviews).

## 4. Before the first deployment: platform prerequisites

These are done once for each environment.

Outside annper Studio, by a controlled deployment change:

1. Deploy the platform, with its platform store on a qualified database engine, and register it with the organization's identity provider.
2. Name the bootstrap platform administrators in deployment configuration, by identity-provider subject. Name at least two. Name three if a platform administrator is also to hold another Studio role, because a grant needs an approver who is neither the proposer nor the recipient.

In annper Studio:

3. The platform administrators sign in and grant the Studio roles the work needs: a configurator, a security administrator, a database owner, and approvers. Appoint enough approvers that every approval can be given by someone who did not edit the draft.

## 5. First deployment of an application

| Step | Who | What they do | Result |
|---:|---|---|---|
| 1 | Configurator | Creates the application configuration | A first draft exists. Nothing is published, so nobody can start the application in annper Workspace |
| 2 | Configurator | Builds the application: properties, navigation, screens, DataClasses, value lists, reports | The draft describes the application |
| 3 | Database owner | Registers each connection: a logical ID, a provider from the registered catalogue, and a secret reference | The draft names its connections. It holds no endpoint and no secret value |
| 4 | Operations (outside annper Studio) | Maps each logical connection to its endpoint, pool, and secret in deployment configuration | The connections can be resolved in this environment |
| 5 | Security administrator | Creates the application roles and sets what each may do on each screen, with any field policies and row scopes | The draft says what each role permits |
| 6 | Security administrator | Adds each application user: identity-provider subject, name, active state, the roles held, and whether this application opens first for that person | The draft says who may use the application |
| 7 | Configurator | Runs validation | Errors block the candidate. A warning must be accepted under an approved rule |
| 8 | Approvers | Each approves the exact candidate | Any later edit cancels every approval |
| 9 | Configurator | Publishes, at once or at a scheduled time | The version is Published. annper Workspace applies it |

What validation checks about access:

- Every application role names only screens of this application.
- Every role held by a user, and every screen named in a user's override, belongs to this application.
- No identity-provider subject appears twice in the application's user list.
- Nothing refers to another application's screen, DataClass, connection, value list, report, role, or user.
- An active user who holds no role is reported as a warning, because that person could not start the application.

After step 9, a person can start the application when three things are true in the published version: they are on its user list, their entry is active, and they hold at least one of its active roles. They sign in through the organization's identity provider; the platform never holds their password.

## 6. Subsequent deployments

Publishing opens the next draft automatically, based on the version just published.

| Step | Who | What they do |
|---:|---|---|
| 1 | Whoever owns the part that changes | Edits the draft: the configurator for screens and the rest, the database owner for connections, the security administrator for application roles and application users |
| 2 | Configurator | Runs validation |
| 3 | Approvers | Approve the candidate |
| 4 | Configurator | Publishes, at once or at a scheduled time |

Until step 4, annper Workspace keeps applying the previous version. In annper Studio the Application users page shows both states side by side: whether a person can start in the version being edited, and whether they can start today under the published version.

Each application is deployed on its own. Publishing Operations Hub changes nothing in Risk & Controls.

## 7. What happens in annper Workspace when a version is published

- The switch is complete or it does not happen. People see either the previous version or the new one, never a mixture.
- Access is rechecked on every request against the newly published version. A newly added user can start at once. A user who was removed or made inactive is refused on their next request.
- Someone working in the application is told that a new version is active. Screens they open afterwards use the new version. A screen with unsaved work stays on its version while the two versions are compatible, and otherwise asks them to save, discard, or check the work again.
- Someone with unsaved work who has just lost access is given a notice and the unsaved work is discarded.

## 8. Common access changes

| Change | Where to make it | When it takes effect |
|---|---|---|
| Add a person to an application | That application's draft: add an application user and give them a role | When that application is next published |
| A person leaves or should lose access | That application's draft: make the user inactive, or remove them | When published. If it cannot wait, follow section 9 as well |
| Change which roles a person holds | That application's draft: edit the user's roles | When published |
| Change what a role permits | That application's draft: edit the application role | When published. It applies to everyone who holds the role |
| Give one person different access on one screen | That application's draft: add an override to the user, with a reason | When published |
| A person needs a second application | The second application's draft: add them there as a separate user | When the second application is published |
| Appoint someone to work in annper Studio | Studio users: propose a Studio role for them | When a second platform administrator approves. No publication is involved |

## 9. Removing access urgently

A publication takes time. When access must stop now:

1. Disable the person at the organization's identity provider. They can no longer sign in.
2. End their sessions. This takes effect on their next request.
3. Then remove them, or make them inactive, in the draft of every application that lists them, and publish each one.

Steps 1 and 2 stop the access. Step 3 makes the configuration say so.

## 10. Rollback, withdrawal, and retirement

- **Rollback** reactivates the previous version of that application and marks the failed one Withdrawn. It is a single action by the configurator and needs a reason.
- **Rollback restores access as well.** Roles and users are part of the version, so the previous user list comes back with everything else. A person removed in the withdrawn version can start the application again, and a person added in it cannot. Publish the access change again once the fault is fixed, and use section 9 in the meantime if someone must stay out.
- **A withdrawn version cannot run.** New work is refused under it. Work already accepted completes and reports its real outcome. To use its content again, copy it into a new draft and take that through validation and approval.
- **Retirement** closes a version that is no longer needed. It cannot be reactivated.

## 11. Checklist before publishing

- Validation shows no errors, and every warning is accepted for a stated reason.
- Every approval was given by someone who did not edit this draft.
- The comparison with the published version shows only the intended changes, including changes to roles and users.
- Everyone who must be able to start the application has an active entry with at least one role.
- Everyone who must not be able to start it is inactive or absent.
- Each connection in the draft has its deployment mapping in this environment.
- If the publication is scheduled, the time is one when a change of version is acceptable to the people using the application.

## 12. Open decisions that affect deployment

| Decision | Question | Effect until it is decided |
|---|---|---|
| D-024 | How does an application configuration move from one environment to another, for example from test to production? In particular, is the application user list specific to each environment, or does it move with the rest of the configuration? | This guide and the design describe publication within one environment only |

## 13. Where each rule is defined

| Topic | Controlled document and section |
|---|---|
| Versions, publication, rollback, withdrawal, retirement | [Modern web system design](controlled/annper-modern-web-system-design.md), section 11.2 |
| Validation and compilation | Design, section 11.3 |
| Approval bound to the candidate, and who may author | Design, section 11.4 |
| The application configuration as the unit of deployment | Design, section 11.7 |
| Application roles and application users | Design, section 15.6 |
| Studio roles, Studio users, and the grant rules | Design, section 15.7 |
| Connections and their deployment mapping | Design, sections 14.3 and 27.3 |
| Effect on open screens and sessions | Design, sections 7.4, 11.2, 11.5, and 15.2 |
| Publication sequence | Design, Appendix A.3 |
| Start-up, default application, overrides, last login | [Functional specification](controlled/annper-functional-specification.md), section 8 (FR-SEC-002 to FR-SEC-009) |
| Decisions and their records | [Decision register](controlled/annper-migration-master.md#7-decision-register) and [architecture decision records](controlled/annper-architecture-decisions.md) (ADR-007, ADR-008) |

The [annper Studio prototype](../prototype/annper-admin-mockup.html) shows every step of sections 5, 6, and 10 with sample data.
