import React, { useEffect, useState } from 'react';
import { Activity, Server, Radio, ShieldCheck, DownloadCloud, Terminal, Settings, FileCode2, Bot, Users } from 'lucide-react';
import { TelegramService, TelegramBotInfo } from '../services/telegramService';
import { engine } from '../services/engineService';

interface NavbarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  online: boolean;
  activeDownloads: number;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  online,
  activeDownloads,
}) => {
  const [botInfo, setBotInfo] = useState<TelegramBotInfo | null>(null);
  const [usersCount, setUsersCount] = useState<number>(() => engine.getUsers().length);

  useEffect(() => {
    const unsub = engine.onUsersChange((users) => {
      setUsersCount(users.length);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const token = TelegramService.getSavedToken();
    if (token) {
      TelegramService.testToken(token).then((res) => {
        if (res.ok && res.bot) {
          setBotInfo(res.bot);
        }
      });
    }
  }, [activeTab]);

  const tabs = [
    { id: 'downloader', label: 'تحميل وسائط (Media Engine)', icon: DownloadCloud },
    { id: 'users', label: 'المستخدمين (Users Panel)', icon: Users, count: usersCount },
    { id: 'queue', label: 'قائمة المهام (Queue)', icon: Activity, count: activeDownloads },
    { id: 'metrics', label: 'المؤشرات الحية (Metrics)', icon: Server },
    { id: 'logs', label: 'السجلات (Logs Stream)', icon: Terminal },
    { id: 'settings', label: 'الإعدادات (Config)', icon: Settings },
    { id: 'api', label: 'واجهة API & Schemas', icon: FileCode2 },
  ];

  return (
    <header className="bg-slate-900/90 backdrop-blur border-b border-slate-800 sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo & Title */}
          <div className="flex items-center space-x-3 rtl:space-x-reverse">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center shadow-lg shadow-indigo-500/20 text-white font-bold text-lg">
              ⚡
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-white text-base tracking-tight">Smart Creators Bot</span>
                <span className="bg-indigo-950 text-indigo-400 border border-indigo-800 text-[10px] font-semibold px-2 py-0.5 rounded-full">
                  v3.3.0 Engine
                </span>
              </div>
              <p className="text-xs text-slate-400">Cloud Media Extractor & Admin Diagnostics</p>
            </div>
          </div>

          {/* Status badge */}
          <div className="flex items-center gap-3">
            {botInfo ? (
              <a
                href={botInfo.username ? `https://t.me/${botInfo.username}` : '#'}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-950/80 border border-indigo-700/80 text-xs text-indigo-300 hover:text-indigo-200 transition-colors"
                title="بوت تيليجرام الحقيقي متصل"
              >
                <Bot className="w-3.5 h-3.5 text-indigo-400" />
                <span className="font-medium">@{botInfo.username || botInfo.first_name}</span>
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              </a>
            ) : (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-800/80 border border-slate-700 text-xs text-slate-300">
                <span className={`w-2 h-2 rounded-full ${online ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
                <span>{online ? 'النظام متصل وجاهز' : 'غير متصل'}</span>
              </div>
            )}

            <div className="hidden md:flex items-center gap-1 px-3 py-1.5 rounded-full bg-emerald-950/50 border border-emerald-800/60 text-xs text-emerald-400">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>FastAPI + RQ Gateway</span>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <nav className="flex space-x-1 rtl:space-x-reverse overflow-x-auto no-scrollbar py-2 border-t border-slate-800/60">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`tab-btn-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
                {tab.count !== undefined && tab.count > 0 && (
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                    isActive ? 'bg-white text-indigo-700' : 'bg-indigo-900 text-indigo-300 border border-indigo-700'
                  }`}>
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
};
