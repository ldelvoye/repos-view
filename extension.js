const path = require('path');
const vscode = require('vscode');

/** Mirrors the Status enum exported by the built-in Git extension's API. */
const Status = {
  INDEX_MODIFIED: 0,
  INDEX_ADDED: 1,
  INDEX_DELETED: 2,
  INDEX_RENAMED: 3,
  INDEX_COPIED: 4,
  MODIFIED: 5,
  DELETED: 6,
  UNTRACKED: 7,
  IGNORED: 8,
  INTENT_TO_ADD: 9,
};

/**
 * The built-in Git extension exposes repository state on an internal API that
 * has to be requested by version; `getAPI(1)` is the only stable one.
 */
async function getGitApi() {
  const ext = vscode.extensions.getExtension('vscode.git');
  if (!ext) return undefined;
  if (!ext.isActive) await ext.activate();
  return ext.exports.getAPI(1);
}

function config() {
  return vscode.workspace.getConfiguration('reposView');
}

function repoName(repo) {
  return path.basename(repo.rootUri.fsPath);
}

/** Non-empty change groups, in the order the built-in Source Control view uses. */
function groupsOf(repo) {
  const s = repo.state;
  return [
    { id: 'merge', title: 'Merge Changes', changes: s.mergeChanges },
    { id: 'index', title: 'Staged Changes', changes: s.indexChanges },
    { id: 'working', title: 'Changes', changes: s.workingTreeChanges },
  ].filter((g) => g.changes.length > 0);
}

function changeCount(repo) {
  return groupsOf(repo).reduce((n, g) => n + g.changes.length, 0);
}

function headLabel(head) {
  if (!head) return undefined;
  if (head.name) return head.name;
  return head.commit ? head.commit.slice(0, 7) : undefined;
}

/** Title-row description: sync state only — the branch lives on its own child row. */
function describeRepo(repo) {
  const cfg = config();
  const head = repo.state.HEAD;
  const parts = [];

  if (cfg.get('showSyncStatus') && head) {
    if (head.behind) parts.push(`↓${head.behind}`);
    if (head.ahead) parts.push(`↑${head.ahead}`);
  }

  if (cfg.get('showChangeCount')) {
    const n = changeCount(repo);
    if (n) parts.push(`●${n}`);
  }

  return parts.join(' ');
}

function repoTooltip(repo) {
  const head = repo.state.HEAD;
  const lines = [`**${repoName(repo)}**`, '', repo.rootUri.fsPath];

  const branch = headLabel(head);
  if (branch) lines.push('', head.name ? `Branch: ${branch}` : `Detached at ${branch}`);
  if (head && head.upstream) lines.push(`Upstream: ${head.upstream.remote}/${head.upstream.name}`);
  if (head && (head.ahead || head.behind)) {
    lines.push(`${head.ahead || 0} ahead, ${head.behind || 0} behind`);
  }

  const n = changeCount(repo);
  lines.push(n ? `${n} uncommitted change${n === 1 ? '' : 's'}` : 'No uncommitted changes');

  return new vscode.MarkdownString(lines.join('\n'));
}

/**
 * Same mapping the Git extension uses for its decoration badges. Duplicated
 * because the decoration provider keys a single map by URI, so a file that is
 * both staged and edited resolves to one letter for both rows — the tooltip is
 * the only place this view can state each row's own status.
 */
const STATUS_TEXT = {
  [Status.INDEX_MODIFIED]: 'Modified',
  [Status.INDEX_ADDED]: 'Added',
  [Status.INDEX_DELETED]: 'Deleted',
  [Status.INDEX_RENAMED]: 'Renamed',
  [Status.INDEX_COPIED]: 'Copied',
  [Status.MODIFIED]: 'Modified',
  [Status.DELETED]: 'Deleted',
  [Status.UNTRACKED]: 'Untracked',
  [Status.IGNORED]: 'Ignored',
  [Status.INTENT_TO_ADD]: 'Intent to add',
};

function isUntracked(change) {
  return (
    change.status === Status.UNTRACKED ||
    change.status === Status.IGNORED ||
    change.status === Status.INTENT_TO_ADD
  );
}

class ReposProvider {
  constructor(api) {
    this.api = api;
    this.view = undefined;
    this._onDidChangeTreeData = new vscode.EventEmitter();
    this.onDidChangeTreeData = this._onDidChangeTreeData.event;
    this.repoListeners = new Map();
    // Repository state churns during fetches and index writes; coalesce so the
    // tree repaints once per burst rather than per event.
    this.pending = undefined;
  }

