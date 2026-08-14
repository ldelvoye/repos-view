# Repos

A compact repository list for multi-root workspaces, contributed to the Source
Control sidebar as a **Repos** view.

## Why

The built-in Source Control view renders each repository as a row whose toolbar
is `flex-shrink: 0` — the branch name, ahead/behind counts and action icons never
give up space, so the repo name is the only element that shrinks. With long
branch names in a narrow sidebar the name collapses to `cli…` or disappears.

This view uses a standard tree item instead: the repo name is the **label** and
only the short sync state is the **description**, which truncates first. The name
always stays readable, and the branch moves onto its own row inside the expanded
repository rather than competing for the title row.

## Layout

```
▸ api-gateway         ↓17 ↑2 ●4
▾ web-dashboard       ↓3 ●2
    ⑂ feat/refresh-token-rotation   origin/feat/refresh-token-rotation
    M  values.yaml            deploy/k8s
    M  deployment.yaml        deploy/k8s
```

- **Repository row** — name, then `↓behind ↑ahead ●changes`. Zero counts are
  omitted. Icon is tinted when the repo is dirty.
- **Branch row** — current branch (or short SHA when detached), with its upstream
  as the description. Click it to check out a different branch.
- **File rows** — click opens the diff, via the same `git.openChange` the built-in
  view uses, so the left/right sides match it for every status. Untracked files
  open directly. Icons and the `M`/`A`/`D`/`U` badges come from your file icon
  theme and the Git decoration provider.

Changes always sit under a **Staged Changes** / **Changes** / **Merge Changes**
header, so the tree keeps its shape as files move between staged and unstaged.
Empty groups are omitted.

The `M`/`A`/`D`/`U` badges come from the Git extension's own decoration
provider — the one that paints the Explorer — so they match it exactly. That
provider keys a single map by URI, filled index → untracked → working tree →
merge with last-write-wins, so a file that is **both** staged and further edited
shows one badge on both rows, and the working-tree status wins. Each row's own
status is in its tooltip.

Inline on each file row: **Open File**, and **Stage**/**Unstage**. Inline on each
group header: **+** to stage the whole group (**Changes**, **Merge Changes**) and
**−** to unstage it (**Staged Changes**). Right-click a repository for **Open in
Integrated Terminal**, **Reveal in Finder** and **Copy Branch Name**.

Note when extending this: the Git API's `add()` and `revert()` both fall back to
operating on the **entire repository** when handed an empty path list, so every
call site guards on a non-empty list first.

## Settings

| Setting                     | Default | Effect                                        |
| --------------------------- | ------- | --------------------------------------------- |
| `reposView.showBranch`      | `true`  | Branch row inside the expanded repository     |
| `reposView.showSyncStatus`  | `true`  | `↓`/`↑` counts on the repository row          |
| `reposView.showChangeCount` | `true`  | `●` count on the repository row               |
| `reposView.colorDirtyRepos` | `true`  | Tint the icon when a repo is dirty            |
| `reposView.sortOrder`       | `name`  | `name` or `path`                              |

## Scope

This is a tree view, not an SCM provider, so it cannot host a commit message box —
that widget is reserved for real SCM providers. Viewing, diffing and staging all
work here; committing goes through **Git: Commit** in the Command Palette or the
built-in Source Control view.

## Install

`package.sh` builds the `.vsix` with nothing but `python3` — a `.vsix` is a zip
with an OPC manifest beside the payload, so there is no `vsce`, no `npm install`
and no build step.

```sh
./package.sh
cursor --install-extension repos-view-<version>.vsix   # or: code --install-extension …
```

Then reload the window. Reads live state from the built-in `vscode.git` extension,
so no shelling out to git and no polling.

## Uninstall

Extensions view → Repos → Uninstall.
