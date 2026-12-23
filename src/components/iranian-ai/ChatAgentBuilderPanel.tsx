import React, { useEffect, useState } from 'react';
import {
  Bot,
  Sparkles,
  Send,
  Wand2,
  Cpu,
  Layers,
  Play,
  CheckCircle2,
  Scale,
  BookOpen,
  Code2,
  Stethoscope,
  Clock,
  Shield,
  Save,
} from 'lucide-react';
import { apiClient } from '../../lib/apiClient';
import { Button } from '../design-system/Button';
import { Surface } from '../design-system/Surface';

interface AgentDraft {
  nameFa: string;
  nameEn: string;
  category: string;
  descriptionFa: string;
  descriptionEn: string;
  systemPrompt: string;
  providerBackend: string;
  temperature: number;
  starterPrompts?: string[];
  skills?: string[];
  isPublic?: boolean;
}

interface CustomAgent {
  id: string;
  nameFa: string;
  nameEn: string;
  category: string;
  descriptionFa: string;
  descriptionEn: string;
  systemPrompt: string;
  providerBackend: string;
  temperature: number;
  starterPrompts: string[];
  skills: string[];
  isPublic: boolean;
  createdAt: string;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  suggestedDraft?: AgentDraft;
}

const PRESET_IDEAS = [
  'من یک هوش مصنوعی حقوقی می‌خواهم که قراردادهای استارتاپی و قانون مدنی را به طور تخصصی بررسی کند.',
  'یک هوش مصنوعی مقاله‌نویسی و پژوهش ادبی با لحن فاخر و اشراف به صنایع ادبی فارسی بساز.',
  'یک معمار ارشد کدنویسی با مدل Claude و تسلط کامل به تایپ‌اسکریپت و ری‌اکت می‌خواهم.',
  'دستیار هوشمند مشاوره سئو و تولید محتوای مارکتینگ برای استارتاپ‌های هوش مصنوعی.',
];