  refresh() {
    if (this.pending) return;
    this.pending = setTimeout(() => {
      this.pending = undefined;
      this._onDidChangeTreeData.fire();
      this.updateBadge();
    }, 120);
  }

  repositories() {
    const order = config().get('sortOrder');
    return this.api.repositories.slice().sort((a, b) =>
      order === 'path'
        ? a.rootUri.fsPath.localeCompare(b.rootUri.fsPath)
        : repoName(a).localeCompare(repoName(b))
    );
  }

  getChildren(node) {
    if (!node) {
      return this.repositories().map((repo) => ({ kind: 'repo', repo }));
    }

    if (node.kind === 'repo') {
      const children = [];
      const head = node.repo.state.HEAD;

      if (config().get('showBranch') && headLabel(head)) {
        children.push({ kind: 'branch', repo: node.repo });
      }

      // Always header the groups, even when only one is populated, so the tree
      // keeps its shape as files move between staged and unstaged.
      children.push(
        ...groupsOf(node.repo).map((group) => ({ kind: 'group', repo: node.repo, group }))
      );

      return children;
    }

    if (node.kind === 'group') {
      return this.fileNodes(node.repo, node.group);
    }

    return [];
  }

  fileNodes(repo, group) {
    return group.changes
      .slice()
      .sort((a, b) => a.uri.fsPath.localeCompare(b.uri.fsPath))
      .map((change) => ({ kind: 'file', repo, group, change }));
  }

  getTreeItem(node) {
    switch (node.kind) {
      case 'repo':
        return this.repoItem(node.repo);
      case 'branch':
        return this.branchItem(node.repo);
      case 'group':
        return this.groupItem(node.repo, node.group);
      default:
        return this.fileItem(node.repo, node.group, node.change);
    }
  }

  repoItem(repo) {
    const expandable = config().get('showBranch') || changeCount(repo) > 0;
    const item = new vscode.TreeItem(
      repoName(repo),
      expandable
        ? vscode.TreeItemCollapsibleState.Collapsed
        : vscode.TreeItemCollapsibleState.None
    );

    item.id = repo.rootUri.fsPath;
    item.description = describeRepo(repo);
    item.tooltip = repoTooltip(repo);
    item.contextValue = 'repo';

    const dirty = changeCount(repo) > 0;
    item.iconPath = new vscode.ThemeIcon(
      'repo',
      dirty && config().get('colorDirtyRepos')
        ? new vscode.ThemeColor('gitDecoration.modifiedResourceForeground')
        : undefined
    );

    return item;
  }

  branchItem(repo) {
    const head = repo.state.HEAD;
    const item = new vscode.TreeItem(headLabel(head), vscode.TreeItemCollapsibleState.None);

    item.id = `${repo.rootUri.fsPath}|branch`;
    item.iconPath = new vscode.ThemeIcon(head.name ? 'git-branch' : 'git-commit');
    item.contextValue = 'branch';
    if (head.upstream) item.description = `${head.upstream.remote}/${head.upstream.name}`;
    item.tooltip = head.name ? `On branch ${head.name}` : `Detached at ${headLabel(head)}`;
    item.command = {
      command: 'reposView.checkout',
      title: 'Checkout',
      arguments: [{ kind: 'branch', repo }],
    };

    return item;
  }

  groupItem(repo, group) {
    const item = new vscode.TreeItem(group.title, vscode.TreeItemCollapsibleState.Expanded);
    item.id = `${repo.rootUri.fsPath}|${group.id}`;
    item.description = String(group.changes.length);
    item.contextValue = { index: 'stagedGroup', working: 'changesGroup', merge: 'mergeGroup' }[
      group.id
    ];
    return item;
  }

  fileItem(repo, group, change) {
    const item = new vscode.TreeItem(
      path.basename(change.uri.fsPath),
      vscode.TreeItemCollapsibleState.None
    );

    item.id = `${repo.rootUri.fsPath}|${group.id}|${change.uri.fsPath}`;
    // Drives both the file-icon theme and the Git decoration badge/colour.
    item.resourceUri = change.uri;
    item.contextValue = group.id === 'index' ? 'stagedFile' : 'file';

    const dir = path.relative(repo.rootUri.fsPath, path.dirname(change.uri.fsPath));
    if (dir) item.description = dir;

    const status = STATUS_TEXT[change.status] || 'Changed';
    const where = group.id === 'index' ? 'staged' : group.id === 'merge' ? 'merge' : 'working tree';
    item.tooltip = new vscode.MarkdownString(
      [
        `**${path.basename(change.uri.fsPath)}**`,
        '',
        `${status} — ${where}`,
        '',
        path.relative(repo.rootUri.fsPath, change.uri.fsPath),
      ].join('\n')
    );

    item.command = {
      // git.openChange resolves the SCM resource from the URI itself, so the
      // diff matches the built-in Source Control view for every status.
      command: isUntracked(change) ? 'vscode.open' : 'git.openChange',
      title: 'Open Changes',
      arguments: [change.uri],
    };

    return item;
  }

