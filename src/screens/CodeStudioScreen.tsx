import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Code2,
  Download,
  ExternalLink,
  FileCode2,
  Folder,
  FolderPlus,
  GitBranch,
  GitPullRequest,
  History,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatBigIntMinor, formatInt, type CopyDictionary } from '../i18n/translations';
import { ApiClientError, apiClient } from '../lib/apiClient';
import type {
  CodeStudioAgentResultDto,
  CodeStudioDiagnosticDto,
  CodeStudioEntitlementDto,
  CodeStudioGitHubIssueDto,
  CodeStudioGitHubRepoDto,
  CodeStudioResearchResultDto,
  CodeStudioRunRecordDto,
  CodeStudioSandboxResultDto,
  CodeStudioTreeNodeDto,
  CodeStudioWorkspaceDto,
  Locale,
  ScreenId,
} from '../types/tavana';
import { SyntaxCodeEditor } from '../components/code-studio/SyntaxCodeEditor';
import { Button } from '../components/design-system/Button';
import { NoticeBanner } from '../components/design-system/NoticeBanner';
import { Surface } from '../components/design-system/Surface';

interface CodeStudioScreenProps {
  locale: Locale;
  t: CopyDictionary;
  onNavigate: (screen: ScreenId) => void;
}

type LeftTab = 'files' | 'search' | 'memory' | 'github';
type CenterTab = 'editor' | 'diff';

function flattenFilePaths(nodes: CodeStudioTreeNodeDto[]): string[] {
  const out: string[] = [];
  for (const n of nodes) {
    if (n.type === 'file') out.push(n.path);
    if (n.children) out.push(...flattenFilePaths(n.children));
  }
  return out;
}