export const ChatAgentBuilderPanel: React.FC<{ isFa: boolean }> = ({ isFa }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content: isFa
        ? 'سلام و درود! من «دستیار ارشد ساخت هوش مصنوعی و ایجنت» در پلتفرم AIinALL هستم. کافیست به زبان ساده به من بگویید چه نوع هوش مصنوعی نیاز دارید (حقوقی، ادبی و مقاله‌نویسی، پزشکی، برنامه‌نویسی یا هر ایده نوآورانه دیگر)؛ من بلافاصله مناسب‌ترین پرامپت، تنظیمات دما و متصل‌ترین API جهانی یا بومی (OpenAI, Claude, Gemini, DeepSeek, Dorna) را برای شما تنظیم و آماده می‌کنم!'
        : 'Hello! I am the Senior AI Agent Architect. Simply describe in natural language what kind of custom AI or agent you want, and I will craft the architecture, system prompt, temperature, and backend provider for you!',
    },
  ]);
  const [inputMsg, setInputMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeDraft, setActiveDraft] = useState<AgentDraft | null>(null);
  const [savingAgent, setSavingAgent] = useState(false);
  const [savedSuccessMsg, setSavedSuccessMsg] = useState<string | null>(null);

  const [agentsList, setAgentsList] = useState<CustomAgent[]>([]);
  const [selectedAgentForTest, setSelectedAgentForTest] = useState<CustomAgent | null>(null);
  const [testPrompt, setTestPrompt] = useState('');
  const [testRunning, setTestRunning] = useState(false);
  const [testResult, setTestResult] = useState<any | null>(null);

  const loadAgents = () => {
    apiClient
      .listCustomAiAgents()
      .then((res) => {
        const list = (res.agents || []) as CustomAgent[];
        setAgentsList(list);
        if (list.length > 0 && !selectedAgentForTest) {
          setSelectedAgentForTest(list[0]);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadAgents();
  }, []);

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const txt = inputMsg.trim();
    if (!txt || loading) return;

    const userEntry: ChatMessage = { role: 'user', content: txt };
    const nextMessages = [...messages, userEntry];
    setMessages(nextMessages);
    setInputMsg('');
    setLoading(true);
    setError(null);
    setSavedSuccessMsg(null);

    try {
      const historyPayload = nextMessages.map((m) => ({ role: m.role, content: m.content }));
      const res = await apiClient.chatWithAgentBuilder({
        message: txt,
        history: historyPayload,
      });

      const assistantEntry: ChatMessage = {
        role: 'assistant',
        content: res.reply,
        suggestedDraft: res.suggestedAgentDraft as AgentDraft | undefined,
      };

      setMessages((prev) => [...prev, assistantEntry]);
      if (res.suggestedAgentDraft) {
        setActiveDraft(res.suggestedAgentDraft as AgentDraft);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error talking to AI Agent Architect.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!activeDraft) return;
    setSavingAgent(true);
    setError(null);
    setSavedSuccessMsg(null);

    try {
      const res = await apiClient.createCustomAiAgent({
        nameFa: activeDraft.nameFa,
        nameEn: activeDraft.nameEn,
        category: activeDraft.category,
        descriptionFa: activeDraft.descriptionFa,
        descriptionEn: activeDraft.descriptionEn,
        systemPrompt: activeDraft.systemPrompt,
        providerBackend: activeDraft.providerBackend,
        temperature: activeDraft.temperature,
        starterPrompts: activeDraft.starterPrompts,
        skills: activeDraft.skills,
        isPublic: true,
      });

      setSavedSuccessMsg(
        isFa
          ? `هوش مصنوعی «${activeDraft.nameFa}» با موفقیت ذخیره و منتشر شد! اکنون در بخش تست و استقرار در دسترس است.`
          : `AI Agent "${activeDraft.nameEn}" successfully created and saved!`
      );
      setSelectedAgentForTest(res.agent as CustomAgent);
      loadAgents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save agent.');
    } finally {
      setSavingAgent(false);
    }
  };

  const handleRunAgentTest = async () => {
    if (!selectedAgentForTest || !testPrompt.trim()) return;
    setTestRunning(true);
    setTestResult(null);

    try {
      const res = await apiClient.testRunCustomAiAgent(selectedAgentForTest.id, testPrompt.trim());
      setTestResult(res.testResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to test agent.');
    } finally {
      setTestRunning(false);
    }
  };

  return (
    <div className="space-y-8 py-4">
      {/* Header Banner */}
      <Surface className="p-6 bg-gradient-to-r from-blue-950/40 via-indigo-950/30 to-slate-900 border border-blue-500/30 rounded-2xl">
        <div className="flex flex-col md:flex-row items-center gap-6">
          <div className="p-4 bg-blue-500/10 border border-blue-500/20 rounded-2xl text-blue-400">
            <Bot className="w-12 h-12 animate-pulse" />
          </div>
          <div className="flex-1 space-y-2 text-right rtl:text-right">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-medium">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isFa ? 'دستیار ارشد ساخت هوش مصنوعی و ایجنت (فقط با گفتگو)' : 'Conversational AI & Custom Agent Builder'}</span>
            </div>
            <h2 className="text-2xl font-bold text-white">
              {isFa ? 'ساخت هوش مصنوعی اختصاصی صرفاً با گفتگوی طبیعی' : 'Build Custom AI Agents Purely by Chatting'}
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              {isFa
                ? 'بدون نیاز به حتی یک خط کدنویسی! فقط به دستیار ارشد بگویید چه هوش مصنوعی یا ایجنتی می‌خواهید (حقوقی، مقاله‌نویسی و متون ادبی، پزشکی، مهندسی و...). دستیار سیستم پرامپت، دما و بهترین موتور پردازشی (OpenAI, Gemini, Claude, Dorna, DeepSeek) را تنظیم و بلافاصله اجرا می‌کند.'
                : 'No coding required! Chat with our Senior Architect to generate, fine-tune prompts, choose API backends, and test custom specialized AI agents instantly.'}
            </p>
          </div>
        </div>
      </Surface>

      {/* Main Builder Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Chatting with Senior Architect (7 Cols) */}
        <Surface className="lg:col-span-7 p-6 border border-slate-800 rounded-2xl bg-slate-900/80 flex flex-col justify-between min-h-[560px]">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-white font-bold text-sm">
                <Wand2 className="w-4 h-4 text-blue-400" />
                <span>{isFa ? 'گفتگو با دستیار ارشد معمار هوش مصنوعی' : 'Architect Chat Session'}</span>
              </div>
              <span className="text-[11px] text-slate-400">{isFa ? 'طراحی خودکار پرامپت و انتخاب مدل' : 'Prompt & Model Auto-Design'}</span>
            </div>

            {/* Preset Ideas */}
            <div className="flex flex-wrap gap-1.5">
              {PRESET_IDEAS.map((idea, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setInputMsg(idea)}
                  className="text-[11px] px-2.5 py-1 rounded bg-slate-950 border border-slate-800 hover:border-blue-500/40 text-slate-300 transition-all text-right rtl:text-right"
                >
                  {idea.slice(0, 45)}...
                </button>
              ))}
            </div>

            {/* Messages Feed */}
            <div className="space-y-3 max-h-[350px] overflow-y-auto pr-1">
              {messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`p-3.5 rounded-xl text-xs leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-blue-600/20 border border-blue-500/30 text-white ml-6 text-right rtl:text-right'
                      : 'bg-slate-950 border border-slate-800 text-slate-200 mr-6 text-right rtl:text-right whitespace-pre-wrap'
                  }`}
                >
                  <div className="flex items-center gap-1.5 mb-1 text-[10px] text-slate-400 font-bold">
                    {m.role === 'user' ? (
                      <>
                        <span>{isFa ? 'شما' : 'You'}</span>
                      </>
                    ) : (
                      <>
                        <Bot className="w-3.5 h-3.5 text-blue-400" />
                        <span className="text-blue-400">{isFa ? 'دستیار ارشد ساخت هوش مصنوعی' : 'Senior AI Architect'}</span>
                      </>
                    )}
                  </div>
                  {m.content}
                </div>
              ))}
              {loading && (
                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-xs text-blue-400 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 animate-spin" />
                  <span>{isFa ? 'دستیار ارشد در حال مهندسی پرامپت و تحلیل معماری ایجنت است...' : 'Architect is engineering prompt and analyzing agent...'}</span>
                </div>
              )}
            </div>
          </div>

          {/* Chat Input */}
          <form onSubmit={handleSendMessage} className="pt-4 border-t border-slate-800 mt-4 flex items-center gap-2">
            <input
              type="text"
              value={inputMsg}
              onChange={(e) => setInputMsg(e.target.value)}
              placeholder={isFa ? 'مثال: یک هوش مصنوعی حقوقی برای پاسخ به سوالات ملکی می‌خواهم...' : 'Describe what kind of AI agent you want to create...'}
              className="flex-1 px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs focus:outline-none focus:border-blue-500"
            />
            <Button type="submit" variant="primary" disabled={loading} size="sm" className="px-4">
              <Send className="w-4 h-4" />
            </Button>
          </form>
        </Surface>

        {/* Generated Agent Draft & Instant Save (5 Cols) */}
        <Surface className="lg:col-span-5 p-6 border border-slate-800 rounded-2xl bg-slate-900/80 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="border-b border-slate-800 pb-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-emerald-400" />
                  <span>{isFa ? 'معماری و مشخصات ایجنت پیشنهادی' : 'Suggested Agent Blueprint'}</span>
                </h3>
                {activeDraft && (
                  <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    {activeDraft.category}
                  </span>
                )}
              </div>
            </div>

            {savedSuccessMsg && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-400" />
                <span>{savedSuccessMsg}</span>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs">
                {error}
              </div>
            )}

            {activeDraft ? (
              <div className="space-y-3 text-right rtl:text-right">
                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1.5">
                  <span className="text-[10px] text-slate-400 block">{isFa ? 'عنوان هوش مصنوعی:' : 'Agent Title:'}</span>
                  <h4 className="text-sm font-bold text-white">{activeDraft.nameFa}</h4>
                  <p className="text-xs text-slate-400">{activeDraft.nameEn}</p>
                </div>

                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>{isFa ? 'موتور پردازشی زیرساخت:' : 'Backend:'}</span>
                    <span className="text-blue-400 font-bold">{activeDraft.providerBackend}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>{isFa ? 'درجه خلاقیت (Temperature):' : 'Temperature:'}</span>
                    <span className="text-amber-400 font-bold">{activeDraft.temperature}</span>
                  </div>
                </div>

                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1">
                  <span className="text-[10px] text-slate-400 block">{isFa ? 'دستورالعمل سیستم (System Prompt):' : 'System Prompt:'}</span>
                  <p className="text-xs text-slate-300 bg-slate-900 p-2.5 rounded border border-slate-800 max-h-[140px] overflow-y-auto leading-relaxed">
                    {activeDraft.systemPrompt}
                  </p>
                </div>

                <Button
                  variant="primary"
                  onClick={handleSaveDraft}
                  disabled={savingAgent}
                  className="w-full py-3 flex items-center justify-center gap-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold rounded-xl"
                >
                  <Save className="w-4 h-4" />
                  <span>{savingAgent ? (isFa ? 'در حال ثبت...' : 'Saving...') : (isFa ? 'ذخیره و انتشار رسمی این هوش مصنوعی' : 'Save & Publish This Agent')}</span>
                </Button>
              </div>
            ) : (
              <div className="text-center py-12 text-slate-400 text-xs space-y-2">
                <Bot className="w-10 h-10 mx-auto text-slate-600 animate-pulse" />
                <p>{isFa ? 'هنوز پیش‌نویسی طراحی نشده است.' : 'No draft generated yet.'}</p>
                <p className="text-[11px] text-slate-500">
                  {isFa ? 'در چت سمت راست نیاز خود را بفرمایید تا مشخصات ایجنت در اینجا تولید شود.' : 'Tell the architect what you need to see blueprint.'}
                </p>
              </div>
            )}
          </div>
        </Surface>
      </div>

      {/* Live Agent Testing Sandbox & Available Custom Agents */}
      <div className="space-y-4 pt-4">
        <h3 className="text-lg font-bold text-white flex items-center gap-2">
          <Play className="w-5 h-5 text-emerald-400" />
          <span>{isFa ? 'رینگ تست و گفتگوی مستقیم با هوش‌های مصنوعی ساخته‌شده' : 'Test Sandbox for Created AI Agents'}</span>
        </h3>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Agent Selector List */}
          <Surface className="p-5 border border-slate-800 rounded-2xl bg-slate-900/80 space-y-3">
            <span className="text-xs font-bold text-slate-300 block">{isFa ? 'انتخاب هوش مصنوعی برای تست:' : 'Select Agent to Test:'}</span>
            <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
              {agentsList.map((ag) => (
                <div
                  key={ag.id}
                  onClick={() => {
                    setSelectedAgentForTest(ag);
                    setTestResult(null);
                    if (ag.starterPrompts && ag.starterPrompts.length > 0) {
                      setTestPrompt(ag.starterPrompts[0]);
                    }
                  }}
                  className={`p-3 rounded-xl border cursor-pointer transition-all text-right rtl:text-right ${
                    selectedAgentForTest?.id === ag.id
                      ? 'border-blue-500/60 bg-blue-950/20'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                  }`}
                >
                  <h4 className="text-xs font-bold text-white">{ag.nameFa}</h4>
                  <p className="text-[10px] text-slate-400 mt-0.5 line-clamp-1">{ag.descriptionFa}</p>
                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-blue-300 mt-2 inline-block">
                    {ag.providerBackend}
                  </span>
                </div>
              ))}
            </div>
          </Surface>

          {/* Test Sandbox Input & Output */}
          <Surface className="lg:col-span-2 p-5 border border-slate-800 rounded-2xl bg-slate-900/80 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <span className="text-xs font-bold text-white">
                {isFa ? `در حال مکالمه با: ${selectedAgentForTest?.nameFa || 'هوش مصنوعی'}` : `Chatting with: ${selectedAgentForTest?.nameEn || 'AI'}`}
              </span>
              <span className="text-[10px] text-slate-400">
                {selectedAgentForTest?.providerBackend}
              </span>
            </div>

            <div className="space-y-2">
              <textarea
                rows={2}
                value={testPrompt}
                onChange={(e) => setTestPrompt(e.target.value)}
                placeholder={isFa ? 'سوال یا درخواست خود را از این هوش مصنوعی بنویسید...' : 'Enter prompt to test with this agent...'}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs focus:outline-none focus:border-blue-500"
              />
              <Button
                variant="primary"
                size="sm"
                onClick={handleRunAgentTest}
                disabled={testRunning || !testPrompt.trim()}
                className="w-full flex items-center justify-center gap-2"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{testRunning ? (isFa ? 'در حال دریافت پاسخ هوش مصنوعی...' : 'Generating Response...') : (isFa ? 'ارسال به هوش مصنوعی و دریافت پاسخ' : 'Send Prompt to Agent')}</span>
              </Button>
            </div>

            {testResult && (
              <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2 text-right rtl:text-right">
                <div className="flex items-center justify-between text-[11px] text-slate-400 border-b border-slate-800/60 pb-1.5">
                  <span className="text-emerald-400 font-bold">{testResult.agentName}</span>
                  <span>{testResult.latencyMs}ms • {testResult.tokensUsed} tokens</span>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
                  {testResult.response}
                </p>
              </div>
            )}
          </Surface>
        </div>
      </div>
    </div>
  );
};
