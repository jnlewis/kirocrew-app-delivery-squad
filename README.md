# Delivery Squad

An AI squad for end-to-end software delivery, from requirements to release, working
alongside your team. A Kiro Crew app.

## Install

You need [Kiro Crew](https://github.com/kirodotdev/KiroCrew) 0.14.0 or later and the
[GitHub CLI](https://cli.github.com/), installed on the machine running Kiro Crew and
signed in with `gh auth login` as the same user. The squad does all of its GitHub work
as that account.

1. Install the app:

   ```bash
   kirocrew app install https://github.com/jnlewis/kirocrew-app-delivery-squad.git
   ```

2. In the Kiro Crew dashboard, open **Apps**, find **Delivery Squad** in your Library
   and turn it on. Kiro Crew asks you to trust the app the first time; approve it.

`kirocrew app enable delivery-squad` also works once the app is trusted.

## What it does

Create a squad, point it at your code repositories and an issue tracker, and it works
through new issues the way a small delivery team would:

1. **Analyst** reads a new issue, finds the gaps and turns it into user stories with
   acceptance criteria.
2. **Developer** plans the change and, once you approve the plan, builds it and opens
   a pull request in each repository it touches.
3. **Reviewer** independently reviews each pull request, runs its checks and approves
   it or asks for changes, going back and forth with the developer.

You stay in charge of the two steps that matter: approving a plan (reply `/approve`)
and merging the pull request. Either one can be handed to the squad instead.
4. **Release Manager** owns pipelines and delivery. It learns how each repository deploys,
   follows every merge to staging and posts the link, and releases to production when you reply
   `/release` (or on its own, if you bypass that step), with short release notes. Feedback in staging goes to the analyst,
   and fixes come back as follow-up PRs on the same issue.

The **Technical Product Manager** oversees the squad: for now it raises every ticket, avoids
duplicates, keeps the squad's knowledge in `.delivery-squad/squad-knowledge.md` and answers `@tpm`
questions about what changed and why. A **Tester** is on the way.

- **It keeps PRs moving.** The developer watches CI: it fixes a PR's own failures, and when
  the same check breaks across PRs it asks the **Technical Product Manager** for one
  high-priority ticket, pauses new builds, and brings each PR up to date once it's fixed.
- **Ask for changes on a PR.** The analyst checks the request against the ticket: a small change
  updates the user stories and is made in the same PR; anything bigger gets offered as a new
  ticket by the Technical Product Manager, the only worker that raises tickets.
- **Talk to it.** Mention `@analyst` on an issue, `@developer` on an issue or its pull
  request, `@reviewer` on a pull request, `@release` on an issue, or `@tpm` anywhere, and that worker answers in a
  comment.
- **Share the work.** Turn on the `Delivery Squad` label filter so the squad only
  takes the issues you hand it, leaving the rest to people or other agents.
- **Steer it.** Give every worker, or just one, background on your project and guardrails
  it must follow.
- **Choose who directs it.** The squad only takes work, approvals and feedback from the
  repository's owners, from a whitelist of GitHub users plus the owners, or from anyone
  who can open issues.
- **See it working.** Each squad shows its members, their active tasks and a
  countdown to the next check. Start and stop a squad with one click, or press **Run now**
  to check right away (the countdown then starts again).
- **Troubleshoot it.** **More > Logs** lists every check from the last 14 days with
  the GitHub calls each member made, what came back and how each part ended. Turn on
  **Debug mode** there to also record each `gh` command with its full response and why
  each member acted on, waited on or skipped every issue and pull request.
- **Stay current.** Delivery Squad checks for a newer version every 6 hours, shows an
  **Update available** badge and sends one note to the Kiro Crew bell per new version
  (turn that off in **More > About**). About also checks on demand and updates in place.

The squad works in its own dashboard conversations and reports progress on GitHub,
with short comments signed **[Delivery Squad bot]**. It never merges unless you turn
that on, and then only when the branch protection rules allow it.

## Screenshots

Squads, each with its members and their current work:

![Squad list](assets/screenshots/squad-list.png)

Setting up a squad: choose a model for each member, and decide which steps need you:

![Squad members](assets/screenshots/squad-members.png)

![Human approval and merge steps](assets/screenshots/squad-human-steps.png)

The analyst's user stories and the developer's plan, on the issue:

![Issue with analyst and developer comments](assets/screenshots/github-issue.png)

The developer's pull request, approved by the reviewer:

![Pull request reviewed by the squad](assets/screenshots/github-pr.png)
