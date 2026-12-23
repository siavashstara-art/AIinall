import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  getLocaleDirection,
  isSupportedLocale,
  TRANSLATIONS,
} from './i18n/translations';
import { ApiClientError, apiClient } from './lib/apiClient';
import type {
  ApiKeyDto,
  BackendModelDto,
  ChatAttachment,
  ChatTurnItem,
  HealthDto,
  LedgerTransactionDto,
  Locale,
  MediaEntitlementDto,
  PublicUserDto,
  RoutingProfile,
  ScreenId,
  SubscriptionSnapshotDto,
  UsageSummaryDto,
  VoiceEntitlementDto,
  WalletDto,
} from './types/tavana';
import { AppShell } from './components/layout/AppShell';
import { ChatScreen } from './screens/ChatScreen';
import { DashboardScreen } from './screens/DashboardScreen';
import { WelcomeScreen } from './screens/WelcomeScreen';

const CompareScreen = lazy(() => import('./screens/CompareScreen').then((m) => ({ default: m.CompareScreen })));
const CouncilScreen = lazy(() => import('./screens/CouncilScreen').then((m) => ({ default: m.CouncilScreen })));
const DeveloperApiScreen = lazy(() => import('./screens/DeveloperApiScreen').then((m) => ({ default: m.DeveloperApiScreen })));
const EcosystemHubScreen = lazy(() => import('./screens/EcosystemHubScreen').then((m) => ({ default: m.EcosystemHubScreen })));
const FutureLabsScreen = lazy(() => import('./screens/FutureLabsScreen').then((m) => ({ default: m.FutureLabsScreen })));
const IranianAiHubScreen = lazy(() => import('./screens/IranianAiHubScreen').then((m) => ({ default: m.IranianAiHubScreen })));
const ModelsScreen = lazy(() => import('./screens/ModelsScreen').then((m) => ({ default: m.ModelsScreen })));
const SettingsScreen = lazy(() => import('./screens/SettingsScreen').then((m) => ({ default: m.SettingsScreen })));
const SmartAdvisorScreen = lazy(() => import('./screens/SmartAdvisorScreen').then((m) => ({ default: m.SmartAdvisorScreen })));
const WalletScreen = lazy(() => import('./screens/WalletScreen').then((m) => ({ default: m.WalletScreen })));

const LOCALE_STORAGE_KEY = 'tavana_locale';

function loadInitialLocale(): Locale {
  try {
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved && isSupportedLocale(saved)) {
      return saved;
    }
  } catch {
    // Storage may be unavailable in restricted contexts
  }
  return 'fa';
}

