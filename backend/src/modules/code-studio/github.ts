import crypto from 'node:crypto';
import { AppError } from '../configuration/errors.js';

export interface GitHubOAuthStateRecord {
  userId: string;
  nonceHash: string;
  expiresAt: number;
}

export interface GitHubTokenRecord {
  accessToken: string;
  login: string;
  avatarUrl: string | null;
  scope: string;
  connectedAt: string;
}

export interface GitHubRepoSummary {
  id: number;
  fullName: string;
  owner: string;
  name: string;
  private: boolean;
  defaultBranch: string;
  description: string | null;
  language: string | null;
  htmlUrl: string;
  updatedAt: string;
}

export interface GitHubIssueOrPrSummary {
  number: number;
  title: string;
  state: string;
  isPullRequest: boolean;
  author: string;
  htmlUrl: string;
  updatedAt: string;
  labels: string[];
}

export interface GitHubStatusSummary {
  oauthConfigured: boolean;
  connected: boolean;
  login: string | null;
  avatarUrl: string | null;
  scope: string | null;
  connectedAt: string | null;
  callbackUrl: string | null;
}

export type FetchLike = typeof fetch;

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
export const GITHUB_STATE_COOKIE_NAME = 'oauth_state_nonce';
const PROTECTED_BRANCHES = new Set(['main', 'master', 'production', 'prod', 'release']);
const GITHUB_API_BASE = 'https://api.github.com';

// Anchor state and token maps on globalThis so dev hot-reloads preserve OAuth handshake state
const globalStore = globalThis as typeof globalThis & {
  __aiinallGitHubOAuthStates?: Map<string, GitHubOAuthStateRecord>;
  __aiinallGitHubUserTokens?: Map<string, GitHubTokenRecord>;
};

const pendingOAuthStates =
  globalStore.__aiinallGitHubOAuthStates ?? new Map<string, GitHubOAuthStateRecord>();
globalStore.__aiinallGitHubOAuthStates = pendingOAuthStates;

const userGitHubTokens =
  globalStore.__aiinallGitHubUserTokens ?? new Map<string, GitHubTokenRecord>();
globalStore.__aiinallGitHubUserTokens = userGitHubTokens;

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function pruneExpiredStates(now = Date.now()): void {
  for (const [key, rec] of pendingOAuthStates.entries()) {
    if (rec.expiresAt <= now) {
      pendingOAuthStates.delete(key);
    }
  }
  while (pendingOAuthStates.size > MAX_PENDING_STATES) {
    const oldest = pendingOAuthStates.keys().next().value;
    if (!oldest) break;
    pendingOAuthStates.delete(oldest);
  }
}

export function getAppOriginUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = env['APP_URL']?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getGitHubRedirectUri(env: NodeJS.ProcessEnv = process.env): string | null {
  const origin = getAppOriginUrl(env);
  if (!origin) return null;
  return new URL('/auth/callback', origin).toString();
}

