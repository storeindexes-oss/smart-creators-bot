import React from 'react';
import { Cpu, HardDrive, Database, Users, CheckCircle2, Zap, Clock, Activity } from 'lucide-react';
import { SystemMetrics } from '../types';

interface MetricsOverviewProps {
  metrics: SystemMetrics | null;
}

export const MetricsOverview: React.FC<MetricsOverviewProps> = ({ metrics }) => {
  if (!metrics) {
    return (
      <div className="p-8 text-center text-slate-500 flex flex-col items-center justify-center">
        <Activity className="w-8 h-8 animate-spin text-indigo-500 mb-2" />
        <p>جارٍ تحميل المؤشرات الحية للنظام...</p>
      </div>
    );
  }

  const formatUptime = (sec: number) => {
    const hours = Math.floor(sec / 3600);
    const minutes = Math.floor((sec % 3600) / 60);
    const seconds = sec % 60;
    if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
    if (minutes > 0) return `${minutes}m ${seconds}s`;
    return `${seconds}s`;
  };

  const cards = [
    {
      title: 'استخدام المعالج (CPU)',
      value: `${metrics.cpu}%`,
      sub: 'النواة المتعددة',
      icon: Cpu,
      color: metrics.cpu > 80 ? 'text-rose-400' : 'text-cyan-400',
      barColor: metrics.cpu > 80 ? 'bg-rose-500' : 'bg-cyan-500',
      percent: metrics.cpu,
    },
    {
      title: 'استهلاك الذاكرة (RAM)',
      value: `${metrics.ram}%`,
      sub: `${((metrics.ram / 100) * metrics.ramTotalGb).toFixed(1)} GB / ${metrics.ramTotalGb} GB`,
      icon: Database,
      color: metrics.ram > 80 ? 'text-rose-400' : 'text-indigo-400',
      barColor: metrics.ram > 80 ? 'bg-rose-500' : 'bg-indigo-500',
      percent: metrics.ram,
    },
    {
      title: 'مساحة القرص (Storage)',
      value: `${metrics.disk}%`,
      sub: `${((metrics.disk / 100) * metrics.diskTotalGb).toFixed(1)} GB / ${metrics.diskTotalGb} GB`,
      icon: HardDrive,
      color: 'text-amber-400',
      barColor: 'bg-amber-500',
      percent: metrics.disk,
    },
    {
      title: 'المهام قيد التحميل الآن',
      value: `${metrics.downloads}`,
      sub: `محرك المهام: ${metrics.queueBackend}`,
      icon: Zap,
      color: 'text-emerald-400',
      barColor: 'bg-emerald-500',
      percent: Math.min(metrics.downloads * 25, 100),
    },
    {
      title: 'إجمالي تنزيلات اليوم',
      value: `${metrics.downloadsToday}`,
      sub: `معدل النجاح: ${metrics.successRate}%`,
      icon: CheckCircle2,
      color: 'text-teal-400',
      barColor: 'bg-teal-500',
      percent: metrics.successRate,
    },
    {
      title: 'زمن تشغيل الخادم (Uptime)',
      value: formatUptime(metrics.uptimeSeconds),
      sub: `مستخدمون نشطون: ${metrics.activeUsers}`,
      icon: Clock,
      color: 'text-purple-400',
      barColor: 'bg-purple-500',
      percent: 100,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-slate-900/60 p-4 rounded-xl border border-slate-800">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Activity className="w-5 h-5 text-indigo-400" />
            <span>لوحة المؤشرات الحية والأداء</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            مراقبة واستهلاك الموارد الحقيقية للبوت ومحرك استخراج الوسائط
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-md bg-slate-800 text-slate-300 border border-slate-700">
            محرك الطابور: <strong className="text-indigo-400">{metrics.queueBackend}</strong>
          </span>
          <span className="px-2.5 py-1 rounded-md bg-slate-800 text-slate-300 border border-slate-700">
            تحديث فوري عبر WebSocket
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card, idx) => {
          const Icon = card.icon;
          return (
            <div
              key={idx}
              className="bg-slate-900/80 border border-slate-800/80 rounded-xl p-5 hover:border-slate-700 transition-all shadow-sm"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-medium text-slate-400">{card.title}</span>
                <div className={`p-2 rounded-lg bg-slate-800/80 ${card.color}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="flex items-baseline justify-between mb-2">
                <span className="text-2xl font-bold text-white tracking-tight">{card.value}</span>
                <span className="text-xs text-slate-400 font-medium">{card.sub}</span>
              </div>
              <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                <div
                  className={`h-full ${card.barColor} transition-all duration-500 rounded-full`}
                  style={{ width: `${card.percent}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