export default function App() {
  const [locale, setLocale] = useState<Locale>(loadInitialLocale);
  const [activeScreen, setActiveScreen] = useState<ScreenId>('dashboard');
  const [user, setUser] = useState<PublicUserDto | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  // Live backend domain state
  const [health, setHealth] = useState<HealthDto | null>(null);
  const [models, setModels] = useState<BackendModelDto[]>([]);
  const [wallet, setWallet] = useState<WalletDto | null>(null);
  const [transactions, setTransactions] = useState<LedgerTransactionDto[]>([]);
  const [apiKeys, setApiKeys] = useState<ApiKeyDto[]>([]);
  const [usage, setUsage] = useState<UsageSummaryDto | null>(null);
  const [voiceEntitlement, setVoiceEntitlement] = useState<VoiceEntitlementDto | null>(null);
  const [mediaEntitlement, setMediaEntitlement] = useState<MediaEntitlementDto | null>(null);
  const [subscriptionSnapshots, setSubscriptionSnapshots] = useState<SubscriptionSnapshotDto[]>([]);
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  // Composer & Chat state
  const [profile, setProfile] = useState<RoutingProfile>('BALANCED');
  const [selectedModelCode, setSelectedModelCode] = useState<string>('');
  const [maxOutputTokens, setMaxOutputTokens] = useState<number>(1024);
  const [prompt, setPrompt] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [chatTurns, setChatTurns] = useState<ChatTurnItem[]>([]);
  const [isSubmittingChat, setIsSubmittingChat] = useState(false);
  const chatAbortRef = useRef<AbortController | null>(null);

  const t = TRANSLATIONS[locale];

  // Keep <html lang dir> synchronized with active locale
  useEffect(() => {
    const dir = getLocaleDirection(locale);
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Non-fatal in private/restricted storage contexts
    }
  }, [locale]);

  const clearPrivateState = useCallback(() => {
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    setUser(null);
    setWallet(null);
    setTransactions([]);
    setApiKeys([]);
    setUsage(null);
    setVoiceEntitlement(null);
    setMediaEntitlement(null);
    setSubscriptionSnapshots([]);
    setChatTurns([]);
    setAttachments((prev) => {
      prev.forEach((a) => URL.revokeObjectURL(a.previewUrl));
      return [];
    });
    setWorkspaceError(null);
  }, []);

  // Global 401 session expiration handler
  useEffect(() => {
    apiClient.setUnauthorizedHandler(() => {
      clearPrivateState();
      setSessionExpired(true);
    });
    return () => {
      apiClient.setUnauthorizedHandler(null);
    };
  }, [clearPrivateState]);

  const loadPublicBootstrap = useCallback(async () => {
    const [healthRes, modelsRes] = await Promise.allSettled([
      apiClient.getHealth(),
      apiClient.listModels(),
    ]);
    if (healthRes.status === 'fulfilled') {
      setHealth(healthRes.value);
    }
    if (modelsRes.status === 'fulfilled') {
      const list = modelsRes.value.models;
      setModels(list);
      setSelectedModelCode((current) => {
        if (current && list.some((m) => m.code === current)) return current;
        const balanced = list.find((m) => m.routingProfile === 'BALANCED');
        return balanced?.code ?? list[0]?.code ?? '';
      });
    }
  }, []);

  useEffect(() => {
    void loadPublicBootstrap();
  }, [loadPublicBootstrap]);

  const refreshWorkspace = useCallback(async () => {
    if (!apiClient.getSessionToken()) return;
    setIsLoadingWorkspace(true);
    setWorkspaceError(null);
    try {
      const [
        profileRes,
        walletRes,
        txRes,
        keysRes,
        usageRes,
        voiceRes,
        mediaRes,
        historyRes,
        modelsRes,
        healthRes,
      ] = await Promise.all([
        apiClient.getProfile(),
        apiClient.getWallet(),
        apiClient.listTransactions(50),
        apiClient.listApiKeys(),
        apiClient.getUsage(50),
        apiClient.getVoiceEntitlement(),
        apiClient.getMediaEntitlement(),
        apiClient.getSubscriptionHistory(),
        apiClient.listModels(),
        apiClient.getHealth(),
      ]);
      setUser(profileRes);
      setWallet(walletRes);
      setTransactions(txRes.transactions);
      setApiKeys(keysRes.apiKeys);
      setUsage(usageRes);
      setVoiceEntitlement(voiceRes);
      setMediaEntitlement(mediaRes);
      setSubscriptionSnapshots(historyRes.snapshots);
      setModels(modelsRes.models);
      setHealth(healthRes);
      setSelectedModelCode((current) => {
        if (current && modelsRes.models.some((m) => m.code === current)) return current;
        const balanced = modelsRes.models.find((m) => m.routingProfile === profile);
        return balanced?.code ?? modelsRes.models[0]?.code ?? '';
      });
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        return;
      }
      setWorkspaceError(
        err instanceof Error ? err.message : 'Failed to synchronize workspace data.',
      );
    } finally {
      setIsLoadingWorkspace(false);
    }
  }, [profile]);

  const handleAuthSuccess = useCallback(
    ({ user: authedUser, sessionToken }: { user: PublicUserDto; sessionToken: string }) => {
      apiClient.setSessionToken(sessionToken);
      setUser(authedUser);
      setSessionExpired(false);
      if (isSupportedLocale(authedUser.locale)) {
        setLocale(authedUser.locale);
      }
      setActiveScreen('dashboard');
      void refreshWorkspace();
    },
    [refreshWorkspace],
  );

  const handleChangeLocale = useCallback(
    (next: Locale) => {
      if (!isSupportedLocale(next)) return;
      setLocale(next);
      if (apiClient.getSessionToken() && user) {
        void apiClient
          .updateProfile({ locale: next })
          .then((updated) => setUser(updated))
          .catch(() => {
            // Keep UI locale active; server sync failure does not crash UI
          });
      }
    },
    [user],
  );

  const handleLogout = useCallback(async () => {
    try {
      if (apiClient.getSessionToken()) {
        await apiClient.logout();
      }
    } catch {
      // Clear local session regardless of network/expiry state
    } finally {
      apiClient.setSessionToken(null);
      clearPrivateState();
      setSessionExpired(false);
    }
  }, [clearPrivateState]);

  const handleAddAttachment = useCallback((attachment: ChatAttachment) => {
    setAttachments((prev) => [...prev, attachment]);
  }, []);

  const handleRemoveAttachment = useCallback((id: string) => {
    setAttachments((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((a) => a.id !== id);
    });
  }, []);

  const handleStopChat = useCallback(() => {
    chatAbortRef.current?.abort();
  }, []);

  const handleSubmitChat = useCallback(async () => {
    const trimmed = prompt.trim();
    if (!trimmed || isSubmittingChat || !apiClient.getSessionToken()) return;

    const currentAttachments = [...attachments];
    const userTurn: ChatTurnItem = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: trimmed,
      modelCode: selectedModelCode || undefined,
      routingProfile: profile,
      timestamp: new Date().toISOString(),
      status: 'submitted',
      attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
    };

    const nextHistory = [
      ...chatTurns
        .filter((item) => item.role === 'user')
        .map((item) => ({
          role: 'user' as const,
          text: item.text,
          hasImage: Boolean(item.attachments && item.attachments.length > 0),
        })),
      {
        role: 'user' as const,
        text: trimmed,
        hasImage: currentAttachments.length > 0,
      },
    ];

    setChatTurns((prev) => [...prev, userTurn]);
    setPrompt('');
    setAttachments([]);
    setIsSubmittingChat(true);

    const controller = new AbortController();
    chatAbortRef.current = controller;

    const idempotencyKey =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? `chat-${crypto.randomUUID()}`
        : `chat-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    try {
      const res = await apiClient.submitChat(
        {
          profile,
          modelCode: selectedModelCode || undefined,
          maxOutputTokens,
          stream: false,
          messages: nextHistory,
        },
        idempotencyKey,
        controller.signal,
      );
      const hasOutput = typeof res.outputText === 'string' && res.outputText.trim().length > 0;
      setChatTurns((prev) => [
        ...prev,
        {
          id: `asst-${res.requestId || Date.now()}`,
          role: 'assistant',
          text: hasOutput ? res.outputText! : t.providerNotConnectedBody,
          modelCode: res.modelCode ?? (selectedModelCode || undefined),
          routingProfile: profile,
          timestamp: new Date().toISOString(),
          status: hasOutput ? 'submitted' : 'provider-unavailable',
          providerCode: res.providerCode,
          latencyMs: res.latencyMs,
          estimatedCostMinor: res.estimatedCostMinor,
          currency: res.currency,
          correlationId: res.correlationId,
        },
      ]);
      if (hasOutput) {
        void apiClient.getWallet().then(setWallet).catch(() => {});
      }
    } catch (err) {
      if (controller.signal.aborted) {
        setChatTurns((prev) => [
          ...prev,
          {
            id: `asst-${Date.now()}`,
            role: 'assistant',
            text: t.chat.statusAborted,
            modelCode: selectedModelCode || undefined,
            timestamp: new Date().toISOString(),
            status: 'aborted',
          },
        ]);
      } else if (err instanceof ApiClientError) {
        if (err.status === 401) {
          return;
        }
        const isUnconfigured =
          err.status === 501 || err.payload.code === 'PROVIDER_NOT_CONNECTED';
        setChatTurns((prev) => [
          ...prev,
          {
            id: `asst-${Date.now()}`,
            role: 'assistant',
            text: err.payload.message,
            modelCode: err.payload.preflight?.resolvedModelCode ?? (selectedModelCode || undefined),
            routingProfile: err.payload.preflight?.routingProfile ?? profile,
            timestamp: new Date().toISOString(),
            status: isUnconfigured ? 'provider-unavailable' : 'error',
            correlationId: err.payload.correlationId,
            preflight: err.payload.preflight,
          },
        ]);
      } else {
        setChatTurns((prev) => [
          ...prev,
          {
            id: `asst-${Date.now()}`,
            role: 'assistant',
            text: err instanceof Error ? err.message : t.chat.statusError,
            timestamp: new Date().toISOString(),
            status: 'error',
          },
        ]);
      }
    } finally {
      chatAbortRef.current = null;
      setIsSubmittingChat(false);
    }
  }, [
    attachments,
    chatTurns,
    isSubmittingChat,
    maxOutputTokens,
    profile,
    prompt,
    selectedModelCode,
    t.chat.statusAborted,
    t.chat.statusError,
    t.providerNotConnectedBody,
  ]);

  const handleQuickSendFromDashboard = useCallback(() => {
    setActiveScreen('chat');
    void handleSubmitChat();
  }, [handleSubmitChat]);

  const handleClearTurns = useCallback(() => {
    setChatTurns((prev) => {
      prev.forEach((turn) => {
        turn.attachments?.forEach((a) => URL.revokeObjectURL(a.previewUrl));
      });
      return [];
    });
  }, []);

  if (!user) {
    return (
      <WelcomeScreen
        locale={locale}
        onChangeLocale={handleChangeLocale}
        t={t}
        health={health}
        sessionExpired={sessionExpired}
        onAuthSuccess={handleAuthSuccess}
      />
    );
  }

  return (
    <AppShell
      activeScreen={activeScreen}
      onNavigate={setActiveScreen}
      locale={locale}
      onChangeLocale={handleChangeLocale}
      user={user}
      t={t}
    >
      {activeScreen === 'dashboard' && (
        <DashboardScreen
          locale={locale}
          t={t}
          wallet={wallet}
          usage={usage}
          voiceEntitlement={voiceEntitlement}
          mediaEntitlement={mediaEntitlement}
          models={models}
          health={health}
          isLoadingData={isLoadingWorkspace}
          dataError={workspaceError}
          onRefresh={() => void refreshWorkspace()}
          onNavigate={setActiveScreen}
          prompt={prompt}
          onChangePrompt={setPrompt}
          profile={profile}
          onChangeProfile={setProfile}
          selectedModelCode={selectedModelCode}
          onChangeModelCode={setSelectedModelCode}
          maxOutputTokens={maxOutputTokens}
          attachments={attachments}
          onAddAttachment={handleAddAttachment}
          onRemoveAttachment={handleRemoveAttachment}
          onQuickSendToChat={handleQuickSendFromDashboard}
          isSubmittingChat={isSubmittingChat}
        />
      )}

      {activeScreen === 'chat' && (
        <ChatScreen
          locale={locale}
          t={t}
          models={models}
          turns={chatTurns}
          onClearTurns={handleClearTurns}
          prompt={prompt}
          onChangePrompt={setPrompt}
          profile={profile}
          onChangeProfile={setProfile}
          selectedModelCode={selectedModelCode}
          onChangeModelCode={setSelectedModelCode}
          maxOutputTokens={maxOutputTokens}
          attachments={attachments}
          onAddAttachment={handleAddAttachment}
          onRemoveAttachment={handleRemoveAttachment}
          onSubmitChat={() => void handleSubmitChat()}
          onStopChat={handleStopChat}
          isSubmitting={isSubmittingChat}
        />
      )}

      <Suspense
        fallback={
          <div className="py-16 text-center text-sm text-[#8A99BA]">
            {t.loading}
          </div>
        }
      >
        {activeScreen === 'council' && (
          <CouncilScreen
            locale={locale}
            userTier={voiceEntitlement?.tierCode ?? 'FREE'}
            onNavigateToWallet={() => setActiveScreen('wallet')}
          />
        )}

        {activeScreen === 'labs' && (
          <FutureLabsScreen
            locale={locale}
            userTier={voiceEntitlement?.tierCode ?? 'FREE'}
            onNavigateToWallet={() => setActiveScreen('wallet')}
          />
        )}

        {activeScreen === 'models' && (
          <ModelsScreen
            locale={locale}
            t={t}
            models={models}
            selectedModelCode={selectedModelCode}
            onSelectModel={(model) => {
              setSelectedModelCode(model.code);
              setProfile(model.routingProfile);
            }}
            isLoading={isLoadingWorkspace}
          />
        )}

        {activeScreen === 'smart-advisor' && (
          <SmartAdvisorScreen
            locale={locale}
            models={models}
            selectedModelCode={selectedModelCode}
            onUseWorkflow={({ prompt: wfPrompt, profile: wfProfile, maxOutputTokens: wfTokens, modelCode }) => {
              if (typeof wfPrompt === 'string') setPrompt(wfPrompt);
              setProfile(wfProfile);
              if (typeof wfTokens === 'number') setMaxOutputTokens(wfTokens);
              if (modelCode) setSelectedModelCode(modelCode);
              setActiveScreen('chat');
            }}
            onOpenCompare={() => setActiveScreen('compare')}
          />
        )}

        {activeScreen === 'ecosystem' && (
          <EcosystemHubScreen
            locale={locale}
            onNavigateToWallet={() => setActiveScreen('wallet')}
          />
        )}

        {activeScreen === 'iranian-hub' && <IranianAiHubScreen locale={locale} />}

        {activeScreen === 'compare' && (
          <CompareScreen
            locale={locale}
            t={t}
            models={models}
            maxOutputTokens={maxOutputTokens}
          />
        )}

        {activeScreen === 'wallet' && (
          <WalletScreen
            locale={locale}
            t={t}
            wallet={wallet}
            transactions={transactions}
            voiceEntitlement={voiceEntitlement}
            mediaEntitlement={mediaEntitlement}
            subscriptionSnapshots={subscriptionSnapshots}
            isLoading={isLoadingWorkspace}
            onRefresh={() => void refreshWorkspace()}
            onWalletUpdated={setWallet}
          />
        )}

        {activeScreen === 'developer' && (
          <DeveloperApiScreen
            locale={locale}
            t={t}
            apiKeys={apiKeys}
            usage={usage}
            isLoading={isLoadingWorkspace}
            onRefresh={() => void refreshWorkspace()}
            onKeyCreated={(created) => setApiKeys((prev) => [created, ...prev])}
            onKeyUpdated={(updated) =>
              setApiKeys((prev) => prev.map((k) => (k.id === updated.id ? updated : k)))
            }
          />
        )}

        {activeScreen === 'settings' && (
          <SettingsScreen
            locale={locale}
            onChangeLocale={handleChangeLocale}
            t={t}
            user={user}
            onUserUpdated={setUser}
            voiceEntitlement={voiceEntitlement}
            onRefreshWorkspace={() => void refreshWorkspace()}
            profile={profile}
            onChangeProfile={setProfile}
            maxOutputTokens={maxOutputTokens}
            onChangeMaxOutputTokens={setMaxOutputTokens}
            onLogout={handleLogout}
          />
        )}
      </Suspense>
    </AppShell>
  );
}
