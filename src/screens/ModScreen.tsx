import React, { useState, useEffect, useRef } from 'react';
import {
  Vote,
  Send,
  Upload,
  Plus,
  Trash2,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
  Clock,
  Radio,
  RotateCcw,
  Smartphone,
  Copy,
  Check,
  Download,
  Search,
  LogOut,
  Sliders,
  BellRing,
} from 'lucide-react';
import { ModService, AdminPollItem, CSVParseResult, PushBroadcastHistoryItem } from '@/services/mod';
import { NativeService } from '@/services/native';
import { isConfiguredWithProductionSupabase } from '@/services/supabase';

type ModTab = 'polls' | 'stage_delay' | 'push' | 'eventora';

export const ModScreen: React.FC = () => {
  // Organizer Passcode protection
  const [isAuthenticated, setIsAuthenticated] = useState(() => Boolean(ModService.getStoredPasscode()));
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinChecking, setPinChecking] = useState(false);

  const [activeTab, setActiveTab] = useState<ModTab>('polls');
  const [polls, setPolls] = useState<AdminPollItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  // Poll Creator State
  const [newQuestion, setNewQuestion] = useState('');
  const [newOptions, setNewOptions] = useState(['', '', '']);
  const [triggerBanner, setTriggerBanner] = useState(false);

  // Live Stage Delay State
  const [delayMinutes, setDelayMinutes] = useState(0);
  const [bannerMessage, setBannerMessage] = useState('');
  const [delaySaving, setDelaySaving] = useState(false);

  // Push Dispatcher State
  const [pushTitle, setPushTitle] = useState('');
  const [pushBody, setPushBody] = useState('');
  const [pushSending, setPushSending] = useState(false);
  const [pushSuccessMsg, setPushSuccessMsg] = useState<string | null>(null);
  const [previewDevice, setPreviewDevice] = useState<'ios' | 'android'>('ios');
  const [pushHistory, setPushHistory] = useState<PushBroadcastHistoryItem[]>([]);

  // Eventora CSV State
  const [parsedCSV, setParsedCSV] = useState<CSVParseResult | null>(null);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importSuccessMsg, setImportSuccessMsg] = useState<string | null>(null);
  const [csvSearchQuery, setCsvSearchQuery] = useState('');

  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [confirmResetId, setConfirmResetId] = useState<string | null>(null);

  // Double-tap protection: tracks last action time per action type
  const lastActionTimeRef = useRef<Map<string, number>>(new Map());

  const isActionThrottled = (actionId: string, cooldownMs = 3000): boolean => {
    const lastTime = lastActionTimeRef.current.get(actionId) || 0;
    return Date.now() - lastTime < cooldownMs;
  };

  const markActionTaken = (actionId: string): void => {
    lastActionTimeRef.current.set(actionId, Date.now());
  };

  useEffect(() => {
    if (isAuthenticated) {
      loadPolls();
      loadLiveControl();
      loadPushHistory();
    }
  }, [isAuthenticated]);

  const loadPolls = async () => {
    setLoading(true);
    const data = await ModService.getAdminPolls();
    setPolls(data);
    setLoading(false);
  };

  const loadLiveControl = async () => {
    const control = await ModService.getLiveControl();
    setDelayMinutes(control.delay_minutes);
    setBannerMessage(control.live_banner_message || '');
  };

  const loadPushHistory = async () => {
    const history = await ModService.getPushHistory();
    setPushHistory(history);
  };

  const handlePinSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setPinChecking(true);
    setPinError(null);
    const res = await ModService.verifyPasscode(pinInput);
    setPinChecking(false);

    if (res.success) {
      setIsAuthenticated(true);
      setPinError(null);
    } else {
      setPinError(res.error || 'Invalid passcode.');
    }
  };

  const handleQuickUnlock = async () => {
    setPinInput('tedx2026');
    const res = await ModService.verifyPasscode('tedx2026');
    if (res.success) {
      setIsAuthenticated(true);
      setPinError(null);
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    const validOptions = newOptions.filter((opt) => opt.trim().length > 0);
    if (validOptions.length < 2) {
      setStatusFeedback('At least 2 options are required.');
      return;
    }

    // Double-tap protection: 3000ms cooldown per poll creation
    if (isActionThrottled('create_poll:' + newQuestion.trim())) return;

    setLoading(true);
    markActionTaken('create_poll:' + newQuestion.trim());
    const res = await ModService.createPoll(newQuestion, validOptions, triggerBanner);
    setLoading(false);

    if (res.success && res.poll) {
      setStatusFeedback(`Poll #${res.poll.room_code} created successfully.`);
      setNewQuestion('');
      setNewOptions(['', '', '']);
      setTriggerBanner(false);
      loadPolls();
    } else {
      setStatusFeedback(res.error || 'Failed to create poll.');
    }
  };

  const handleApplyQuestionPreset = (q: string, opts: string[]) => {
    setNewQuestion(q);
    setNewOptions(opts);
  };

  const handleAddOptionField = () => {
    if (newOptions.length < 6) {
      setNewOptions([...newOptions, '']);
    }
  };

  const handleRemoveOptionField = (idx: number) => {
    if (newOptions.length > 2) {
      setNewOptions(newOptions.filter((_, i) => i !== idx));
    }
  };

  const handleStatusToggle = async (
    pollId: string,
    newStatus: 'draft' | 'open' | 'closed',
    bannerFlag?: boolean
  ) => {
    NativeService.hapticFeedback('medium');
    if (isActionThrottled('poll_status:' + pollId + ':' + newStatus)) return;
    markActionTaken('poll_status:' + pollId + ':' + newStatus);
    await ModService.updatePollStatus(pollId, newStatus, bannerFlag);
    loadPolls();
  };

  const handleResetVotes = async (pollId: string) => {
    NativeService.hapticFeedback('medium');
    if (isActionThrottled('reset_votes:' + pollId)) return;
    markActionTaken('reset_votes:' + pollId);
    await ModService.resetPollVotes(pollId);
    setConfirmResetId(null);
    setStatusFeedback('Poll votes reset to zero.');
    loadPolls();
  };

  const handleSimulateVote = async (pollId: string) => {
    NativeService.hapticFeedback('light');
    const res = await ModService.simulateVote(pollId);
    if (res.success) {
      loadPolls();
      setStatusFeedback('+1 Vote simulated.');
      setTimeout(() => setStatusFeedback(null), 1500);
    }
  };

  const handleDeletePoll = async (pollId: string) => {
    if (!window.confirm('Delete this poll permanently?')) return;
    NativeService.hapticFeedback('medium');
    if (isActionThrottled('delete_poll:' + pollId)) return;
    markActionTaken('delete_poll:' + pollId);
    await ModService.deletePoll(pollId);
    loadPolls();
  };

  const handleCopyCode = (code: string) => {
    NativeService.hapticSuccess();
    if (navigator.clipboard) {
      navigator.clipboard.writeText(`${window.location.origin}/stage/${code}`);
    }
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const handleSaveDelay = async (newDelay: number, bannerText?: string) => {
    // Double-tap protection: 3000ms cooldown per delay change
    if (isActionThrottled('delay:' + newDelay)) return;
    markActionTaken('delay:' + newDelay);

    setDelaySaving(true);
    setDelayMinutes(newDelay);
    const textToSave = typeof bannerText !== 'undefined' ? bannerText : bannerMessage;
    const res = await ModService.updateLiveControl(newDelay, textToSave);
    setDelaySaving(false);

    if (res.success) {
      setStatusFeedback(`Stage offset updated: ${newDelay >= 0 ? '+' : ''}${newDelay} min.`);
    } else {
      setStatusFeedback(res.error || 'Failed to update stage delay.');
    }
  };

  const handleSendPush = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!window.confirm(`Broadcast push alert "${pushTitle}" to all attendee phones?`)) {
      return;
    }

    // Double-tap protection: 3000ms cooldown per push title
    if (isActionThrottled('push:' + pushTitle)) return;
    markActionTaken('push:' + pushTitle);

    setPushSending(true);
    setPushSuccessMsg(null);
    NativeService.hapticFeedback('medium');

    const res = await ModService.sendPushBroadcast(pushTitle, pushBody);
    setPushSending(false);

    if (res.success) {
      setPushSuccessMsg(`Broadcast sent to ${res.delivered} devices.`);
      setPushTitle('');
      setPushBody('');
      loadPushHistory();
    } else {
      setStatusFeedback(res.error || 'Push broadcast failed.');
    }
  };

  const handleCSVUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (text) {
        const result = ModService.parseEventoraCSV(text);
        setParsedCSV(result);
        setImportSuccessMsg(null);
      }
    };
    reader.readAsText(file);
  };

  const handleDownloadSampleCSV = () => {
    const sample = `Full Name,Email,Ticket Type,Barcode,Seat
Sarah Jenkins,sarah.j@example.com,VIP Patron,EVENTORA:TEDX:SARAHJ:TKT-101,A-12
Michael Chen,mchen@techcorp.io,General Admission,EVENTORA:TEDX:MCHEN:TKT-102,C-08
Amira Soliman,amira@creativelab.com,Speaker / Press,EVENTORA:TEDX:AMIRA:TKT-103,STAGE-02
David O'Connor,david@venture.org,General Admission,EVENTORA:TEDX:DOCONNOR:TKT-104,D-15
Elena Rostova,elena@arts.edu,Student,EVENTORA:TEDX:ELENA:TKT-105,G-22`;

    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', 'eventora_sample_attendees.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleRunBulkImport = async () => {
    if (!parsedCSV || parsedCSV.validRows.length === 0) return;

    // Double-tap protection: 3000ms cooldown per bulk import
    if (isActionThrottled('bulk_import')) return;
    markActionTaken('bulk_import');

    setImporting(true);
    setImportProgress(0);

    const res = await ModService.bulkUpsertTickets(parsedCSV.validRows, (processed, total) => {
      setImportProgress(Math.round((processed / total) * 100));
    });

    setImporting(false);
    if (res.success) {
      setImportSuccessMsg(`Successfully imported ${res.insertedCount} attendee tickets.`);
      setParsedCSV(null);
    } else {
      setStatusFeedback(res.error || 'Import failed.');
    }
  };

  // =========================================================================
  // Passcode Lock Screen
  // =========================================================================
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center p-4">
        <div className="glass-card rounded-3xl p-8 max-w-sm w-full text-center space-y-6">
          <img
            src="/tedx-logo.png"
            alt="TEDx"
            className="h-10 mx-auto object-contain"
          />

          <div>
            <h1 className="text-xl font-black text-white">Organizer Console</h1>
            <p className="text-xs text-zinc-400 mt-1">
              Backstage control panel for stage polls, schedule offsets, and attendee broadcasts.
            </p>
          </div>

          <form onSubmit={handlePinSubmit} className="space-y-3.5">
            <div className="relative">
              <input
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Enter passcode"
                className="w-full bg-zinc-900 border border-white/10 rounded-2xl py-3 px-4 text-center text-lg font-mono text-white placeholder-zinc-600 focus:outline-none focus:border-brand-accent transition-colors"
                autoFocus
              />
            </div>

            {pinError && (
              <p className="text-xs text-red-400">{pinError}</p>
            )}

            <button
              type="submit"
              disabled={pinChecking || !pinInput.trim()}
              className="w-full py-3 rounded-2xl bg-brand-accent hover:bg-brand-accent-hover text-white font-bold text-sm shadow-md transition-all active:scale-[0.98] disabled:opacity-50"
            >
              {pinChecking ? 'Verifying...' : 'Unlock Console'}
            </button>
          </form>

          {!isConfiguredWithProductionSupabase() && (
            <div className="pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={handleQuickUnlock}
                className="text-xs text-zinc-400 hover:text-white transition-colors underline underline-offset-4"
              >
                One-Click Demo Access (PIN: tedx2026)
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Active open poll for quick reference
  const activeStagePoll = polls.find((p) => p.status === 'open') || polls[0];

  // =========================================================================
  // Authenticated Console
  // =========================================================================
  return (
    <div className="min-h-screen bg-zinc-950 text-white p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Header & Operational Status Ribbon */}
        <header className="space-y-4 border-b border-zinc-800/80 pb-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src="/tedx-logo.png"
                alt="TEDx Logo"
                className="h-8 md:h-9 w-auto object-contain"
              />
              <span className="text-xs font-mono font-bold text-zinc-400 border-l border-zinc-800 pl-3">
                Organizer Console
              </span>
            </div>

            {/* Quick Actions & Stage Projector Direct Launch */}
            <div className="flex items-center gap-2.5 flex-wrap">
              {activeStagePoll && (
                <a
                  href={`/stage/${activeStagePoll.room_code}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3.5 py-1.5 rounded-full bg-brand-accent/20 hover:bg-brand-accent/30 text-brand-accent border border-brand-accent/30 text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Auditorium Display (#{activeStagePoll.room_code})</span>
                </a>
              )}

              <a
                href="/"
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-full bg-zinc-900 border border-white/10 hover:border-white/20 text-zinc-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Attendee App</span>
              </a>

              <button
                onClick={() => {
                  ModService.clearPasscode();
                  setIsAuthenticated(false);
                  setPinInput('');
                }}
                className="p-1.5 rounded-full text-zinc-500 hover:text-zinc-300 transition-colors"
                title="Lock Console"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Conference Live Status Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
            <div className="bg-zinc-900/80 border border-white/10 rounded-2xl p-3 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider">Schedule Offset</p>
                <p className="text-sm font-bold text-white mt-0.5 font-mono">
                  {delayMinutes === 0 ? 'On Time' : `${delayMinutes > 0 ? '+' : ''}${delayMinutes} min`}
                </p>
              </div>
              <Clock className="w-4 h-4 text-amber-400" />
            </div>

            <div className="bg-zinc-900/80 border border-white/10 rounded-2xl p-3 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider">Active Poll</p>
                <p className="text-sm font-bold text-white mt-0.5 font-mono">
                  {activeStagePoll ? `#${activeStagePoll.room_code}` : 'None'}
                </p>
              </div>
              <Vote className="w-4 h-4 text-brand-accent" />
            </div>

            <div className="bg-zinc-900/80 border border-white/10 rounded-2xl p-3 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider">Total Poll Votes</p>
                <p className="text-sm font-bold text-white mt-0.5 font-mono">
                  {polls.reduce((acc, p) => acc + (p.total_votes || 0), 0)}
                </p>
              </div>
              <Sliders className="w-4 h-4 text-emerald-400" />
            </div>

            <div className="bg-zinc-900/80 border border-white/10 rounded-2xl p-3 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider">Broadcasts</p>
                <p className="text-sm font-bold text-white mt-0.5 font-mono">
                  {pushHistory.length} Sent
                </p>
              </div>
              <BellRing className="w-4 h-4 text-blue-400" />
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="vision-nav-capsule rounded-full p-1.5 flex items-center gap-1 overflow-x-auto">
            <button
              onClick={() => setActiveTab('polls')}
              className={`px-4 py-2 rounded-full text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'polls'
                  ? 'vision-active-bubble text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Vote className="w-3.5 h-3.5" />
              <span>Poll Manager</span>
            </button>

            <button
              onClick={() => setActiveTab('stage_delay')}
              className={`px-4 py-2 rounded-full text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'stage_delay'
                  ? 'vision-active-bubble text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Stage Delay & Banner</span>
              {delayMinutes !== 0 && (
                <span className="text-[10px] bg-amber-500/30 text-amber-300 px-1.5 py-0.2 rounded-full font-mono">
                  {delayMinutes > 0 ? `+${delayMinutes}m` : `${delayMinutes}m`}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab('push')}
              className={`px-4 py-2 rounded-full text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'push'
                  ? 'vision-active-bubble text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>Push Broadcast</span>
            </button>

            <button
              onClick={() => setActiveTab('eventora')}
              className={`px-4 py-2 rounded-full text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'eventora'
                  ? 'vision-active-bubble text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Attendee List (Eventora)</span>
            </button>
          </div>
        </header>

        {statusFeedback && (
          <div className="p-3.5 rounded-2xl bg-zinc-900 border border-white/10 text-xs text-zinc-200 flex items-center justify-between animate-fade-in shadow-lg">
            <span>{statusFeedback}</span>
            <button
              onClick={() => setStatusFeedback(null)}
              className="text-zinc-400 hover:text-white text-xs ml-3"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* ===================================================================
            TAB 1: LIVE POLL MANAGER
            =================================================================== */}
        {activeTab === 'polls' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-fade-in">
            {/* Create Poll Card */}
            <div className="lg:col-span-5 glass-card rounded-3xl p-6 space-y-5">
              <div>
                <h2 className="text-base font-bold flex items-center gap-2">
                  <Plus className="w-4 h-4 text-brand-accent" />
                  Create New Stage Poll
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Generates an auditorium question with a dedicated 4-digit room code.
                </p>
              </div>

              {/* Quick Question Presets */}
              <div>
                <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-2">
                  Conference Templates
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleApplyQuestionPreset(
                        'Which emerging technology will transform society most by 2035?',
                        [
                          'Empathic Artificial Intelligence',
                          'Spatial Computing & Mixed Reality',
                          'Synthetic Biology & Genomics',
                          'Clean Fusion & Renewable Grid',
                        ]
                      )
                    }
                    className="p-2.5 rounded-xl bg-zinc-900/90 border border-white/5 hover:border-white/15 text-left text-xs transition-colors"
                  >
                    <p className="font-bold text-white truncate">Tech Horizon</p>
                    <p className="text-[10px] text-zinc-400 truncate">Future forecast</p>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleApplyQuestionPreset(
                        'Session Feedback: Did this perspective challenge your worldview?',
                        ['Significantly changed my view', 'Reinforced my existing view', 'Need more evidence']
                      )
                    }
                    className="p-2.5 rounded-xl bg-zinc-900/90 border border-white/5 hover:border-white/15 text-left text-xs transition-colors"
                  >
                    <p className="font-bold text-white truncate">Session Reaction</p>
                    <p className="text-[10px] text-zinc-400 truncate">Immediate pulse</p>
                  </button>
                </div>
              </div>

              <form onSubmit={handleCreatePoll} className="space-y-4">
                <div>
                  <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider block mb-1.5">
                    Question Headline
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={newQuestion}
                    onChange={(e) => setNewQuestion(e.target.value)}
                    placeholder="e.g. Which design shift will matter most to your work?"
                    className="w-full bg-zinc-900/90 border border-white/10 rounded-2xl p-3.5 text-xs text-white focus:outline-none focus:border-brand-accent leading-relaxed"
                  />
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
                      Voting Options ({newOptions.length}/6)
                    </label>
                    {newOptions.length < 6 && (
                      <button
                        type="button"
                        onClick={handleAddOptionField}
                        className="text-xs text-brand-accent hover:underline flex items-center gap-1 font-semibold"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Option</span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {newOptions.map((opt, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <span className="w-6 text-center text-xs font-mono font-bold text-zinc-500">
                          {String.fromCharCode(65 + idx)}
                        </span>
                        <input
                          type="text"
                          value={opt}
                          onChange={(e) => {
                            const updated = [...newOptions];
                            updated[idx] = e.target.value;
                            setNewOptions(updated);
                          }}
                          placeholder={`Option ${idx + 1}`}
                          className="flex-1 bg-zinc-900/90 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-brand-accent"
                        />
                        {newOptions.length > 2 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveOptionField(idx)}
                            className="p-1.5 text-zinc-500 hover:text-red-400 transition-colors"
                            title="Remove option"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2.5 pt-1">
                  <input
                    type="checkbox"
                    id="bannerCheckbox"
                    checked={triggerBanner}
                    onChange={(e) => setTriggerBanner(e.target.checked)}
                    className="rounded border-zinc-700 text-brand-accent focus:ring-0 w-4 h-4 bg-zinc-900"
                  />
                  <label htmlFor="bannerCheckbox" className="text-xs text-zinc-300 select-none">
                    Pin active alert banner in attendee app
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={loading || !newQuestion.trim()}
                  className="w-full py-3 rounded-2xl bg-brand-accent hover:bg-brand-accent-hover font-bold text-xs shadow-md transition-all disabled:opacity-50"
                >
                  {loading ? 'Creating...' : 'Create Poll & Generate Room Code'}
                </button>
              </form>
            </div>

            {/* Existing Polls Table with Live Mini-Bars */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold flex items-center gap-2">
                  <span>Auditorium Polls</span>
                  <span className="text-xs font-mono text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded-full border border-white/5">
                    {polls.length} Total
                  </span>
                </h2>

                <button
                  onClick={loadPolls}
                  className="text-xs text-zinc-400 hover:text-white flex items-center gap-1 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Refresh</span>
                </button>
              </div>

              <div className="space-y-3.5">
                {polls.map((poll) => {
                  const totalVotes = poll.total_votes || 0;

                  return (
                    <div
                      key={poll.id}
                      className="glass-card rounded-2xl p-5 space-y-4 transition-all"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono font-black text-sm text-brand-accent bg-zinc-900 px-3 py-1 rounded-xl border border-white/10">
                            #{poll.room_code}
                          </span>
                          <span
                            className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                              poll.status === 'open'
                                ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/30'
                                : poll.status === 'closed'
                                ? 'bg-zinc-800 text-zinc-400'
                                : 'bg-amber-950 text-amber-400'
                            }`}
                          >
                            {poll.status}
                          </span>
                          {poll.trigger_home_banner && (
                            <span className="text-[10px] font-bold text-red-400 bg-red-950/60 px-2.5 py-0.5 rounded-full border border-red-500/20">
                              App Banner Active
                            </span>
                          )}
                        </div>

                        {/* Direct Projectionist Actions */}
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleCopyCode(poll.room_code)}
                            className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-white/10 text-xs text-zinc-300 hover:text-white flex items-center gap-1 transition-colors"
                            title="Copy Direct URL"
                          >
                            {copiedCode === poll.room_code ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-400" />
                                <span className="text-emerald-400">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy Link</span>
                              </>
                            )}
                          </button>

                          <a
                            href={`/stage/${poll.room_code}`}
                            target="_blank"
                            rel="noreferrer"
                            className="px-3 py-1 rounded-lg bg-brand-accent/20 text-brand-accent hover:bg-brand-accent/30 text-xs font-bold flex items-center gap-1 transition-colors border border-brand-accent/30"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Stage View</span>
                          </a>
                        </div>
                      </div>

                      <h3 className="text-sm font-bold text-white leading-snug">
                        {poll.question}
                      </h3>

                      {/* Live Mini Progress Bars */}
                      <div className="space-y-2 pt-1">
                        {poll.options.map((opt, idx) => {
                          const count = poll.counts?.[opt.id] ?? 0;
                          const percent = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                          const letter = String.fromCharCode(65 + idx);

                          return (
                            <div key={opt.id} className="space-y-1">
                              <div className="flex justify-between text-xs text-zinc-300">
                                <span className="truncate pr-2">
                                  <strong className="font-mono text-zinc-400 mr-1.5">{letter}.</strong>
                                  {opt.text}
                                </span>
                                <span className="font-mono text-zinc-400 flex-shrink-0">
                                  {count} ({percent}%)
                                </span>
                              </div>
                              <div className="w-full h-1.5 bg-zinc-900 rounded-full overflow-hidden border border-white/5">
                                <div
                                  className="h-full bg-brand-accent transition-all duration-500 rounded-full"
                                  style={{ width: `${percent}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Footer Actions */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/5 text-xs">
                        <div className="flex items-center gap-2">
                          {poll.status !== 'open' ? (
                            <button
                              onClick={() => handleStatusToggle(poll.id, 'open', true)}
                              className="px-3 py-1 rounded-lg bg-emerald-600/30 text-emerald-300 hover:bg-emerald-600/50 font-bold transition-colors"
                            >
                              Go Live on Stage
                            </button>
                          ) : (
                            <button
                              onClick={() => handleStatusToggle(poll.id, 'closed', false)}
                              className="px-3 py-1 rounded-lg bg-zinc-800 text-zinc-300 hover:bg-zinc-700 font-bold transition-colors"
                            >
                              Pause Voting
                            </button>
                          )}

                          <button
                            onClick={() => handleSimulateVote(poll.id)}
                            className="px-2.5 py-1 rounded-lg text-zinc-400 hover:text-white bg-zinc-900/80 border border-white/5 transition-colors"
                            title="Simulate +1 Vote"
                          >
                            +1 Test Vote
                          </button>

                          {confirmResetId === poll.id ? (
                            <div className="flex items-center gap-1.5">
                              <span className="text-amber-400 text-[11px]">Confirm reset?</span>
                              <button
                                onClick={() => handleResetVotes(poll.id)}
                                className="px-2 py-0.5 rounded bg-red-600 text-white font-bold text-[11px]"
                              >
                                Yes, Reset
                              </button>
                              <button
                                onClick={() => setConfirmResetId(null)}
                                className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 text-[11px]"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setConfirmResetId(poll.id)}
                              className="px-2.5 py-1 rounded-lg text-zinc-400 hover:text-zinc-200 flex items-center gap-1 transition-colors"
                              title="Reset votes to 0"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Reset Votes</span>
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-[11px] font-mono text-zinc-500">
                            Total: {totalVotes} votes
                          </span>
                          <button
                            onClick={() => handleDeletePoll(poll.id)}
                            className="p-1 text-zinc-500 hover:text-red-400 transition-colors"
                            aria-label="Delete poll"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================
            TAB 2: LIVE STAGE DELAY & ANNOUNCEMENTS CONTROLLER
            =================================================================== */}
        {activeTab === 'stage_delay' && (
          <div className="max-w-2xl mx-auto glass-card rounded-3xl p-6 md:p-8 space-y-6 animate-fade-in">
            <div>
              <h2 className="text-lg font-bold flex items-center gap-2">
                <Clock className="w-5 h-5 text-brand-accent" />
                Live Stage Schedule Delay Offset
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                If the auditorium talks run behind or ahead of schedule, adjust the offset here. The companion app automatically shifts start times and recalculates "Happening Now" across all attendee phones without editing the master schedule.
              </p>
            </div>

            {/* Stepper Display */}
            <div className="text-center p-6 rounded-2xl bg-zinc-900 border border-white/10 space-y-3">
              <span className="text-xs font-bold text-zinc-400 uppercase tracking-widest">
                Active Schedule Delay
              </span>
              <p className="text-5xl font-black font-mono text-white tracking-tight">
                {delayMinutes >= 0 ? `+${delayMinutes}` : delayMinutes}
                <span className="text-xl text-zinc-400 ml-1">min</span>
              </p>

              {/* Quick Preset Steppers */}
              <div className="flex items-center justify-center gap-2 pt-2 flex-wrap">
                <button
                  onClick={() => handleSaveDelay(0)}
                  disabled={delaySaving}
                  className="px-3.5 py-1.5 rounded-xl glass-pill text-xs font-bold text-zinc-300 hover:text-white"
                >
                  On Time (0)
                </button>
                <button
                  onClick={() => handleSaveDelay(delayMinutes + 5)}
                  disabled={delaySaving}
                  className="px-3.5 py-1.5 rounded-xl glass-pill text-xs font-bold text-zinc-300 hover:text-white"
                >
                  +5 min
                </button>
                <button
                  onClick={() => handleSaveDelay(delayMinutes + 10)}
                  disabled={delaySaving}
                  className="px-3.5 py-1.5 rounded-xl glass-pill text-xs font-bold text-zinc-300 hover:text-white"
                >
                  +10 min
                </button>
                <button
                  onClick={() => handleSaveDelay(delayMinutes + 15)}
                  disabled={delaySaving}
                  className="px-3.5 py-1.5 rounded-xl glass-pill text-xs font-bold text-zinc-300 hover:text-white"
                >
                  +15 min
                </button>
                <button
                  onClick={() => handleSaveDelay(delayMinutes + 20)}
                  disabled={delaySaving}
                  className="px-3.5 py-1.5 rounded-xl glass-pill text-xs font-bold text-zinc-300 hover:text-white"
                >
                  +20 min
                </button>
                <button
                  onClick={() => handleSaveDelay(Math.max(-30, delayMinutes - 5))}
                  disabled={delaySaving}
                  className="px-3.5 py-1.5 rounded-xl glass-pill text-xs font-bold text-zinc-400 hover:text-white"
                >
                  -5 min
                </button>
              </div>
            </div>

            {/* Live Banner Message Controller */}
            <div className="space-y-4 pt-2">
              <div className="flex justify-between items-center">
                <label className="text-xs font-bold text-zinc-300 uppercase tracking-wider block">
                  Top App Announcement Banner
                </label>
                <span className="text-[11px] text-zinc-500">Pinned at the top of attendee feeds</span>
              </div>

              {/* Banner Templates */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setBannerMessage('☕ Coffee & Networking Break extended by 10 minutes.')}
                  className="p-2 rounded-xl bg-zinc-900 border border-white/5 hover:border-white/15 text-left text-xs transition-colors"
                >
                  <p className="font-bold text-zinc-200 truncate">Coffee Break</p>
                  <p className="text-[10px] text-zinc-400 truncate">+10 mins extended</p>
                </button>
                <button
                  type="button"
                  onClick={() => setBannerMessage('🚪 Auditorium doors opening in 5 minutes — please take your seats.')}
                  className="p-2 rounded-xl bg-zinc-900 border border-white/5 hover:border-white/15 text-left text-xs transition-colors"
                >
                  <p className="font-bold text-zinc-200 truncate">Take Seats</p>
                  <p className="text-[10px] text-zinc-400 truncate">5-minute call</p>
                </button>
                <button
                  type="button"
                  onClick={() => setBannerMessage('🍽️ Lunch is now being served in the main gallery lounge.')}
                  className="p-2 rounded-xl bg-zinc-900 border border-white/5 hover:border-white/15 text-left text-xs transition-colors"
                >
                  <p className="font-bold text-zinc-200 truncate">Lunch Served</p>
                  <p className="text-[10px] text-zinc-400 truncate">Gallery lounge</p>
                </button>
                <button
                  type="button"
                  onClick={() => setBannerMessage('⚡ Afternoon session will resume at 2:00 PM.')}
                  className="p-2 rounded-xl bg-zinc-900 border border-white/5 hover:border-white/15 text-left text-xs transition-colors"
                >
                  <p className="font-bold text-zinc-200 truncate">Afternoon Resume</p>
                  <p className="text-[10px] text-zinc-400 truncate">2:00 PM sharp</p>
                </button>
              </div>

              <textarea
                rows={2}
                value={bannerMessage}
                onChange={(e) => setBannerMessage(e.target.value)}
                placeholder="e.g. Welcome to TEDx! Session 2 begins at 11:15 AM."
                className="w-full bg-zinc-900 border border-white/10 rounded-2xl p-3.5 text-xs text-white focus:outline-none focus:border-brand-accent"
              />

              {/* Attendee Screen Preview */}
              {bannerMessage && (
                <div className="p-3 rounded-2xl bg-brand-accent/10 border border-brand-accent/30 text-xs text-zinc-200 space-y-1">
                  <span className="text-[10px] font-mono font-bold uppercase text-brand-accent block">
                    Attendee App Live Preview:
                  </span>
                  <p className="font-medium text-white">{bannerMessage}</p>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  onClick={() => {
                    setBannerMessage('');
                    handleSaveDelay(delayMinutes, '');
                  }}
                  className="text-xs text-zinc-500 hover:text-red-400 transition-colors"
                >
                  Clear Banner
                </button>

                <button
                  onClick={() => handleSaveDelay(delayMinutes, bannerMessage)}
                  disabled={delaySaving}
                  className="px-6 py-2.5 rounded-xl bg-brand-accent hover:bg-brand-accent-hover text-white text-xs font-bold shadow-md transition-all"
                >
                  {delaySaving ? 'Publishing...' : 'Publish Announcement'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================
            TAB 3: PUSH NOTIFICATION BROADCASTER WITH LOCK SCREEN PREVIEW
            =================================================================== */}
        {activeTab === 'push' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-fade-in">
            {/* Left: Dispatch Form */}
            <div className="lg:col-span-7 glass-card rounded-3xl p-6 space-y-6">
              <div>
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <Send className="w-5 h-5 text-brand-accent" />
                  Dispatch Push Notification
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Sends high-priority alerts to attendee lock screens via Apple APNs & Google FCM.
                </p>
              </div>

              {pushSuccessMsg && (
                <div className="p-3.5 rounded-2xl bg-emerald-950/70 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                  <span>{pushSuccessMsg}</span>
                </div>
              )}

              {/* Quick Preset Buttons */}
              <div>
                <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider block mb-2">
                  One-Tap Presets
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPushTitle('Session Starting in 5 Minutes');
                      setPushBody('Please take your seats in the main auditorium for the upcoming talk.');
                    }}
                    className="glass-pill text-left p-2.5 rounded-xl text-xs text-zinc-300 hover:text-white"
                  >
                    <p className="font-bold text-white truncate">5-Min Call</p>
                    <p className="text-[10px] text-zinc-400 truncate">Take seats</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPushTitle('Live Stage Poll Open!');
                      setPushBody('Enter room code #4921 in your app to vote on the speaker question.');
                    }}
                    className="glass-pill text-left p-2.5 rounded-xl text-xs text-zinc-300 hover:text-white"
                  >
                    <p className="font-bold text-white truncate">Live Poll Alert</p>
                    <p className="text-[10px] text-zinc-400 truncate">Join code #4921</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPushTitle('Backstage Feed Updated');
                      setPushBody('Fresh photos from behind the scenes are now live in the app.');
                    }}
                    className="glass-pill text-left p-2.5 rounded-xl text-xs text-zinc-300 hover:text-white"
                  >
                    <p className="font-bold text-white truncate">BTS Photos</p>
                    <p className="text-[10px] text-zinc-400 truncate">Gallery update</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPushTitle('Reception Starting');
                      setPushBody('Join us in the atrium for networking, drinks, and speaker book signings.');
                    }}
                    className="glass-pill text-left p-2.5 rounded-xl text-xs text-zinc-300 hover:text-white"
                  >
                    <p className="font-bold text-white truncate">Closing Reception</p>
                    <p className="text-[10px] text-zinc-400 truncate">Atrium networking</p>
                  </button>
                </div>
              </div>

              <form onSubmit={handleSendPush} className="space-y-4">
                <div>
                  <div className="flex justify-between text-[11px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    <span>Notification Title</span>
                    <span className="font-mono">{pushTitle.length}/50</span>
                  </div>
                  <input
                    type="text"
                    required
                    maxLength={50}
                    value={pushTitle}
                    onChange={(e) => setPushTitle(e.target.value)}
                    placeholder="e.g. Session 2 Starting Soon"
                    className="w-full bg-zinc-900 border border-white/10 rounded-2xl px-4 py-3 text-sm text-white focus:outline-none focus:border-brand-accent"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    <span>Message Body</span>
                    <span className="font-mono">{pushBody.length}/150</span>
                  </div>
                  <textarea
                    required
                    rows={3}
                    maxLength={150}
                    value={pushBody}
                    onChange={(e) => setPushBody(e.target.value)}
                    placeholder="Brief message displayed on lock screens..."
                    className="w-full bg-zinc-900 border border-white/10 rounded-2xl p-4 text-sm text-white focus:outline-none focus:border-brand-accent"
                  />
                </div>

                <button
                  type="submit"
                  disabled={pushSending || !pushTitle.trim() || !pushBody.trim()}
                  className="w-full py-3.5 rounded-2xl bg-brand-accent hover:bg-brand-accent-hover text-white font-bold text-sm shadow-md disabled:opacity-50 transition-all flex items-center justify-center gap-2"
                >
                  <Radio className="w-4 h-4" />
                  <span>{pushSending ? 'Broadcasting...' : 'Broadcast Push Notification'}</span>
                </button>
              </form>
            </div>

            {/* Right: Realistic Mobile Lock Screen Simulator */}
            <div className="lg:col-span-5 flex flex-col items-center justify-center space-y-4">
              <div className="flex items-center gap-2 bg-zinc-900 p-1 rounded-full border border-white/10">
                <button
                  onClick={() => setPreviewDevice('ios')}
                  className={`px-3 py-1 rounded-full text-xs font-bold transition-all ${
                    previewDevice === 'ios' ? 'bg-white/15 text-white' : 'text-zinc-400'
                  }`}
                >
                  iOS Preview
                </button>
                <button
                  onClick={() => setPreviewDevice('android')}
                  className={`px-3 py-1 rounded-full text-xs font-bold transition-all ${
                    previewDevice === 'android' ? 'bg-white/15 text-white' : 'text-zinc-400'
                  }`}
                >
                  Android Preview
                </button>
              </div>

              <div className="w-full max-w-xs rounded-[2.5rem] bg-black border-4 border-zinc-800 p-4 shadow-2xl relative">
                {/* Dynamic Island / Notch */}
                {previewDevice === 'ios' ? (
                  <div className="w-24 h-4 bg-zinc-900 rounded-full mx-auto mb-8" />
                ) : (
                  <div className="w-3 h-3 bg-zinc-800 rounded-full mx-auto mb-6" />
                )}

                {/* Lock Screen Clock */}
                <div className="text-center my-6">
                  <p className="text-4xl font-extralight text-white font-sans tracking-tight">
                    {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-1">
                    {new Date().toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}
                  </p>
                </div>

                {/* Simulated Notification Banner */}
                <div className="rounded-2xl bg-zinc-900/90 border border-white/15 p-3.5 shadow-xl backdrop-blur-xl animate-slide-up">
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-1.5">
                      <div className="w-4 h-4 rounded-md bg-brand-accent flex items-center justify-center text-[9px] font-black text-white">
                        T
                      </div>
                      <span className="text-[10px] font-bold text-zinc-200 uppercase tracking-wider">
                        TEDx Companion
                      </span>
                    </div>
                    <span className="text-[9px] text-zinc-500 font-mono">now</span>
                  </div>

                  <p className="text-xs font-bold text-white leading-tight">
                    {pushTitle || 'Notification Title'}
                  </p>
                  <p className="text-[11px] text-zinc-300 leading-snug mt-0.5">
                    {pushBody || 'Message body text will appear here as you type...'}
                  </p>
                </div>
              </div>

              {/* Sent Broadcasts History */}
              <div className="w-full max-w-xs space-y-2 pt-2">
                <span className="text-[11px] font-mono font-bold text-zinc-500 uppercase tracking-wider block">
                  Broadcast Log
                </span>
                <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                  {pushHistory.map((item) => (
                    <div
                      key={item.id}
                      className="p-2 rounded-xl bg-zinc-900/60 border border-white/5 text-[11px] space-y-0.5"
                    >
                      <div className="flex justify-between text-zinc-400">
                        <strong className="text-white truncate max-w-[140px]">{item.title}</strong>
                        <span className="font-mono text-[10px]">{item.delivered} delivered</span>
                      </div>
                      <p className="text-zinc-400 truncate">{item.body}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================
            TAB 4: EVENTORA PARTICIPANT INGESTION
            =================================================================== */}
        {activeTab === 'eventora' && (
          <div className="max-w-3xl mx-auto glass-card rounded-3xl p-6 md:p-8 space-y-6 animate-fade-in">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
                  Attendee Ticket Sync (Eventora CSV)
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Import your participant export CSV file here to update tickets across the attendee app in under 10 seconds.
                </p>
              </div>

              <button
                type="button"
                onClick={handleDownloadSampleCSV}
                className="px-3 py-1.5 rounded-xl bg-zinc-900 border border-white/10 hover:border-white/20 text-xs font-semibold text-zinc-300 hover:text-white flex items-center gap-1.5 transition-colors self-start sm:self-auto"
              >
                <Download className="w-3.5 h-3.5 text-zinc-400" />
                <span>Sample CSV</span>
              </button>
            </div>

            {importSuccessMsg && (
              <div className="p-4 rounded-2xl bg-emerald-950/70 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0" />
                <span>{importSuccessMsg}</span>
              </div>
            )}

            {/* Drop Zone */}
            <div className="border-2 border-dashed border-zinc-700 hover:border-brand-accent/60 rounded-3xl p-8 text-center cursor-pointer transition-colors relative bg-zinc-900/40">
              <input
                type="file"
                accept=".csv,.tsv,.txt"
                onChange={handleCSVUpload}
                className="absolute inset-0 opacity-0 cursor-pointer"
              />
              <Upload className="w-10 h-10 text-zinc-500 mx-auto mb-3" />
              <p className="text-sm font-bold text-white">Click or drag & drop Eventora CSV file</p>
              <p className="text-xs text-zinc-400 mt-1">Accepts standard participant exports (.csv)</p>
            </div>

            {/* Parsed Summary & Table Preview */}
            {parsedCSV && (
              <div className="space-y-4 border-t border-zinc-800 pt-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <span className="text-zinc-300">
                    Parsed: <strong className="text-white">{parsedCSV.validRows.length}</strong> valid attendee tickets
                  </span>
                  {parsedCSV.errors.length > 0 && (
                    <span className="text-amber-400 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      {parsedCSV.errors.length} skipped rows
                    </span>
                  )}
                </div>

                {/* Search Bar for Parsed Records */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={csvSearchQuery}
                    onChange={(e) => setCsvSearchQuery(e.target.value)}
                    placeholder="Filter preview by name or email..."
                    className="w-full bg-zinc-900 border border-white/10 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-brand-accent"
                  />
                </div>

                {/* Sample Preview Table */}
                <div className="rounded-xl border border-white/10 overflow-hidden text-xs max-h-56 overflow-y-auto">
                  <table className="w-full text-left">
                    <thead className="bg-zinc-900 text-zinc-400 font-mono text-[10px] uppercase sticky top-0">
                      <tr>
                        <th className="p-2.5">Name</th>
                        <th className="p-2.5">Email</th>
                        <th className="p-2.5">Tier</th>
                        <th className="p-2.5">Seat</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/80">
                      {parsedCSV.validRows
                        .filter(
                          (r) =>
                            !csvSearchQuery ||
                            r.attendee_name.toLowerCase().includes(csvSearchQuery.toLowerCase()) ||
                            r.attendee_email.toLowerCase().includes(csvSearchQuery.toLowerCase())
                        )
                        .slice(0, 10)
                        .map((r, i) => (
                          <tr key={i} className="text-zinc-300 hover:bg-white/5 transition-colors">
                            <td className="p-2.5 font-medium text-white truncate max-w-[140px]">
                              {r.attendee_name}
                            </td>
                            <td className="p-2.5 truncate max-w-[160px] font-mono text-zinc-400">
                              {r.attendee_email}
                            </td>
                            <td className="p-2.5">
                              <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300 text-[10px]">
                                {r.ticket_type}
                              </span>
                            </td>
                            <td className="p-2.5 font-mono text-zinc-400">{r.seat_info || 'General'}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>

                {/* Progress bar during bulk import */}
                {importing && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex justify-between text-xs font-mono text-zinc-400">
                      <span>Importing tickets...</span>
                      <span>{importProgress}%</span>
                    </div>
                    <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-300"
                        style={{ width: `${importProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                <button
                  onClick={handleRunBulkImport}
                  disabled={importing || parsedCSV.validRows.length === 0}
                  className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-md disabled:opacity-50 transition-all"
                >
                  {importing ? 'Importing Tickets...' : `Execute Ticket Sync (${parsedCSV.validRows.length} Tickets)`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
