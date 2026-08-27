# Repos

A compact repository list for multi-root workspaces, contributed to the Source
Control sidebar as a **Repos** view.

## Why

The built-in Source Control view is cluttered, and it renders branch-first: the
branch name and its toolbar hold the title row while the repo name is the part
that shrinks away, so seeing both at once takes a much wider sidebar than a
sidebar wants to be. Across a dozen repos that reads as a wall of branches you
have to decode back into repos.

This view is repo-first. The repo name is the label, a short sync state is the
description, and the branch drops onto its own row inside the expanded repo. You
scan the workspace by repository — which ones are dirty, which are behind — which
is the question you actually have when working across repos.

## Layout

```
▸ api-gateway         ↓17 ↑2 ●4
▾ web-dashboard       ↓3 ●2
    ⑂ feat/refresh-token-rotation   origin/feat/refresh-token-rotation
    M  values.yaml            deploy/k8s
    M  deployment.yaml        deploy/k8s
```

- **Repository row** — name, then `↓behind ↑ahead ●changes`, zero counts omitted.
  The icon is tinted when the repo is dirty.
- **Branch row** — current branch (or short SHA when detached), upstream as the
  description. Click it to check out a different branch.
- **File rows** — grouped under **Staged Changes** / **Changes** / **Merge
  Changes**, so the tree keeps its shape as files move between them. Clicking
  opens the same diff as the built-in view. Icons and `M`/`A`/`D`/`U` badges come
  from your file icon theme and the Git decoration provider, so they match the
  Explorer exactly; each row's own status is in its tooltip.

Inline actions: **Open File** and **Stage**/**Unstage** on a file row, **+**/**−**
to stage or unstage a whole group. Right-click a repository for **Open in
Integrated Terminal**, **Reveal in Finder** and **Copy Branch Name**.

It's a tree view, not an SCM provider, so it has no commit message box — commit
via **Git: Commit** or the built-in view.

## Settings

| Setting                     | Default | Effect                                    |
| --------------------------- | ------- | ----------------------------------------- |
| `reposView.showBranch`      | `true`  | Branch row inside the expanded repository |
| `reposView.showSyncStatus`  | `true`  | `↓`/`↑` counts on the repository row      |
| `reposView.showChangeCount` | `true`  | `●` count on the repository row           |
| `reposView.colorDirtyRepos` | `true`  | Tint the icon when a repo is dirty        |
| `reposView.sortOrder`       | `name`  | `name` or `path`                          |

## Install

`package.sh` builds the `.vsix` with nothing but `python3` — no `vsce`, no
`npm install`, no build step.

```sh
./package.sh
cursor --install-extension repos-view-<version>.vsix   # or: code --install-extension …
```

Then reload the window. State comes live from the built-in `vscode.git`
extension: no shelling out to git, no polling.

To remove it: Extensions view → Repos → Uninstall.

## Development

There is no build step: edit `extension.js`, bump the version, run `package.sh`, reinstall.