  updateBadge() {
    if (!this.view) return;
    const total = this.api.repositories.reduce((sum, repo) => sum + changeCount(repo), 0);
    this.view.badge = total
      ? { value: total, tooltip: `${total} uncommitted change${total === 1 ? '' : 's'}` }
      : undefined;
  }

  /** Attach a state listener to every repository we haven't seen yet. */
  watchRepositories() {
    const live = new Set();

    for (const repo of this.api.repositories) {
      const key = repo.rootUri.fsPath;
      live.add(key);
      if (this.repoListeners.has(key)) continue;
      this.repoListeners.set(key, repo.state.onDidChange(() => this.refresh()));
    }

    for (const [key, listener] of this.repoListeners) {
      if (live.has(key)) continue;
      listener.dispose();
      this.repoListeners.delete(key);
    }
  }

  dispose() {
    if (this.pending) clearTimeout(this.pending);
    for (const listener of this.repoListeners.values()) listener.dispose();
    this.repoListeners.clear();
    this._onDidChangeTreeData.dispose();
  }
}

async function activate(context) {
  const api = await getGitApi();
  if (!api) {
    vscode.window.showErrorMessage('Repos: the built-in Git extension is unavailable.');
    return;
  }

  const provider = new ReposProvider(api);
  const view = vscode.window.createTreeView('reposView.repos', {
    treeDataProvider: provider,
    showCollapseAll: true,
  });
  provider.view = view;

  const sync = () => {
    provider.watchRepositories();
    provider.refresh();
  };

  // Both add() and revert() fall back to operating on the whole repository when
  // handed an empty path list, so never call them without something to act on.
  const filePaths = (node) => (node && node.change ? [node.change.uri.fsPath] : []);
  const groupPaths = (node) => (node && node.group ? node.group.changes.map((c) => c.uri.fsPath) : []);
  const stage = (node, paths) => (paths.length ? node.repo.add(paths) : undefined);
  const unstage = (node, paths) => (paths.length ? node.repo.revert(paths) : undefined);

  context.subscriptions.push(
    view,
    provider,
    api.onDidOpenRepository(sync),
    api.onDidCloseRepository(sync),
    // The Git extension reports 'uninitialized' until it finishes scanning the
    // workspace, so the first useful repository list arrives via this event.
    api.onDidChangeState(sync),
    vscode.workspace.onDidChangeWorkspaceFolders(sync),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('reposView')) provider.refresh();
    }),
    vscode.commands.registerCommand('reposView.refresh', sync),
    vscode.commands.registerCommand('reposView.openFile', (node) => {
      if (node && node.change) vscode.commands.executeCommand('vscode.open', node.change.uri);
    }),
    vscode.commands.registerCommand('reposView.stage', (node) => stage(node, filePaths(node))),
    vscode.commands.registerCommand('reposView.unstage', (node) => unstage(node, filePaths(node))),
    vscode.commands.registerCommand('reposView.stageGroup', (node) => stage(node, groupPaths(node))),
    vscode.commands.registerCommand('reposView.unstageGroup', (node) =>
      unstage(node, groupPaths(node))
    ),
    vscode.commands.registerCommand('reposView.checkout', (node) =>
      vscode.commands.executeCommand('git.checkout', node.repo)
    ),
    vscode.commands.registerCommand('reposView.openInTerminal', (node) => {
      const repo = node && node.repo;
      if (repo) vscode.window.createTerminal({ cwd: repo.rootUri, name: repoName(repo) }).show();
    }),
    vscode.commands.registerCommand('reposView.revealInFinder', (node) => {
      if (node && node.repo) vscode.commands.executeCommand('revealFileInOS', node.repo.rootUri);
    }),
    vscode.commands.registerCommand('reposView.copyBranch', (node) => {
      const branch = node && node.repo && headLabel(node.repo.state.HEAD);
      if (branch) vscode.env.clipboard.writeText(branch);
    })
  );

  sync();
}

function deactivate() {}

module.exports = { activate, deactivate };