export function isGitHubOAuthConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    env['GITHUB_CLIENT_ID']?.trim() &&
      env['GITHUB_CLIENT_SECRET']?.trim() &&
      getGitHubRedirectUri(env),
  );
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const pair of cookieHeader.split(';')) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = pair.slice(0, eqIdx).trim();
    const val = pair.slice(eqIdx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function formatOAuthStateSetCookie(nonce: string, maxAgeSeconds = 600): string {
  // OAuth skill rule: HttpOnly; Secure; SameSite=None without Partitioned so popup + iframe share cookie jar
  return `${GITHUB_STATE_COOKIE_NAME}=${encodeURIComponent(nonce)}; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=${maxAgeSeconds}`;
}

export function formatClearOAuthStateCookie(): string {
  return `${GITHUB_STATE_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=0`;
}

export function renderOAuthCallbackHtml(params: {
  success: boolean;
  login?: string;
  errorMessage?: string;
}): string {
  const payload = JSON.stringify({
    type: params.success ? 'OAUTH_AUTH_SUCCESS' : 'OAUTH_AUTH_ERROR',
    provider: 'github',
    login: params.login ?? null,
    error: params.errorMessage ?? null,
  });

  const safeText = params.success
    ? 'GitHub connected successfully. This window will close automatically.'
    : 'GitHub authorization did not complete. You can close this window and retry.';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>GitHub Authorization</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #070b18; color: #e2e8f0; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 24px; }
      .card { max-width: 420px; border: 1px solid rgba(148,163,184,0.22); border-radius: 14px; padding: 20px 24px; background: rgba(15,23,42,0.92); text-align: center; }
      h1 { font-size: 16px; margin: 0 0 8px; }
      p { font-size: 13px; color: #94a3b8; margin: 0; line-height: 1.6; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${params.success ? 'GitHub Connected' : 'Authorization Incomplete'}</h1>
      <p>${safeText}</p>
    </div>
    <script>
      (function () {
        try {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(${payload}, window.location.origin);
          }
        } catch (e) {}
        setTimeout(function () { window.close(); }, 350);
      })();
    </script>
  </body>
</html>`;
}

function validateGitHubIdentifier(value: string, fieldName: string): string {
  const trimmed = value.trim();
  if (!/^[A-Za-z0-9_.-]{1,100}$/.test(trimmed)) {
    throw new AppError(400, 'VALIDATION_ERROR', `Invalid GitHub ${fieldName}.`);
  }
  return trimmed;
}

function validateBranchName(branch: string, fieldName: string): string {
  const trimmed = branch.trim();
  if (
    !trimmed ||
    trimmed.length > 120 ||
    trimmed.includes('..') ||
    trimmed.startsWith('/') ||
    trimmed.endsWith('/') ||
    !/^[A-Za-z0-9._/\-]+$/.test(trimmed)
  ) {
    throw new AppError(400, 'VALIDATION_ERROR', `Invalid Git branch name for ${fieldName}.`);
  }
  return trimmed;
}

export class GitHubIntegrationClient {
  private readonly fetchFn: FetchLike;
  private readonly env: NodeJS.ProcessEnv;

  constructor(options?: { fetchFn?: FetchLike; env?: NodeJS.ProcessEnv }) {
    this.fetchFn = options?.fetchFn ?? globalThis.fetch;
    this.env = options?.env ?? process.env;
  }

  public getStatus(userId: string): GitHubStatusSummary {
    const tokenRec = userGitHubTokens.get(userId);
    return {
      oauthConfigured: isGitHubOAuthConfigured(this.env),
      connected: Boolean(tokenRec),
      login: tokenRec?.login ?? null,
      avatarUrl: tokenRec?.avatarUrl ?? null,
      scope: tokenRec?.scope ?? null,
      connectedAt: tokenRec?.connectedAt ?? null,
      callbackUrl: getGitHubRedirectUri(this.env),
    };
  }

  public setUserTokenForTesting(userId: string, token: GitHubTokenRecord): void {
    userGitHubTokens.set(userId, token);
  }

  public disconnect(userId: string): void {
    userGitHubTokens.delete(userId);
  }

  public beginOAuthHandshake(userId: string): { authUrl: string; stateNonce: string; redirectUri: string } {
    const clientId = this.env['GITHUB_CLIENT_ID']?.trim();
    const clientSecret = this.env['GITHUB_CLIENT_SECRET']?.trim();
    const redirectUri = getGitHubRedirectUri(this.env);

    if (!clientId || !clientSecret || !redirectUri) {
      throw new AppError(
        501,
        'GITHUB_NOT_CONNECTED',
        'GitHub OAuth is not configured on this server. Configure GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in environment secrets to enable explicit repository authorization.',
      );
    }

    pruneExpiredStates();
    const state = crypto.randomBytes(24).toString('base64url');
    const stateNonce = crypto.randomBytes(24).toString('base64url');

    pendingOAuthStates.set(state, {
      userId,
      nonceHash: sha256Hex(stateNonce),
      expiresAt: Date.now() + STATE_TTL_MS,
    });

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: 'repo read:user',
      state,
    });

    return {
      authUrl: `https://github.com/login/oauth/authorize?${params.toString()}`,
      stateNonce,
      redirectUri,
    };
  }

  public async completeOAuthCallback(params: {
    code?: string;
    state?: string;
    error?: string;
    cookieNonce?: string;
  }): Promise<{ success: boolean; statusCode: number; login?: string; errorMessage?: string }> {
    if (params.error) {
      return {
        success: false,
        statusCode: 400,
        errorMessage: `GitHub returned authorization error: ${params.error}`,
      };
    }

    if (!params.code || !params.state || !params.cookieNonce) {
      return {
        success: false,
        statusCode: 400,
        errorMessage: 'Missing OAuth authorization code, state, or browser verification cookie.',
      };
    }

    pruneExpiredStates();
    const record = pendingOAuthStates.get(params.state);
    pendingOAuthStates.delete(params.state); // Single-use strictly

    if (!record || record.expiresAt <= Date.now()) {
      return {
        success: false,
        statusCode: 400,
        errorMessage: 'OAuth state is invalid or expired. Please start GitHub connection again.',
      };
    }

    const incomingHash = sha256Hex(params.cookieNonce);
    if (!timingSafeHexEqual(record.nonceHash, incomingHash)) {
      return {
        success: false,
        statusCode: 400,
        errorMessage: 'OAuth browser binding verification failed (CSRF protection).',
      };
    }

    const clientId = this.env['GITHUB_CLIENT_ID']?.trim();
    const clientSecret = this.env['GITHUB_CLIENT_SECRET']?.trim();
    const redirectUri = getGitHubRedirectUri(this.env);
    if (!clientId || !clientSecret || !redirectUri) {
      return {
        success: false,
        statusCode: 500,
        errorMessage: 'GitHub OAuth credentials are not configured on the server.',
      };
    }

    const tokenRes = await this.fetchFn('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'aiinall-code-studio',
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code: params.code,
        redirect_uri: redirectUri,
      }),
    });

    if (!tokenRes.ok) {
      return {
        success: false,
        statusCode: 500,
        errorMessage: `GitHub token exchange failed (HTTP ${tokenRes.status}).`,
      };
    }

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      scope?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenJson.access_token) {
      return {
        success: false,
        statusCode: 400,
        errorMessage: tokenJson.error_description ?? tokenJson.error ?? 'No access token returned by GitHub.',
      };
    }

    const meRes = await this.fetchFn(`${GITHUB_API_BASE}/user`, {
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'aiinall-code-studio',
      },
    });

    if (!meRes.ok) {
      return {
        success: false,
        statusCode: 500,
        errorMessage: `Failed to fetch authorized GitHub profile (HTTP ${meRes.status}).`,
      };
    }

    const me = (await meRes.json()) as { login: string; avatar_url?: string | null };
    userGitHubTokens.set(record.userId, {
      accessToken: tokenJson.access_token,
      login: me.login,
      avatarUrl: me.avatar_url ?? null,
      scope: tokenJson.scope ?? 'repo read:user',
      connectedAt: new Date().toISOString(),
    });

    return {
      success: true,
      statusCode: 200,
      login: me.login,
    };
  }

  private requireUserToken(userId: string): GitHubTokenRecord {
    const token = userGitHubTokens.get(userId);
    if (!token) {
      throw new AppError(
        401,
        'GITHUB_NOT_CONNECTED',
        'GitHub is not connected for this account. Authorize GitHub explicitly before accessing repositories.',
      );
    }
    return token;
  }

  private async githubRequest<T>(
    userId: string,
    apiPath: string,
    init?: { method?: string; body?: unknown },
  ): Promise<T> {
    const token = this.requireUserToken(userId);
    const url = `${GITHUB_API_BASE}${apiPath}`;
    const res = await this.fetchFn(url, {
      method: init?.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${token.accessToken}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'aiinall-code-studio',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(init?.body ? { body: JSON.stringify(init.body) } : {}),
    });

    if (res.status === 401) {
      userGitHubTokens.delete(userId);
      throw new AppError(
        401,
        'GITHUB_NOT_CONNECTED',
        'GitHub authorization expired or was revoked. Please reconnect GitHub.',
      );
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new AppError(
        res.status >= 400 && res.status < 500 ? res.status : 502,
        'UPSTREAM_UNAVAILABLE',
        `GitHub API request failed (${res.status}): ${errText.slice(0, 220)}`,
      );
    }

    return (await res.json()) as T;
  }

  public async listRepositories(userId: string): Promise<GitHubRepoSummary[]> {
    const raw = await this.githubRequest<
      Array<{
        id: number;
        full_name: string;
        owner: { login: string };
        name: string;
        private: boolean;
        default_branch: string;
        description: string | null;
        language: string | null;
        html_url: string;
        updated_at: string;
      }>
    >(userId, '/user/repos?sort=updated&per_page=30&affiliation=owner,collaborator');

    return raw.map((r) => ({
      id: r.id,
      fullName: r.full_name,
      owner: r.owner.login,
      name: r.name,
      private: r.private,
      defaultBranch: r.default_branch,
      description: r.description,
      language: r.language,
      htmlUrl: r.html_url,
      updatedAt: r.updated_at,
    }));
  }

  public async listIssuesAndPullRequests(
    userId: string,
    ownerRaw: string,
    repoRaw: string,
  ): Promise<GitHubIssueOrPrSummary[]> {
    const owner = validateGitHubIdentifier(ownerRaw, 'owner');
    const repo = validateGitHubIdentifier(repoRaw, 'repository');

    const raw = await this.githubRequest<
      Array<{
        number: number;
        title: string;
        state: string;
        pull_request?: Record<string, unknown>;
        user?: { login: string } | null;
        html_url: string;
        updated_at: string;
        labels?: Array<{ name?: string }>;
      }>
    >(userId, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?state=open&per_page=25`);

    return raw.map((item) => ({
      number: item.number,
      title: item.title,
      state: item.state,
      isPullRequest: Boolean(item.pull_request),
      author: item.user?.login ?? 'unknown',
      htmlUrl: item.html_url,
      updatedAt: item.updated_at,
      labels: (item.labels ?? []).map((l) => l.name ?? '').filter(Boolean),
    }));
  }

  public async fetchRepositoryFiles(
    userId: string,
    ownerRaw: string,
    repoRaw: string,
    branchRaw?: string,
    maxTotalBytes = 10 * 1024 * 1024,
    maxFiles = 40,
  ): Promise<{
    owner: string;
    repo: string;
    baseBranch: string;
    primaryLanguage: string;
    description: string;
    files: Array<{ path: string; content: string }>;
  }> {
    const owner = validateGitHubIdentifier(ownerRaw, 'owner');
    const repo = validateGitHubIdentifier(repoRaw, 'repository');

    const repoMeta = await this.githubRequest<{
      default_branch: string;
      language: string | null;
      description: string | null;
    }>(userId, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`);

    const baseBranch = branchRaw ? validateBranchName(branchRaw, 'branch') : repoMeta.default_branch;

    const treeResp = await this.githubRequest<{
      tree: Array<{ path: string; type: string; size?: number; sha: string }>;
    }>(
      userId,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(baseBranch)}?recursive=1`,
    );

    const textExtensions = new Set([
      '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.java', '.kt', '.kts',
      '.go', '.rs', '.json', '.md', '.css', '.html', '.sql', '.yml', '.yaml', '.toml', '.txt', '.sh',
    ]);

    const candidates = (treeResp.tree ?? []).filter((entry) => {
      if (entry.type !== 'blob') return false;
      if ((entry.size ?? 0) > 256 * 1024) return false;
      if (entry.path.includes('node_modules/') || entry.path.startsWith('.git/') || entry.path.endsWith('.env')) {
        return false;
      }
      const lower = entry.path.toLowerCase();
      if (lower === 'readme' || lower === 'dockerfile' || lower === 'makefile') return true;
      for (const ext of textExtensions) {
        if (lower.endsWith(ext)) return true;
      }
      return false;
    });

    const files: Array<{ path: string; content: string }> = [];
    let totalBytes = 0;

    for (const item of candidates.slice(0, maxFiles)) {
      if (totalBytes + (item.size ?? 0) > maxTotalBytes) break;
      const blob = await this.githubRequest<{ content?: string; encoding?: string }>(
        userId,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/blobs/${encodeURIComponent(item.sha)}`,
      );
      if (!blob.content) continue;
      const decoded =
        blob.encoding === 'base64'
          ? Buffer.from(blob.content.replace(/\n/g, ''), 'base64').toString('utf8')
          : blob.content;
      totalBytes += Buffer.byteLength(decoded, 'utf8');
      files.push({ path: item.path, content: decoded });
    }

    return {
      owner,
      repo,
      baseBranch,
      primaryLanguage: (repoMeta.language ?? 'typescript').toLowerCase(),
      description: repoMeta.description ?? `Imported from ${owner}/${repo}`,
      files,
    };
  }

  /**
   * Commits approved file edits strictly onto an independent working branch (NEVER main/master/baseBranch),
   * and creates a Pull Request ONLY when confirmCreatePr is explicitly true.
   */
  public async pushBranchAndOptionalPr(
    userId: string,
    input: {
      owner: string;
      repo: string;
      baseBranch: string;
      workingBranch: string;
      commitMessage: string;
      files: Array<{ path: string; content: string }>;
      confirmCreatePr: boolean;
      prTitle?: string;
      prBody?: string;
    },
  ): Promise<{
    workingBranch: string;
    baseBranch: string;
    committedFiles: string[];
    pullRequest: { number: number; htmlUrl: string; title: string } | null;
  }> {
    const owner = validateGitHubIdentifier(input.owner, 'owner');
    const repo = validateGitHubIdentifier(input.repo, 'repository');
    const baseBranch = validateBranchName(input.baseBranch, 'baseBranch');
    const workingBranch = validateBranchName(input.workingBranch, 'workingBranch');

    // CRITICAL SAFETY INVARIANT: Never write directly to main/master/baseBranch
    if (
      workingBranch.toLowerCase() === baseBranch.toLowerCase() ||
      PROTECTED_BRANCHES.has(workingBranch.toLowerCase())
    ) {
      throw new AppError(
        403,
        'FORBIDDEN',
        `Direct commits to protected or base branch "${workingBranch}" are strictly forbidden. Use an independent working branch (e.g. aiinall/fix-...).`,
      );
    }

    if (input.files.length === 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'At least one file is required to commit.');
    }

    // 1. Resolve base branch HEAD SHA
    const baseRef = await this.githubRequest<{ object: { sha: string } }>(
      userId,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/ref/heads/${encodeURIComponent(baseBranch)}`,
    );

    // 2. Ensure independent working branch exists (create if missing)
    let branchExists = false;
    try {
      await this.githubRequest<{ object: { sha: string } }>(
        userId,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/ref/heads/${encodeURIComponent(workingBranch)}`,
      );
      branchExists = true;
    } catch {
      branchExists = false;
    }

    if (!branchExists) {
      await this.githubRequest(
        userId,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/refs`,
        {
          method: 'POST',
          body: {
            ref: `refs/heads/${workingBranch}`,
            sha: baseRef.object.sha,
          },
        },
      );
    }

    // 3. Commit each approved file onto the independent working branch via GitHub Contents API
    const committedFiles: string[] = [];
    for (const file of input.files) {
      const normalizedPath = file.path.replace(/^\/+/, '');
      let existingSha: string | undefined;
      try {
        const existing = await this.githubRequest<{ sha?: string }>(
          userId,
          `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${normalizedPath
            .split('/')
            .map(encodeURIComponent)
            .join('/')}?ref=${encodeURIComponent(workingBranch)}`,
        );
        existingSha = existing.sha;
      } catch {
        existingSha = undefined;
      }

      await this.githubRequest(
        userId,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${normalizedPath
          .split('/')
          .map(encodeURIComponent)
          .join('/')}`,
        {
          method: 'PUT',
          body: {
            message: input.commitMessage,
            content: Buffer.from(file.content, 'utf8').toString('base64'),
            branch: workingBranch,
            ...(existingSha ? { sha: existingSha } : {}),
          },
        },
      );
      committedFiles.push(normalizedPath);
    }

    // 4. Create Pull Request ONLY when user explicitly confirmed
    let pullRequest: { number: number; htmlUrl: string; title: string } | null = null;
    if (input.confirmCreatePr) {
      const pr = await this.githubRequest<{ number: number; html_url: string; title: string }>(
        userId,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls`,
        {
          method: 'POST',
          body: {
            title: input.prTitle?.trim() || input.commitMessage,
            head: workingBranch,
            base: baseBranch,
            body:
              input.prBody?.trim() ||
              `Submitted from AIinALL Code Studio after user diff review.\n\nChanged files:\n${committedFiles
                .map((f) => `- \`${f}\``)
                .join('\n')}`,
          },
        },
      );
      pullRequest = {
        number: pr.number,
        htmlUrl: pr.html_url,
        title: pr.title,
      };
    }

    return {
      workingBranch,
      baseBranch,
      committedFiles,
      pullRequest,
    };
  }
}