export const CodeStudioScreen: React.FC<CodeStudioScreenProps> = ({
  locale,
  t,
  onNavigate,
}) => {
  const cs = t.codeStudio;

  // Entitlement & workspace state
  const [entitlement, setEntitlement] = useState<CodeStudioEntitlementDto | null>(null);
  const [workspaces, setWorkspaces] = useState<CodeStudioWorkspaceDto[]>([]);
  const [activeWorkspace, setActiveWorkspace] = useState<CodeStudioWorkspaceDto | null>(null);
  const [tree, setTree] = useState<CodeStudioTreeNodeDto[]>([]);
  const [runs, setRuns] = useState<CodeStudioRunRecordDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // Create workspace drawer
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newWsName, setNewWsName] = useState('invoice-ledger-demo');
  const [newWsTemplate, setNewWsTemplate] = useState<'node-ts-bugfix' | 'python-unittest' | 'blank'>(
    'node-ts-bugfix',
  );
  const [isCreatingWs, setIsCreatingWs] = useState(false);

  // Explorer, Editor & Diff state
  const [leftTab, setLeftTab] = useState<LeftTab>('files');
  const [centerTab, setCenterTab] = useState<CenterTab>('editor');
  const [activeFilePath, setActiveFilePath] = useState<string>('');
  const [activeFileLanguage, setActiveFileLanguage] = useState<string>('javascript');
  const [editorContent, setEditorContent] = useState<string>('');
  const [savedContent, setSavedContent] = useState<string>('');
  const [isSavingFile, setIsSavingFile] = useState(false);
  const [newPathInput, setNewPathInput] = useState('');
  const [newDirInput, setNewDirInput] = useState('');

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState<
    Array<{ path: string; line: number; column: number; snippet: string }>
  >([]);

  // Terminal / Sandbox state
  const [commandInput, setCommandInput] = useState('node --test');
  const [isRunningCmd, setIsRunningCmd] = useState(false);
  const [lastTerminal, setLastTerminal] = useState<CodeStudioSandboxResultDto | null>(null);
  const [diagnostics, setDiagnostics] = useState<CodeStudioDiagnosticDto[]>([]);

  // AI Coding Agent & Technical Research state
  const [selectedModelCode, setSelectedModelCode] = useState('');
  const [agentPrompt, setAgentPrompt] = useState('');
  const [isRunningAgent, setIsRunningAgent] = useState(false);
  const [agentResult, setAgentResult] = useState<CodeStudioAgentResultDto | null>(null);
  const [isApplyingPatch, setIsApplyingPatch] = useState(false);

  const [researchQuery, setResearchQuery] = useState('');
  const [isResearching, setIsResearching] = useState(false);
  const [researchResult, setResearchResult] = useState<CodeStudioResearchResultDto | null>(null);

  // Project Memory quick task
  const [newTaskTitle, setNewTaskTitle] = useState('');

  // GitHub state
  const [ghRepos, setGhRepos] = useState<CodeStudioGitHubRepoDto[]>([]);
  const [ghIssues, setGhIssues] = useState<CodeStudioGitHubIssueDto[]>([]);
  const [isLoadingGh, setIsLoadingGh] = useState(false);
  const [ghBranchInput, setGhBranchInput] = useState('');
  const [ghCommitMsg, setGhCommitMsg] = useState('fix: apply reviewed Code Studio patch');
  const [ghConfirmPr, setGhConfirmPr] = useState(false);
  const [ghPrResult, setGhPrResult] = useState<{
    workingBranch: string;
    committedFiles: string[];
    pullRequest: { number: number; htmlUrl: string; title: string } | null;
  } | null>(null);

  const fileUploadRef = useRef<HTMLInputElement | null>(null);

  const isDirty = activeFilePath !== '' && editorContent !== savedContent;
  const allFilePaths = useMemo(() => flattenFilePaths(tree), [tree]);

  const openFile = useCallback(async (wsId: string, relPath: string) => {
    try {
      setBannerError(null);
      const data = await apiClient.readCodeStudioFile(wsId, relPath);
      setActiveFilePath(data.path);
      setActiveFileLanguage(data.language);
      setEditorContent(data.content);
      setSavedContent(data.content);
      setCenterTab('editor');
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    }
  }, []);

  const loadWorkspaceDetail = useCallback(
    async (wsId: string, preferredFile?: string) => {
      const detail = await apiClient.getCodeStudioWorkspaceDetail(wsId);
      setActiveWorkspace(detail.workspace);
      setTree(detail.tree);
      setRuns(detail.runs);
      setGhBranchInput(detail.workspace.githubWorkingBranch ?? `aiinall/fix-${Date.now().toString(36)}`);
      const paths = flattenFilePaths(detail.tree);
      const nextFile =
        (preferredFile && paths.includes(preferredFile) ? preferredFile : null) ??
        paths.find((p) => p.startsWith('src/')) ??
        paths[0] ??
        '';
      if (nextFile) {
        await openFile(wsId, nextFile);
      } else {
        setActiveFilePath('');
        setEditorContent('');
        setSavedContent('');
      }
    },
    [openFile],
  );

  const loadBootstrap = useCallback(async () => {
    setIsLoading(true);
    setBannerError(null);
    try {
      const [ent, wsList] = await Promise.all([
        apiClient.getCodeStudioEntitlement(),
        apiClient.listCodeStudioWorkspaces(),
      ]);
      setEntitlement(ent);
      setWorkspaces(wsList.workspaces);

      const allowedConnected = ent.connectedModels.filter((m) => m.allowedForTier);
      setSelectedModelCode((prev) =>
        prev && allowedConnected.some((m) => m.modelCode === prev)
          ? prev
          : allowedConnected[0]?.modelCode ?? ent.policy.allowedModelCodes[0] ?? '',
      );

      if (ent.enabled && wsList.workspaces.length > 0) {
        const targetId = activeWorkspace?.id && wsList.workspaces.some((w) => w.id === activeWorkspace.id)
          ? activeWorkspace.id
          : wsList.workspaces[0].id;
        await loadWorkspaceDetail(targetId, activeFilePath || undefined);
      } else if (ent.enabled) {
        setShowCreateForm(true);
      }
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    } finally {
      setIsLoading(false);
    }
  }, [activeFilePath, activeWorkspace?.id, loadWorkspaceDetail]);

  useEffect(() => {
    void loadBootstrap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Listen for GitHub OAuth popup completion via exact-origin postMessage
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; login?: string; error?: string } | null;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        setBannerSuccess(`${cs.githubConnectedAs} @${data.login ?? 'GitHub'}`);
        setBannerError(null);
        void apiClient.getCodeStudioEntitlement().then(setEntitlement);
        void apiClient.listCodeStudioGitHubRepos().then((r) => setGhRepos(r.repos)).catch(() => {});
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        setBannerError(data.error ?? cs.githubNotConfigured);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [cs.githubConnectedAs, cs.githubNotConfigured]);

  const refreshEntitlement = useCallback(async () => {
    try {
      const ent = await apiClient.getCodeStudioEntitlement();
      setEntitlement(ent);
    } catch {
      // Non-fatal
    }
  }, []);

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim() || isCreatingWs) return;
    setIsCreatingWs(true);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const created = await apiClient.createCodeStudioWorkspace({
        name: newWsName.trim(),
        template: newWsTemplate,
      });
      setWorkspaces((prev) => [created.workspace, ...prev]);
      setShowCreateForm(false);
      setAgentResult(null);
      setLastTerminal(null);
      setDiagnostics([]);
      await loadWorkspaceDetail(created.workspace.id);
      await refreshEntitlement();
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    } finally {
      setIsCreatingWs(false);
    }
  };

  const handleDeleteWorkspace = async () => {
    if (!activeWorkspace) return;
    setBannerError(null);
    try {
      await apiClient.deleteCodeStudioWorkspace(activeWorkspace.id);
      const next = workspaces.filter((w) => w.id !== activeWorkspace.id);
      setWorkspaces(next);
      setAgentResult(null);
      setLastTerminal(null);
      if (next.length > 0) {
        await loadWorkspaceDetail(next[0].id);
      } else {
        setActiveWorkspace(null);
        setTree([]);
        setActiveFilePath('');
        setEditorContent('');
        setSavedContent('');
      }
      await refreshEntitlement();
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    }
  };

  const handleSaveFile = async () => {
    if (!activeWorkspace || !activeFilePath || isSavingFile) return;
    setIsSavingFile(true);
    setBannerError(null);
    try {
      const res = await apiClient.saveCodeStudioFile(activeWorkspace.id, {
        path: activeFilePath,
        content: editorContent,
      });
      setSavedContent(editorContent);
      setTree(res.tree);
      setActiveWorkspace((prev) => (prev ? { ...prev, memory: res.memory } : prev));
      setBannerSuccess(`${t.saved}: ${res.path}`);
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    } finally {
      setIsSavingFile(false);
    }
  };

  const handleCreateFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !newPathInput.trim()) return;
    setBannerError(null);
    try {
      const res = await apiClient.saveCodeStudioFile(activeWorkspace.id, {
        path: newPathInput.trim(),
        content: '',
        summary: `Create file ${newPathInput.trim()}`,
      });
      setNewPathInput('');
      setTree(res.tree);
      setActiveWorkspace((prev) => (prev ? { ...prev, memory: res.memory } : prev));
      await openFile(activeWorkspace.id, res.path);
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !newDirInput.trim()) return;
    setBannerError(null);
    try {
      const res = await apiClient.createCodeStudioDirectory(activeWorkspace.id, newDirInput.trim());
      setNewDirInput('');
      setTree(res.tree);
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    }
  };

  const handleDeletePath = async (relPath: string) => {
    if (!activeWorkspace) return;
    setBannerError(null);
    try {
      const res = await apiClient.deleteCodeStudioPath(activeWorkspace.id, relPath);
      setTree(res.tree);
      if (activeFilePath === relPath) {
        setActiveFilePath('');
        setEditorContent('');
        setSavedContent('');
      }
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !searchQuery.trim()) return;
    setBannerError(null);
    try {
      const res = await apiClient.searchCodeStudioWorkspace(activeWorkspace.id, searchQuery.trim());
      setSearchMatches(res.matches);
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    }
  };

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!activeWorkspace || !fileList || fileList.length === 0) return;
    setBannerError(null);
    try {
      const payload: Array<{ path: string; content: string }> = [];
      for (const file of Array.from(fileList).slice(0, 20)) {
        const text = await file.text();
        const relPath = (file.webkitRelativePath || file.name).replace(/^\/+/, '');
        payload.push({ path: relPath, content: text });
      }
      const res = await apiClient.uploadCodeStudioFiles(activeWorkspace.id, payload);
      setTree(res.tree);
      setActiveWorkspace((prev) => (prev ? { ...prev, memory: res.memory } : prev));
      setBannerSuccess(`${cs.uploadFiles}: ${res.uploaded.join(', ')}`);
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    } finally {
      e.target.value = '';
    }
  };

  const handleExportBundle = async () => {
    if (!activeWorkspace) return;
    try {
      const bundle = await apiClient.exportCodeStudioWorkspace(activeWorkspace.id);
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${activeWorkspace.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.code-studio.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    }
  };

  const executeSandboxCommand = async (cmd: string) => {
    if (!activeWorkspace || !cmd.trim() || isRunningCmd) return;
    setIsRunningCmd(true);
    setBannerError(null);
    setCommandInput(cmd);
    try {
      const res = await apiClient.runCodeStudioCommand(activeWorkspace.id, cmd.trim());
      setLastTerminal(res.result);
      setDiagnostics(res.result.diagnostics);
      setRuns((prev) => [res.run, ...prev].slice(0, 40));
      setActiveWorkspace((prev) => (prev ? { ...prev, memory: res.memory } : prev));
      await refreshEntitlement();
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    } finally {
      setIsRunningCmd(false);
    }
  };

  const runAgent = async (overridePrompt?: string) => {
    if (!activeWorkspace || isRunningAgent) return;
    const text = (overridePrompt ?? agentPrompt).trim();
    if (!text) return;
    setIsRunningAgent(true);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const terminalText = lastTerminal
        ? `Command: ${lastTerminal.command}\nExit Code: ${lastTerminal.exitCode}\nSTDOUT:\n${lastTerminal.stdout}\nSTDERR:\n${lastTerminal.stderr}`
        : undefined;
      const result = await apiClient.runCodeStudioAgent(activeWorkspace.id, {
        prompt: text,
        activeFilePath: activeFilePath || undefined,
        preferredModelCode: selectedModelCode || undefined,
        locale,
        latestTerminalOutput: terminalText,
      });
      setAgentResult(result);
      if (result.proposedEdits.length > 0) {
        setCenterTab('diff');
      }
      await refreshEntitlement();
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    } finally {
      setIsRunningAgent(false);
    }
  };

  const handleApproveAndApplyPatch = async () => {
    if (!activeWorkspace || !agentResult || agentResult.proposedEdits.length === 0 || isApplyingPatch) {
      return;
    }
    setIsApplyingPatch(true);
    setBannerError(null);
    try {
      const applied = await apiClient.applyCodeStudioPatch(activeWorkspace.id, {
        summary: agentResult.rootCause.slice(0, 180),
        approvedByUser: true,
        edits: agentResult.proposedEdits.map((e) => ({
          path: e.path,
          newContent: e.afterContent,
        })),
      });
      setTree(applied.tree);
      setActiveWorkspace((prev) => (prev ? { ...prev, memory: applied.memory } : prev));
      setBannerSuccess(`${cs.agentApproveApply}: ${applied.appliedFiles.map((f) => f.path).join(', ')}`);
      const targetReload = applied.appliedFiles[0]?.path ?? activeFilePath;
      if (targetReload) {
        await openFile(activeWorkspace.id, targetReload);
      }
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    } finally {
      setIsApplyingPatch(false);
    }
  };

  const handleRollback = async (changeId: string) => {
    if (!activeWorkspace) return;
    setBannerError(null);
    try {
      const res = await apiClient.rollbackCodeStudioChange(activeWorkspace.id, changeId);
      setTree(res.tree);
      setActiveWorkspace((prev) => (prev ? { ...prev, memory: res.memory } : prev));
      setBannerSuccess(`${cs.memoryRollback}: ${res.restoredPaths.join(', ')}`);
      if (activeFilePath && res.restoredPaths.includes(activeFilePath)) {
        await openFile(activeWorkspace.id, activeFilePath);
      }
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    }
  };

  const handleResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !researchQuery.trim() || isResearching) return;
    setIsResearching(true);
    setBannerError(null);
    try {
      const res = await apiClient.researchCodeStudioDocs(activeWorkspace.id, {
        query: researchQuery.trim(),
        locale,
      });
      setResearchResult(res);
      await refreshEntitlement();
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    } finally {
      setIsResearching(false);
    }
  };

  const handleAddMemoryTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !newTaskTitle.trim()) return;
    try {
      const res = await apiClient.updateCodeStudioMemory(activeWorkspace.id, {
        addTask: { title: newTaskTitle.trim() },
      });
      setActiveWorkspace((prev) => (prev ? { ...prev, memory: res.memory } : prev));
      setNewTaskTitle('');
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    }
  };

  const handleToggleTask = async (taskId: string) => {
    if (!activeWorkspace) return;
    try {
      const res = await apiClient.updateCodeStudioMemory(activeWorkspace.id, {
        toggleTaskId: taskId,
      });
      setActiveWorkspace((prev) => (prev ? { ...prev, memory: res.memory } : prev));
    } catch {
      // Non-fatal
    }
  };

  // GitHub OAuth Popup & Repo Actions
  const handleConnectGitHub = async () => {
    setBannerError(null);
    try {
      const { url } = await apiClient.getCodeStudioGitHubAuthUrl();
      const popup = window.open(url, 'aiinall_github_oauth', 'width=640,height=740');
      if (!popup) {
        setBannerError('Browser blocked the GitHub authorization popup. Please allow popups for this site.');
      }
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    }
  };

  const handleLoadGitHubRepos = async () => {
    setIsLoadingGh(true);
    setBannerError(null);
    try {
      const res = await apiClient.listCodeStudioGitHubRepos();
      setGhRepos(res.repos);
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    } finally {
      setIsLoadingGh(false);
    }
  };

  const handleImportRepo = async (repo: CodeStudioGitHubRepoDto) => {
    setIsLoadingGh(true);
    setBannerError(null);
    try {
      const imported = await apiClient.importCodeStudioGitHubRepo({
        owner: repo.owner,
        repo: repo.name,
        branch: repo.defaultBranch,
      });
      setWorkspaces((prev) => [imported.workspace, ...prev]);
      await loadWorkspaceDetail(imported.workspace.id);
      await refreshEntitlement();
      setBannerSuccess(`${cs.githubImportRepo}: ${repo.fullName} (${imported.importedFiles} files)`);
      setLeftTab('files');
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    } finally {
      setIsLoadingGh(false);
    }
  };

  const handleLoadWorkspaceIssues = async () => {
    if (!activeWorkspace) return;
    setIsLoadingGh(true);
    setBannerError(null);
    try {
      const res = await apiClient.listCodeStudioGitHubIssues(activeWorkspace.id);
      setGhIssues(res.items);
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    } finally {
      setIsLoadingGh(false);
    }
  };

  const handlePushGitHubBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !activeFilePath) return;
    setIsLoadingGh(true);
    setBannerError(null);
    try {
      const res = await apiClient.pushCodeStudioGitHubBranch(activeWorkspace.id, {
        workingBranch: ghBranchInput.trim() || undefined,
        commitMessage: ghCommitMsg.trim() || 'fix: Code Studio update',
        filePaths: [activeFilePath],
        confirmCreatePr: ghConfirmPr,
      });
      setGhPrResult(res);
      setBannerSuccess(`Committed to ${res.workingBranch}`);
    } catch (err) {
      setBannerError(err instanceof ApiClientError ? err.payload.message : String(err));
    } finally {
      setIsLoadingGh(false);
    }
  };

  const renderTreeNodes = (nodes: CodeStudioTreeNodeDto[], depth = 0): React.ReactNode => {
    return nodes.map((node) => (
      <div key={node.path}>
        <div
          className={`group flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-xs transition-colors ${
            node.type === 'file' && activeFilePath === node.path
              ? 'bg-[#7C5CFF]/20 text-white'
              : 'text-[#B4C2DC] hover:bg-white/[0.04]'
          }`}
          style={{ paddingInlineStart: `${8 + depth * 14}px` }}
        >
          <button
            type="button"
            onClick={() => {
              if (node.type === 'file' && activeWorkspace) {
                void openFile(activeWorkspace.id, node.path);
              }
            }}
            className="flex flex-1 min-w-0 items-center gap-1.5 text-start cursor-pointer"
          >
            {node.type === 'directory' ? (
              <Folder className="h-3.5 w-3.5 shrink-0 text-[#2DD4BF]" />
            ) : (
              <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]" />
            )}
            <span className="truncate bidi-ltr">{node.name}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleDeletePath(node.path)}
            aria-label={`Delete ${node.path}`}
            className="opacity-0 group-hover:opacity-100 rounded p-0.5 text-[#7384A8] hover:text-rose-400 cursor-pointer"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
        {node.children && node.children.length > 0 && renderTreeNodes(node.children, depth + 1)}
      </div>
    ));
  };

  if (isLoading) {
    return (
      <Surface variant="solid" className="p-8 text-center text-sm text-[#9BA9C6]">
        {t.loading}
      </Surface>
    );
  }

  // Tier Gate Screen when user is on FREE or BASIC_GO
  if (entitlement && !entitlement.enabled) {
    return (
      <div className="space-y-5">
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-[#F8FAFC] flex items-center gap-2.5">
            <Code2 className="h-6 w-6 text-[#2DD4BF]" />
            <span>{cs.title}</span>
          </h1>
          <p className="text-sm text-[#8A99BA]">{cs.subtitle}</p>
        </div>

        <Surface variant="solid" className="p-6 space-y-4 border-[#7C5CFF]/30">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400 mt-0.5" />
            <div className="space-y-2">
              <h2 className="text-base font-semibold text-white">{cs.tierLockedTitle}</h2>
              <p className="text-xs leading-6 text-[#A3B2D0]">
                {cs.tierLockedBody} ({entitlement.tierCode})
              </p>
            </div>
          </div>
          <Button variant="primary" size="md" onClick={() => onNavigate('settings')}>
            {cs.tierLockedCta}
          </Button>
        </Surface>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header + Tier Quotas Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-[#F8FAFC] flex items-center gap-2">
            <Code2 className="h-5 w-5 text-[#2DD4BF]" />
            <span>{cs.title}</span>
            {entitlement && (
              <span className="rounded-md border border-[#2DD4BF]/35 bg-[#2DD4BF]/10 px-2 py-0.5 text-[11px] font-mono text-[#5EEAD4]">
                {entitlement.tierCode}
              </span>
            )}
          </h1>
          <p className="text-xs text-[#8A99BA] mt-0.5">{cs.subtitle}</p>
        </div>

        {entitlement && (
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-white/[0.08] bg-[#0B1222] px-3 py-1.5">
              <div className="text-[10px] text-[#7D8EAE]">{cs.sessionsQuota}</div>
              <div className="text-xs font-semibold text-white bidi-ltr">
                {formatInt(entitlement.usageToday.agentSessionsRemaining, locale)} /{' '}
                {formatInt(entitlement.policy.maxSessionsPerDay, locale)}
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#0B1222] px-3 py-1.5">
              <div className="text-[10px] text-[#7D8EAE]">{cs.runsQuota}</div>
              <div className="text-xs font-semibold text-white bidi-ltr">
                {formatInt(entitlement.usageToday.sandboxRunsRemaining, locale)} /{' '}
                {formatInt(entitlement.policy.maxSandboxRunsPerDay, locale)}
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#0B1222] px-3 py-1.5">
              <div className="text-[10px] text-[#7D8EAE]">{cs.workspacesQuota}</div>
              <div className="text-xs font-semibold text-white bidi-ltr">
                {formatInt(entitlement.usageToday.activeWorkspaces, locale)} /{' '}
                {formatInt(entitlement.policy.maxWorkspaces, locale)}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Workspace Action Bar */}
      <Surface variant="solid" className="p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Workspace selector"
            value={activeWorkspace?.id ?? ''}
            onChange={(e) => {
              if (e.target.value) void loadWorkspaceDetail(e.target.value);
            }}
            className="min-h-[38px] rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-xs text-[#F1F5FD] bidi-ltr"
          >
            {workspaces.length === 0 && <option value="">—</option>}
            {workspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.name} ({ws.primaryLanguage})
              </option>
            ))}
          </select>

          <Button
            variant="primary"
            size="sm"
            onClick={() => setShowCreateForm((v) => !v)}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{cs.newWorkspace}</span>
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileUploadRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => void handleUploadFiles(e)}
          />
          <Button
            variant="secondary"
            size="sm"
            disabled={!activeWorkspace}
            onClick={() => fileUploadRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{cs.uploadFiles}</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={!activeWorkspace}
            onClick={() => void handleExportBundle()}
          >
            <Download className="h-3.5 w-3.5" />
            <span>{cs.exportBundle}</span>
          </Button>
          {activeWorkspace && (
            <Button variant="danger" size="sm" onClick={() => void handleDeleteWorkspace()}>
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{cs.deleteWorkspace}</span>
            </Button>
          )}
        </div>
      </Surface>

      {/* New Workspace Drawer */}
      {showCreateForm && (
        <Surface variant="solid" className="p-4 border-[#2DD4BF]/30">
          <form onSubmit={(e) => void handleCreateWorkspace(e)} className="grid gap-3 sm:grid-cols-3 items-end">
            <label className="space-y-1">
              <span className="text-xs text-[#9BA9C6]">{cs.createWorkspaceTitle}</span>
              <input
                type="text"
                required
                value={newWsName}
                onChange={(e) => setNewWsName(e.target.value)}
                placeholder={cs.workspaceNamePlaceholder}
                className="w-full min-h-[40px] rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-xs text-white bidi-ltr"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs text-[#9BA9C6]">Template</span>
              <select
                value={newWsTemplate}
                onChange={(e) =>
                  setNewWsTemplate(e.target.value as 'node-ts-bugfix' | 'python-unittest' | 'blank')
                }
                className="w-full min-h-[40px] rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-xs text-white"
              >
                <option value="node-ts-bugfix">{cs.templateNodeBugfix}</option>
                <option value="python-unittest">{cs.templatePythonTest}</option>
                <option value="blank">{cs.templateBlank}</option>
              </select>
            </label>
            <div className="flex gap-2">
              <Button type="submit" variant="primary" size="md" disabled={isCreatingWs}>
                {isCreatingWs ? t.loading : cs.createAction}
              </Button>
              <Button type="button" variant="secondary" size="md" onClick={() => setShowCreateForm(false)}>
                {t.cancel}
              </Button>
            </div>
          </form>
        </Surface>
      )}

      {bannerError && <NoticeBanner title={t.chat.statusError} body={bannerError} tone="caution" />}
      {bannerSuccess && <NoticeBanner title={t.saved} body={bannerSuccess} tone="info" />}

      {/* Main 12-Column Responsive IDE Layout */}
      {activeWorkspace && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* LEFT PANE: File Tree / Search / Project Memory / GitHub (3 cols) */}
          <Surface variant="solid" className="xl:col-span-3 p-3 space-y-3">
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-[#070C17] p-1">
              {(
                [
                  { id: 'files', label: cs.tabFiles, Icon: Folder },
                  { id: 'search', label: cs.tabSearch, Icon: Search },
                  { id: 'memory', label: cs.tabMemory, Icon: History },
                  { id: 'github', label: cs.tabGitHub, Icon: GitBranch },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLeftTab(id)}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10px] font-medium cursor-pointer transition-colors ${
                    leftTab === id
                      ? 'bg-[#7C5CFF]/25 text-white'
                      : 'text-[#8495B8] hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="truncate max-w-full px-1">{label}</span>
                </button>
              ))}
            </div>

            {/* Files Tab */}
            {leftTab === 'files' && (
              <div className="space-y-3">
                <div className="max-h-[300px] overflow-y-auto space-y-0.5 pr-1">
                  {renderTreeNodes(tree)}
                </div>

                <form onSubmit={(e) => void handleCreateFile(e)} className="flex gap-1.5 pt-2 border-t border-white/[0.07]">
                  <input
                    type="text"
                    value={newPathInput}
                    onChange={(e) => setNewPathInput(e.target.value)}
                    placeholder={cs.newFilePlaceholder}
                    className="flex-1 min-w-0 rounded-lg border border-white/[0.09] bg-[#070B14] px-2.5 py-1.5 text-[11px] text-white bidi-ltr"
                  />
                  <button
                    type="submit"
                    aria-label="Create file"
                    className="rounded-lg border border-white/[0.1] bg-white/[0.04] px-2 text-[#CBD5E1] hover:bg-white/[0.09] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </form>

                <form onSubmit={(e) => void handleCreateFolder(e)} className="flex gap-1.5">
                  <input
                    type="text"
                    value={newDirInput}
                    onChange={(e) => setNewDirInput(e.target.value)}
                    placeholder={cs.newFolderPlaceholder}
                    className="flex-1 min-w-0 rounded-lg border border-white/[0.09] bg-[#070B14] px-2.5 py-1.5 text-[11px] text-white bidi-ltr"
                  />
                  <button
                    type="submit"
                    aria-label="Create folder"
                    className="rounded-lg border border-white/[0.1] bg-white/[0.04] px-2 text-[#CBD5E1] hover:bg-white/[0.09] cursor-pointer"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>
            )}

            {/* Repo Search Tab */}
            {leftTab === 'search' && (
              <div className="space-y-2.5">
                <form onSubmit={(e) => void handleSearch(e)} className="flex gap-1.5">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={cs.searchPlaceholder}
                    className="flex-1 min-w-0 rounded-lg border border-white/[0.09] bg-[#070B14] px-2.5 py-1.5 text-xs text-white"
                  />
                  <Button type="submit" variant="secondary" size="sm">
                    {cs.searchAction}
                  </Button>
                </form>
                <div className="max-h-[320px] overflow-y-auto space-y-1.5">
                  {searchMatches.length === 0 ? (
                    <p className="text-xs text-[#7384A8]">{cs.noSearchMatches}</p>
                  ) : (
                    searchMatches.map((m, idx) => (
                      <button
                        key={`${m.path}:${m.line}:${idx}`}
                        type="button"
                        onClick={() => void openFile(activeWorkspace.id, m.path)}
                        className="w-full rounded-lg border border-white/[0.06] bg-[#070C17] p-2 text-start hover:border-[#7C5CFF]/40 cursor-pointer"
                      >
                        <div className="text-[11px] font-mono text-[#5EEAD4] bidi-ltr">
                          {m.path}:{m.line}
                        </div>
                        <div className="truncate text-[11px] font-mono text-[#94A3B8] bidi-ltr">
                          {m.snippet}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Project Memory Tab */}
            {leftTab === 'memory' && (
              <div className="max-h-[420px] overflow-y-auto space-y-3 text-xs">
                <div>
                  <div className="text-[11px] font-semibold text-[#9BA9C6] mb-1">{cs.memoryTechs}</div>
                  <div className="flex flex-wrap gap-1">
                    {activeWorkspace.memory.technologies.map((tech) => (
                      <span
                        key={tech}
                        className="rounded border border-white/[0.1] bg-[#070C17] px-2 py-0.5 text-[10px] font-mono text-[#CBD5E1]"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#9BA9C6]">{cs.memoryTasks}</div>
                  <form onSubmit={(e) => void handleAddMemoryTask(e)} className="flex gap-1">
                    <input
                      type="text"
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                      placeholder={cs.memoryAddTaskPlaceholder}
                      className="flex-1 min-w-0 rounded-lg border border-white/[0.09] bg-[#070B14] px-2 py-1 text-[11px] text-white"
                    />
                    <button
                      type="submit"
                      className="rounded-lg border border-white/[0.1] px-2 text-xs text-white cursor-pointer"
                    >
                      +
                    </button>
                  </form>
                  {activeWorkspace.memory.activeTasks.map((task) => (
                    <label
                      key={task.id}
                      className="flex items-center gap-2 rounded-lg bg-[#070C17] px-2 py-1.5 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={task.status === 'DONE'}
                        onChange={() => void handleToggleTask(task.id)}
                        className="accent-[#2DD4BF]"
                      />
                      <span className={task.status === 'DONE' ? 'line-through text-[#64748B]' : 'text-[#E2E8F0]'}>
                        {task.title}
                      </span>
                    </label>
                  ))}
                </div>

                {activeWorkspace.memory.errorHistory.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold text-[#9BA9C6]">{cs.memoryErrors}</div>
                    {activeWorkspace.memory.errorHistory.slice(0, 4).map((err) => (
                      <div key={err.id} className="rounded-lg border border-white/[0.06] bg-[#070C17] p-2 space-y-0.5">
                        <div className={`text-[10px] font-mono ${err.resolved ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {err.resolved ? 'RESOLVED' : 'OPEN'}
                        </div>
                        <div className="text-[11px] text-[#CBD5E1] line-clamp-2 bidi-ltr">{err.errorSummary}</div>
                        <div className="text-[10px] text-[#7D8EAE]">{err.rootCause}</div>
                      </div>
                    ))}
                  </div>
                )}

                {activeWorkspace.memory.changeHistory.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#9BA9C6]">{cs.memoryRevisions}</div>
                    {activeWorkspace.memory.changeHistory.slice(0, 6).map((rev) => (
                      <div
                        key={rev.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#070C17] p-2"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-[11px] text-[#E2E8F0]">{rev.summary}</div>
                          <div className="text-[10px] text-[#64748B] bidi-ltr">
                            {rev.files.map((f) => f.path).join(', ')}
                          </div>
                        </div>
                        {!rev.rolledBackAt && (
                          <button
                            type="button"
                            onClick={() => void handleRollback(rev.id)}
                            className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-300 hover:bg-amber-500/20 cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>{cs.memoryRollback}</span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* GitHub Tab */}
            {leftTab === 'github' && entitlement && (
              <div className="space-y-3 text-xs">
                {!entitlement.github.oauthConfigured ? (
                  <NoticeBanner
                    title="GitHub OAuth"
                    body={cs.githubNotConfigured}
                    tone="caution"
                  />
                ) : !entitlement.github.connected ? (
                  <Button variant="primary" size="sm" onClick={() => void handleConnectGitHub()} className="w-full">
                    <GitBranch className="h-3.5 w-3.5" />
                    <span>{cs.githubConnect}</span>
                  </Button>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-2">
                      <span className="text-emerald-300 bidi-ltr">
                        {cs.githubConnectedAs} @{entitlement.github.login}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void apiClient.disconnectCodeStudioGitHub().then(() => refreshEntitlement())
                        }
                        className="text-[10px] text-rose-300 underline cursor-pointer"
                      >
                        {cs.githubDisconnect}
                      </button>
                    </div>

                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={isLoadingGh}
                      onClick={() => void handleLoadGitHubRepos()}
                      className="w-full"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>{cs.githubImportRepo}</span>
                    </Button>

                    {ghRepos.length > 0 && (
                      <div className="max-h-[140px] overflow-y-auto space-y-1">
                        {ghRepos.map((repo) => (
                          <div
                            key={repo.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#070C17] p-2"
                          >
                            <span className="truncate font-mono text-[11px] bidi-ltr">{repo.fullName}</span>
                            <button
                              type="button"
                              onClick={() => void handleImportRepo(repo)}
                              className="shrink-0 rounded bg-[#7C5CFF]/25 px-2 py-0.5 text-[10px] text-white cursor-pointer"
                            >
                              Import
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {activeWorkspace.sourceType === 'GITHUB' && (
                      <div className="space-y-2 border-t border-white/[0.07] pt-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void handleLoadWorkspaceIssues()}
                          className="w-full"
                        >
                          <GitPullRequest className="h-3.5 w-3.5" />
                          <span>{cs.githubIssuesTab}</span>
                        </Button>

                        {ghIssues.length > 0 && (
                          <div className="max-h-[110px] overflow-y-auto space-y-1">
                            {ghIssues.map((item) => (
                              <a
                                key={item.number}
                                href={item.htmlUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="block rounded bg-[#070C17] px-2 py-1 text-[11px] text-[#CBD5E1] hover:text-white"
                              >
                                #{item.number} {item.title}
                              </a>
                            ))}
                          </div>
                        )}

                        <form onSubmit={(e) => void handlePushGitHubBranch(e)} className="space-y-2 pt-1">
                          <p className="text-[10px] text-amber-300">{cs.githubMainProtectedNote}</p>
                          <input
                            type="text"
                            value={ghBranchInput}
                            onChange={(e) => setGhBranchInput(e.target.value)}
                            placeholder={cs.githubBranchName}
                            className="w-full rounded-lg border border-white/[0.1] bg-[#070B14] px-2.5 py-1.5 text-[11px] text-white bidi-ltr"
                          />
                          <input
                            type="text"
                            value={ghCommitMsg}
                            onChange={(e) => setGhCommitMsg(e.target.value)}
                            placeholder={cs.githubCommitMsg}
                            className="w-full rounded-lg border border-white/[0.1] bg-[#070B14] px-2.5 py-1.5 text-[11px] text-white"
                          />
                          <label className="flex items-start gap-2 text-[11px] text-[#CBD5E1] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={ghConfirmPr}
                              onChange={(e) => setGhConfirmPr(e.target.checked)}
                              className="mt-0.5 accent-[#2DD4BF]"
                            />
                            <span>{cs.githubCreatePrCheckbox}</span>
                          </label>
                          <Button type="submit" variant="primary" size="sm" disabled={isLoadingGh} className="w-full">
                            {cs.githubPushAction}
                          </Button>
                        </form>

                        {ghPrResult?.pullRequest && (
                          <a
                            href={ghPrResult.pullRequest.htmlUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1 text-[11px] text-[#2DD4BF] underline"
                          >
                            <span>PR #{ghPrResult.pullRequest.number}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </Surface>

          {/* CENTER PANE: Syntax Editor + Diff Review + Sandbox Terminal (5 cols) */}
          <div className="xl:col-span-5 space-y-4">
            <Surface variant="solid" className="p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCenterTab('editor')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      centerTab === 'editor'
                        ? 'bg-[#7C5CFF]/25 text-white'
                        : 'text-[#8495B8] hover:text-white'
                    }`}
                  >
                    {cs.tabEditor}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCenterTab('diff')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer flex items-center gap-1.5 ${
                      centerTab === 'diff'
                        ? 'bg-[#2DD4BF]/20 text-[#5EEAD4]'
                        : 'text-[#8495B8] hover:text-white'
                    }`}
                  >
                    <span>{cs.tabDiff}</span>
                    {agentResult && agentResult.proposedEdits.length > 0 && (
                      <span className="rounded bg-[#2DD4BF]/25 px-1.5 text-[10px] text-white">
                        {agentResult.proposedEdits.length}
                      </span>
                    )}
                  </button>
                </div>

                {centerTab === 'editor' && activeFilePath && (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono text-[#94A3B8] bidi-ltr">
                      {activeFilePath}
                      {isDirty ? ' *' : ''}
                    </span>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={!isDirty || isSavingFile}
                      onClick={() => void handleSaveFile()}
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>{isSavingFile ? t.saving : cs.saveFile}</span>
                    </Button>
                  </div>
                )}
              </div>

              {centerTab === 'editor' ? (
                <SyntaxCodeEditor
                  value={editorContent}
                  language={activeFileLanguage}
                  filePath={activeFilePath}
                  diagnostics={diagnostics}
                  onChange={setEditorContent}
                  onSaveShortcut={() => void handleSaveFile()}
                />
              ) : (
                <div className="space-y-3 max-h-[440px] overflow-y-auto pr-1">
                  {!agentResult || agentResult.proposedEdits.length === 0 ? (
                    <div className="rounded-xl border border-white/[0.07] bg-[#060A13] p-6 text-center text-xs text-[#7384A8]">
                      {cs.diffEmpty}
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2DD4BF]/30 bg-[#2DD4BF]/10 p-3">
                        <span className="text-xs font-medium text-white">{cs.agentProposedEdits}</span>
                        <div className="flex gap-2">
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={isApplyingPatch}
                            onClick={() => void handleApproveAndApplyPatch()}
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>{isApplyingPatch ? t.saving : cs.agentApproveApply}</span>
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              setAgentResult((prev) => (prev ? { ...prev, proposedEdits: [] } : null))
                            }
                          >
                            {cs.agentDiscardPatch}
                          </Button>
                        </div>
                      </div>

                      {agentResult.proposedEdits.map((edit) => (
                        <div
                          key={edit.path}
                          className="rounded-xl border border-white/[0.09] bg-[#060A13] overflow-hidden"
                        >
                          <div className="border-b border-white/[0.07] bg-[#0B1222] px-3 py-2">
                            <div className="text-xs font-mono text-[#5EEAD4] bidi-ltr">{edit.path}</div>
                            <div className="text-[11px] text-[#9BA9C6] mt-0.5">{edit.explanation}</div>
                          </div>
                          <pre
                            dir="ltr"
                            className="overflow-x-auto p-3 font-mono text-[11px] leading-[1.55]"
                          >
                            {edit.unifiedDiff.split('\n').map((line, i) => (
                              <div
                                key={i}
                                className={
                                  line.startsWith('+') && !line.startsWith('+++')
                                    ? 'bg-emerald-500/15 text-emerald-300'
                                    : line.startsWith('-') && !line.startsWith('---')
                                      ? 'bg-rose-500/15 text-rose-300'
                                      : line.startsWith('@@')
                                        ? 'text-[#7DD3FC]'
                                        : 'text-[#94A3B8]'
                                }
                              >
                                {line}
                              </div>
                            ))}
                          </pre>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
            </Surface>

            {/* Sandboxed Terminal & Real Test Runner */}
            <Surface variant="solid" className="p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Terminal className="h-4 w-4 text-[#2DD4BF]" />
                  <span>{cs.terminalTitle}</span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={isRunningCmd}
                    onClick={() => void executeSandboxCommand('node --test')}
                    className="rounded-lg border border-white/[0.1] bg-white/[0.04] px-2 py-1 text-[11px] text-[#DCE6FA] hover:bg-white/[0.08] cursor-pointer"
                  >
                    {cs.terminalQuickTest}
                  </button>
                  <button
                    type="button"
                    disabled={isRunningCmd}
                    onClick={() =>
                      void executeSandboxCommand(
                        activeFilePath && /\.(mjs|js|cjs)$/.test(activeFilePath)
                          ? `node --check ${activeFilePath}`
                          : 'node --check src/invoice.mjs',
                      )
                    }
                    className="rounded-lg border border-white/[0.1] bg-white/[0.04] px-2 py-1 text-[11px] text-[#DCE6FA] hover:bg-white/[0.08] cursor-pointer"
                  >
                    {cs.terminalQuickCheck}
                  </button>
                  <button
                    type="button"
                    disabled={isRunningCmd}
                    onClick={() => void executeSandboxCommand('python3 -m unittest discover -s tests')}
                    className="rounded-lg border border-white/[0.1] bg-white/[0.04] px-2 py-1 text-[11px] text-[#DCE6FA] hover:bg-white/[0.08] cursor-pointer"
                  >
                    {cs.terminalQuickPython}
                  </button>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void executeSandboxCommand(commandInput);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={commandInput}
                  onChange={(e) => setCommandInput(e.target.value)}
                  placeholder={cs.terminalCommandPlaceholder}
                  className="flex-1 min-w-0 rounded-xl border border-white/[0.1] bg-[#060A13] px-3 py-2 font-mono text-xs text-white bidi-ltr"
                />
                <Button type="submit" variant="primary" size="sm" disabled={isRunningCmd}>
                  <Play className="h-3.5 w-3.5" />
                  <span>{isRunningCmd ? t.loading : cs.terminalRun}</span>
                </Button>
              </form>

              {lastTerminal && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono text-[#94A3B8] bidi-ltr">$ {lastTerminal.command}</span>
                    <div className="flex items-center gap-2 font-mono">
                      <span
                        className={`rounded px-2 py-0.5 font-semibold ${
                          lastTerminal.passed
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {lastTerminal.passed ? cs.terminalPassed : cs.terminalFailed}
                      </span>
                      <span className="text-[#CBD5E1]">
                        {cs.terminalExitCode}: {lastTerminal.exitCode}
                      </span>
                      <span className="text-[#7384A8]">{lastTerminal.durationMs}ms</span>
                    </div>
                  </div>

                  <pre
                    dir="ltr"
                    className="max-h-[180px] overflow-auto rounded-xl border border-white/[0.08] bg-[#050810] p-3 font-mono text-[11px] leading-[1.5] text-[#CBD5E1] whitespace-pre-wrap"
                  >
                    {`${lastTerminal.stdout}${lastTerminal.stderr ? `\n${lastTerminal.stderr}` : ''}`.trim() ||
                      '(no output)'}
                  </pre>

                  {diagnostics.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold text-rose-300">{cs.terminalDiagnostics}</div>
                      {diagnostics.slice(0, 5).map((d, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => {
                            if (allFilePaths.includes(d.path)) {
                              void openFile(activeWorkspace.id, d.path);
                            }
                          }}
                          className="w-full rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 text-start font-mono text-[11px] text-rose-200 bidi-ltr cursor-pointer"
                        >
                          {d.path}:{d.line}:{d.column} — {d.message}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {runs.length > 0 && (
                <div className="pt-2 border-t border-white/[0.07] space-y-1">
                  {runs.slice(0, 3).map((r) => (
                    <div key={r.id} className="flex items-center justify-between gap-2 text-[10px] text-[#7D8EAE]">
                      <span className="truncate bidi-ltr">{r.summary}</span>
                      <span className="shrink-0 font-mono">{r.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </Surface>
          </div>

          {/* RIGHT PANE: AI Coding Agent + Live Technical Docs Research (4 cols) */}
          <div className="xl:col-span-4 space-y-4">
            {/* AI Coding Agent */}
            <Surface variant="solid" className="p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Sparkles className="h-4 w-4 text-[#A78BFA]" />
                  <span>{cs.agentTitle}</span>
                </div>
                <button
                  type="button"
                  disabled={isRunningAgent}
                  onClick={() => {
                    const q =
                      'Inspect all workspace files and latest terminal output, identify the exact root cause of any failing test or bug, and propose a minimal safe fix with full updated file content.';
                    setAgentPrompt(q);
                    void runAgent(q);
                  }}
                  className="rounded-lg border border-[#7C5CFF]/40 bg-[#7C5CFF]/15 px-2 py-1 text-[10px] text-[#DDD6FE] hover:bg-[#7C5CFF]/25 cursor-pointer"
                >
                  {cs.agentQuickDiagnose}
                </button>
              </div>

              {entitlement && (
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#8A99BA]">{cs.agentModelLabel}</span>
                  <select
                    value={selectedModelCode}
                    onChange={(e) => setSelectedModelCode(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-white/[0.1] bg-[#080E1B] px-2.5 text-xs text-white bidi-ltr"
                  >
                    {entitlement.connectedModels.length === 0 ? (
                      <option value="">No upstream provider connected</option>
                    ) : (
                      entitlement.connectedModels.map((m) => (
                        <option
                          key={m.modelCode}
                          value={m.modelCode}
                          disabled={!m.allowedForTier}
                        >
                          {m.displayName} ({m.upstreamModelId}) · ~
                          {formatBigIntMinor(m.estimatedCostPerSessionMinor, locale)} {t.currencyUnit}
                          {!m.allowedForTier ? ' [PRO]' : ''}
                        </option>
                      ))
                    )}
                  </select>
                </label>
              )}

              <textarea
                rows={3}
                value={agentPrompt}
                onChange={(e) => setAgentPrompt(e.target.value)}
                placeholder={cs.agentPromptPlaceholder}
                className="w-full rounded-xl border border-white/[0.1] bg-[#060A13] p-2.5 text-xs text-white leading-6"
              />

              <Button
                variant="primary"
                size="md"
                disabled={isRunningAgent || !agentPrompt.trim()}
                onClick={() => void runAgent()}
                className="w-full"
              >
                <Sparkles className="h-4 w-4" />
                <span>{isRunningAgent ? t.loading : cs.agentRunButton}</span>
              </Button>

              {agentResult && (
                <div className="space-y-3 pt-2 border-t border-white/[0.08] text-xs max-h-[420px] overflow-y-auto pr-1">
                  <div className="rounded-xl border border-[#7C5CFF]/30 bg-[#7C5CFF]/10 p-2.5 space-y-1">
                    <div className="text-[10px] font-semibold text-[#C4B5FD]">{cs.agentRootCause}</div>
                    <p className="text-[#F1F5FD] leading-5">{agentResult.rootCause}</p>
                  </div>

                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold text-[#9BA9C6]">{cs.agentAnalysis}</div>
                    <p className="text-[#CBD5E1] leading-6 whitespace-pre-wrap">{agentResult.analysis}</p>
                  </div>

                  {agentResult.proposedEdits.length > 0 ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setCenterTab('diff')}
                      className="w-full"
                    >
                      {cs.tabDiff} ({agentResult.proposedEdits.length})
                    </Button>
                  ) : (
                    <p className="text-[11px] text-[#7D8EAE]">{cs.agentNoEdits}</p>
                  )}

                  {agentResult.recommendedCommands.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold text-[#9BA9C6]">
                        {cs.agentRecommendedCommands}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {agentResult.recommendedCommands.map((cmd) => (
                          <button
                            key={cmd}
                            type="button"
                            onClick={() => void executeSandboxCommand(cmd)}
                            className="rounded-lg border border-[#2DD4BF]/35 bg-[#2DD4BF]/10 px-2 py-1 font-mono text-[11px] text-[#5EEAD4] hover:bg-[#2DD4BF]/20 bidi-ltr cursor-pointer"
                          >
                            $ {cmd}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="rounded-xl border border-white/[0.07] bg-[#070C17] p-2.5 space-y-1">
                    <div className="text-[10px] font-semibold text-[#94A3B8]">
                      {cs.agentAlternativeStrategy}
                    </div>
                    <p className="text-[11px] text-[#CBD5E1] leading-5">{agentResult.alternativeStrategy}</p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-[#7D8EAE] bidi-ltr">
                    <span>
                      {agentResult.providerCode} / {agentResult.upstreamModelId}
                    </span>
                    <span>
                      {agentResult.usage.totalTokens} tok ·{' '}
                      {formatBigIntMinor(agentResult.usage.billedMinor, locale)} {t.currencyUnit}
                    </span>
                  </div>
                </div>
              )}
            </Surface>

            {/* Live Technical Docs & Web Research */}
            <Surface variant="solid" className="p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <BookOpen className="h-4 w-4 text-[#2DD4BF]" />
                  <span>{cs.researchTitle}</span>
                </div>
                {entitlement?.webResearchProvider && (
                  <span className="text-[10px] font-mono text-[#5EEAD4]">
                    {entitlement.webResearchProvider}
                  </span>
                )}
              </div>

              {entitlement && !entitlement.webResearchAvailable ? (
                <p className="text-xs text-[#8A99BA]">{cs.researchUnavailable}</p>
              ) : (
                <>
                  <form onSubmit={(e) => void handleResearch(e)} className="flex gap-1.5">
                    <input
                      type="text"
                      value={researchQuery}
                      onChange={(e) => setResearchQuery(e.target.value)}
                      placeholder={cs.researchPlaceholder}
                      className="flex-1 min-w-0 rounded-xl border border-white/[0.1] bg-[#060A13] px-2.5 py-2 text-xs text-white"
                    />
                    <Button type="submit" variant="secondary" size="sm" disabled={isResearching}>
                      {isResearching ? t.loading : cs.researchButton}
                    </Button>
                  </form>

                  {researchResult && (
                    <div className="space-y-2 text-xs max-h-[240px] overflow-y-auto pr-1">
                      <p className="text-[#CBD5E1] leading-6 whitespace-pre-wrap">
                        {researchResult.answer}
                      </p>
                      {researchResult.citations.length > 0 && (
                        <div className="space-y-1 pt-1 border-t border-white/[0.07]">
                          <div className="text-[10px] font-semibold text-[#9BA9C6]">
                            {cs.researchCitations}
                          </div>
                          {researchResult.citations.map((c) => (
                            <a
                              key={c.url}
                              href={c.url}
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center gap-1.5 text-[11px] text-[#5EEAD4] hover:underline bidi-ltr"
                            >
                              <ExternalLink className="h-3 w-3 shrink-0" />
                              <span className="truncate">{c.title}</span>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </Surface>
          </div>
        </div>
      )}
    </div>
  );
};
