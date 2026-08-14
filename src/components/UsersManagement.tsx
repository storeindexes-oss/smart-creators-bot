import React, { useState, useEffect } from 'react';
import {
  Users,
  UserCheck,
  UserX,
  Crown,
  Search,
  Filter,
  Send,
  Download,
  Plus,
  RefreshCw,
  MoreVertical,
  Shield,
  MessageSquare,
  Copy,
  Check,
  Trash2,
  Tv,
  Smartphone,
  Radio,
  ExternalLink,
  Sparkles,
  AlertCircle,
  Clock,
  Activity,
  Edit3,
} from 'lucide-react';
import { BotUser } from '../types';
import { engine } from '../services/engineService';
import { TelegramService } from '../services/telegramService';
import { useToast } from '../context/ToastContext';

interface UsersManagementProps {
  onRefresh?: () => void;
}

export const UsersManagement: React.FC<UsersManagementProps> = () => {
  const toast = useToast();
  const [users, setUsers] = useState<BotUser[]>(() => engine.getUsers());
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'last_active' | 'downloads' | 'first_seen'>('last_active');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Modals state
  const [selectedUser, setSelectedUser] = useState<BotUser | null>(null);
  const [isMsgModalOpen, setIsMsgModalOpen] = useState(false);
  const [isBroadcastModalOpen, setIsBroadcastModalOpen] = useState(false);
  const [isAddUserModalOpen, setIsAddUserModalOpen] = useState(false);
  const [isEditUserModalOpen, setIsEditUserModalOpen] = useState(false);

  // Direct message state
  const [msgText, setMsgText] = useState('');
  const [isSendingMsg, setIsSendingMsg] = useState(false);

  // Broadcast state
  const [broadcastText, setBroadcastText] = useState('');
  const [broadcastTarget, setBroadcastTarget] = useState<'all' | 'vip' | 'active'>('all');
  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [broadcastProgress, setBroadcastProgress] = useState<{ sent: number; total: number; failed: number } | null>(null);

  // New user form state
  const [newUserForm, setNewUserForm] = useState({
    chat_id: '',
    first_name: '',
    username: '',
    type: 'private' as const,
    status: 'active' as const,
    notes: '',
  });

  // Edit user state
  const [editUserForm, setEditUserForm] = useState<Partial<BotUser>>({});

  useEffect(() => {
    const unsub = engine.onUsersChange((updated) => {
      setUsers(updated);
    });
    return () => unsub();
  }, []);

  const refreshUsers = () => {
    setUsers(engine.getUsers());
    toast.success('تم تحديث قائمة المستخدمين');
  };

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(text);
    toast.info('تم نسخ المعرف إلى الحافظة');
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Toggle user status (VIP / Active / Blocked)
  const handleToggleStatus = (user: BotUser, newStatus: BotUser['status']) => {
    engine.updateUser(user.chat_id, { status: newStatus });
    toast.success(`تم تغيير حالة المستخدم إلى: ${getStatusLabel(newStatus)}`);
  };

  const handleDeleteUser = (user: BotUser) => {
    if (window.confirm(`هل أنت متأكد من حذف المستخدم (${user.first_name || user.chat_id}) نهائياً؟`)) {
      engine.deleteUser(user.chat_id);
      toast.info('تم حذف المستخدم من السجل');
    }
  };

  // Send single message via Telegram API
  const handleSendDirectMessage = async () => {
    if (!selectedUser || !msgText.trim()) return;

    const token = TelegramService.getSavedToken() || engine.getSettings().BOT_TOKEN;
    if (!token || token === '••••••••') {
      toast.error('يرجى ضبط توكن بوت تيليجرام أولاً من الإعدادات لإرسال الرسائل');
      return;
    }

    setIsSendingMsg(true);
    try {
      const res = await TelegramService.sendMessage(token, selectedUser.chat_id, msgText);
      if (res.ok) {
        toast.success(`تم إرسال الرسالة بنجاح إلى ${selectedUser.first_name || selectedUser.chat_id}`);
        setMsgText('');
        setIsMsgModalOpen(false);
      } else {
        toast.error(`فشل الإرسال: ${res.error || 'تعذر الوصول للمستخدم'}`);
      }
    } catch (e: any) {
      toast.error(`خطأ أثناء الإرسال: ${e?.message || 'خطأ غير معروف'}`);
    } finally {
      setIsSendingMsg(false);
    }
  };

  // Broadcast message to all matching users
  const handleBroadcast = async () => {
    if (!broadcastText.trim()) return;

    const token = TelegramService.getSavedToken() || engine.getSettings().BOT_TOKEN;
    if (!token || token === '••••••••') {
      toast.error('يرجى ضبط توكن بوت تيليجرام أولاً من الإعدادات');
      return;
    }

    let targetUsers = users;
    if (broadcastTarget === 'vip') {
      targetUsers = users.filter((u) => u.status === 'vip');
    } else if (broadcastTarget === 'active') {
      targetUsers = users.filter((u) => u.status !== 'blocked');
    }

    if (targetUsers.length === 0) {
      toast.error('لا يوجد مستخدمين مطابقين لمعايير الإذاعة');
      return;
    }

    setIsBroadcasting(true);
    let sentCount = 0;
    let failedCount = 0;
    setBroadcastProgress({ sent: 0, total: targetUsers.length, failed: 0 });

    for (const u of targetUsers) {
      try {
        const res = await TelegramService.sendMessage(token, u.chat_id, broadcastText);
        if (res.ok) {
          sentCount++;
        } else {
          failedCount++;
        }
      } catch {
        failedCount++;
      }
      setBroadcastProgress({ sent: sentCount, total: targetUsers.length, failed: failedCount });
      // Small delay to respect Telegram flood limits
      await new Promise((r) => setTimeout(r, 150));
    }

    setIsBroadcasting(false);
    toast.success(`تمت الإذاعة بنجاح! أُرسلت لـ ${sentCount} مستخدم (فشل: ${failedCount})`);
    setBroadcastText('');
    setTimeout(() => {
      setIsBroadcastModalOpen(false);
      setBroadcastProgress(null);
    }, 2000);
  };

  // Add manual user
  const handleCreateUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserForm.chat_id.trim()) {
      toast.error('يرجى إدخال معرف الدردشة (Chat ID)');
      return;
    }

    const created = engine.recordUserActivity(
      newUserForm.chat_id.trim(),
      {
        username: newUserForm.username ? newUserForm.username.replace('@', '') : undefined,
        first_name: newUserForm.first_name || 'مستخدم جديد',
        type: newUserForm.type,
      },
      'Manual',
      true
    );

    if (newUserForm.status !== 'active') {
      engine.updateUser(created.chat_id, { status: newUserForm.status, notes: newUserForm.notes });
    }

    toast.success('تمت إضافة المستخدم بنجاح');
    setIsAddUserModalOpen(false);
    setNewUserForm({
      chat_id: '',
      first_name: '',
      username: '',
      type: 'private',
      status: 'active',
      notes: '',
    });
  };

  // Save edited user
  const handleSaveEditUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    engine.updateUser(selectedUser.chat_id, editUserForm);
    toast.success('تم حفظ التعديلات');
    setIsEditUserModalOpen(false);
  };

  // Export JSON / CSV
  const handleExportJSON = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(users, null, 2));
    const a = document.createElement('a');
    a.setAttribute('href', dataStr);
    a.setAttribute('download', `smart_creators_users_${Date.now()}.json`);
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast.success('تم تصدير قاعدة بيانات المستخدمين (JSON)');
  };

  const handleExportCSV = () => {
    const headers = ['Chat ID', 'First Name', 'Username', 'Type', 'Status', 'Total Downloads', 'Success Downloads', 'First Seen', 'Last Active', 'Platforms'];
    const rows = users.map((u) => [
      u.chat_id,
      `"${u.first_name || ''}"`,
      u.username ? `@${u.username}` : '',
      u.type,
      u.status,
      u.total_downloads,
      u.successful_downloads,
      u.first_seen,
      u.last_active,
      `"${(u.platforms_used || []).join(', ')}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const a = document.createElement('a');
    a.setAttribute('href', encodeURI(csvContent));
    a.setAttribute('download', `smart_creators_users_${Date.now()}.csv`);
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast.success('تم تصدير بيانات المستخدمين (CSV)');
  };

  // Filtered and Sorted Users
  const filteredUsers = users
    .filter((u) => {
      const q = searchQuery.toLowerCase().trim();
      const matchQuery =
        !q ||
        String(u.chat_id).toLowerCase().includes(q) ||
        (u.first_name && u.first_name.toLowerCase().includes(q)) ||
        (u.username && u.username.toLowerCase().includes(q)) ||
        (u.title && u.title.toLowerCase().includes(q)) ||
        (u.notes && u.notes.toLowerCase().includes(q));

      const matchStatus = statusFilter === 'all' || u.status === statusFilter;
      const matchType = typeFilter === 'all' || u.type === typeFilter;

      return matchQuery && matchStatus && matchType;
    })
    .sort((a, b) => {
      if (sortBy === 'downloads') return b.total_downloads - a.total_downloads;
      if (sortBy === 'first_seen') return new Date(b.first_seen).getTime() - new Date(a.first_seen).getTime();
      return new Date(b.last_active).getTime() - new Date(a.last_active).getTime();
    });

  // Calculate quick stats
  const totalUsersCount = users.length;
  const activeUsersCount = users.filter((u) => u.status === 'active').length;
  const vipUsersCount = users.filter((u) => u.status === 'vip').length;
  const blockedUsersCount = users.filter((u) => u.status === 'blocked').length;
  const totalRequests = users.reduce((acc, u) => acc + (u.total_downloads || 0), 0);

  const getStatusLabel = (status: BotUser['status']) => {
    switch (status) {
      case 'vip':
        return 'عضو مميز VIP';
      case 'blocked':
        return 'محظور Blocked';
      case 'admin':
        return 'مسؤول Admin';
      default:
        return 'نشط Active';
    }
  };

  const formatRelativeTime = (isoString?: string) => {
    if (!isoString) return 'غير محدد';
    try {
      const diff = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
      if (diff < 60) return 'الآن';
      if (diff < 3600) return `منذ ${Math.floor(diff / 60)} دقيقة`;
      if (diff < 86400) return `منذ ${Math.floor(diff / 3600)} ساعة`;
      return `منذ ${Math.floor(diff / 86400)} يوم`;
    } catch {
      return isoString;
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
                  لوحة مستخدمي البوت
                  <span className="text-xs bg-indigo-950 text-indigo-300 border border-indigo-800 px-2 py-0.5 rounded-full font-medium">
                    {totalUsersCount} مشترك
                  </span>
                </h1>
                <p className="text-xs text-slate-400">
                  إدارة المشتركين، ترقية العضويات، إرسال إذاعات جماعية ورسائل مباشرة عبر Telegram API
                </p>
              </div>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setIsBroadcastModalOpen(true)}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-lg shadow-indigo-600/20 transition-all cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>إذاعة رسالة جماعية (Broadcast)</span>
            </button>

            <button
              onClick={() => setIsAddUserModalOpen(true)}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-400" />
              <span>إضافة مستخدم</span>
            </button>

            <div className="flex items-center bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
              <button
                onClick={handleExportJSON}
                title="تصدير بصيغة JSON"
                className="px-3 py-2 text-xs text-slate-300 hover:bg-slate-700 hover:text-white transition-colors flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-cyan-400" />
                <span>JSON</span>
              </button>
              <div className="w-[1px] h-4 bg-slate-700" />
              <button
                onClick={handleExportCSV}
                title="تصدير بصيغة CSV"
                className="px-3 py-2 text-xs text-slate-300 hover:bg-slate-700 hover:text-white transition-colors flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                <span>CSV</span>
              </button>
            </div>

            <button
              onClick={refreshUsers}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white border border-slate-700 transition-colors"
              title="تحديث القائمة"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mt-6 pt-6 border-t border-slate-800/80">
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5">
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span className="text-xs font-medium">إجمالي المستخدمين</span>
              <Users className="w-4 h-4 text-indigo-400" />
            </div>
            <div className="text-xl font-bold text-white tracking-tight">{totalUsersCount}</div>
            <div className="text-[10px] text-slate-500 mt-0.5">مسجلين في الذاكرة</div>
          </div>

          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5">
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span className="text-xs font-medium">المستخدمين النشطين</span>
              <UserCheck className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-xl font-bold text-emerald-400 tracking-tight">{activeUsersCount}</div>
            <div className="text-[10px] text-emerald-500/80 mt-0.5">حالة نشطة ومصرحة</div>
          </div>

          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5">
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span className="text-xs font-medium">أعضاء VIP المميزين</span>
              <Crown className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-xl font-bold text-amber-400 tracking-tight">{vipUsersCount}</div>
            <div className="text-[10px] text-amber-500/80 mt-0.5">أولوية فائقة وسرعة قصوى</div>
          </div>

          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5">
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span className="text-xs font-medium">المستخدمين المحظورين</span>
              <UserX className="w-4 h-4 text-red-400" />
            </div>
            <div className="text-xl font-bold text-red-400 tracking-tight">{blockedUsersCount}</div>
            <div className="text-[10px] text-red-500/80 mt-0.5">ممنوعين من استخدام البوت</div>
          </div>

          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 col-span-2 sm:col-span-1">
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span className="text-xs font-medium">إجمالي الطلبات</span>
              <Activity className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="text-xl font-bold text-cyan-400 tracking-tight">{totalRequests}</div>
            <div className="text-[10px] text-cyan-500/80 mt-0.5">عمليات تحميل معالجة</div>
          </div>
        </div>
      </div>

      {/* Filter and Search Controls */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row items-center justify-between gap-3 shadow-lg">
        {/* Search */}
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث بالاسم، @username، أو Chat ID..."
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pr-9 pl-4 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-white"
            >
              ✕
            </button>
          )}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {/* Status Filter */}
          <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 px-2.5 py-1.5 rounded-xl text-xs text-slate-300">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-transparent text-xs text-white focus:outline-none cursor-pointer"
            >
              <option value="all" className="bg-slate-900 text-white">كل الحالات</option>
              <option value="active" className="bg-slate-900 text-white">النشطين فقط</option>
              <option value="vip" className="bg-slate-900 text-white">أعضاء VIP</option>
              <option value="blocked" className="bg-slate-900 text-white">المحظورين</option>
            </select>
          </div>

          {/* Type Filter */}
          <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 px-2.5 py-1.5 rounded-xl text-xs text-slate-300">
            <Smartphone className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="bg-transparent text-xs text-white focus:outline-none cursor-pointer"
            >
              <option value="all" className="bg-slate-900 text-white">كل الأنواع</option>
              <option value="private" className="bg-slate-900 text-white">محادثات خاصة</option>
              <option value="channel" className="bg-slate-900 text-white">قنوات تيليجرام</option>
              <option value="group" className="bg-slate-900 text-white">مجموعات</option>
            </select>
          </div>

          {/* Sort */}
          <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 px-2.5 py-1.5 rounded-xl text-xs text-slate-300">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-transparent text-xs text-white focus:outline-none cursor-pointer"
            >
              <option value="last_active" className="bg-slate-900 text-white">آخر نشاط</option>
              <option value="downloads" className="bg-slate-900 text-white">الأكثر تحميلاً</option>
              <option value="first_seen" className="bg-slate-900 text-white">تاريخ الانضمام</option>
            </select>
          </div>
        </div>
      </div>

      {/* Users Table / List */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
        {filteredUsers.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-16 h-16 rounded-2xl bg-slate-800/80 border border-slate-700 mx-auto flex items-center justify-center text-slate-500 mb-4">
              <Users className="w-8 h-8" />
            </div>
            <h3 className="text-base font-bold text-white mb-1">لا يوجد مستخدمين مطابقين</h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto mb-6">
              {searchQuery || statusFilter !== 'all' || typeFilter !== 'all'
                ? 'جرب تعديل كلمات البحث أو الفلاتر المحددة لعرض المستخدمين.'
                : 'لم يقم أي مستخدم بإرسال روابط للبوت حتى الآن، أو يمكنك إضافة مستخدم يدوياً.'}
            </p>
            <button
              onClick={() => setIsAddUserModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-lg shadow-indigo-600/20 transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة مستخدم جديد الآن</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-950/80 text-slate-400 border-b border-slate-800 font-semibold">
                <tr>
                  <th className="py-3.5 px-4">المستخدم / القناة</th>
                  <th className="py-3.5 px-4">معرف الدردشة (Chat ID)</th>
                  <th className="py-3.5 px-4">الحالة</th>
                  <th className="py-3.5 px-4">التحميلات</th>
                  <th className="py-3.5 px-4">المنصات</th>
                  <th className="py-3.5 px-4">آخر نشاط</th>
                  <th className="py-3.5 px-4 text-center">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredUsers.map((user) => {
                  const isVip = user.status === 'vip';
                  const isBlocked = user.status === 'blocked';
                  const isAdmin = user.status === 'admin';
                  const isChannel = user.type === 'channel' || String(user.chat_id).startsWith('-100');

                  return (
                    <tr
                      key={String(user.chat_id)}
                      className="hover:bg-slate-800/40 transition-colors group"
                    >
                      {/* User Info */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="relative">
                            <div
                              className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm shadow-inner ${
                                isVip
                                  ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                                  : isBlocked
                                  ? 'bg-red-500/20 text-red-400 border border-red-500/40'
                                  : isChannel
                                  ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/40'
                                  : 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/40'
                              }`}
                            >
                              {isChannel ? (
                                <Tv className="w-4 h-4" />
                              ) : isVip ? (
                                <Crown className="w-4 h-4" />
                              ) : isBlocked ? (
                                <UserX className="w-4 h-4" />
                              ) : (
                                (user.first_name || user.username || 'U').charAt(0).toUpperCase()
                              )}
                            </div>
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-slate-900 ${
                                isBlocked ? 'bg-red-500' : 'bg-emerald-500'
                              }`}
                            />
                          </div>

                          <div>
                            <div className="font-semibold text-white flex items-center gap-1.5">
                              <span>{user.title || user.first_name || 'مستخدم مجهول'}</span>
                              {user.last_name && <span className="text-slate-400">{user.last_name}</span>}
                              {isVip && (
                                <span className="bg-amber-500/10 text-amber-400 border border-amber-500/30 text-[9px] font-bold px-1.5 py-0.2 rounded">
                                  VIP
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                              {user.username ? (
                                <a
                                  href={`https://t.me/${user.username}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-indigo-400 hover:text-indigo-300 flex items-center gap-0.5 hover:underline"
                                >
                                  @{user.username}
                                  <ExternalLink className="w-2.5 h-2.5 opacity-70" />
                                </a>
                              ) : (
                                <span>{isChannel ? 'قناة تيليجرام' : 'محادثة خاصة'}</span>
                              )}
                              {user.notes && (
                                <span className="text-slate-500 truncate max-w-[120px]" title={user.notes}>
                                  • {user.notes}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Chat ID */}
                      <td className="py-3.5 px-4">
                        <button
                          onClick={() => handleCopy(String(user.chat_id))}
                          className="font-mono text-slate-300 bg-slate-950 border border-slate-800 hover:border-indigo-600/60 px-2.5 py-1 rounded-lg flex items-center gap-1.5 transition-colors group/btn text-[11px]"
                          title="اضغط لنسخ Chat ID"
                        >
                          <span>{user.chat_id}</span>
                          {copiedId === String(user.chat_id) ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3 text-slate-500 group-hover/btn:text-indigo-400" />
                          )}
                        </button>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                            isVip
                              ? 'bg-amber-950/60 text-amber-300 border-amber-700/60'
                              : isBlocked
                              ? 'bg-red-950/60 text-red-300 border-red-700/60'
                              : isAdmin
                              ? 'bg-purple-950/60 text-purple-300 border-purple-700/60'
                              : 'bg-emerald-950/60 text-emerald-300 border-emerald-700/60'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isVip ? 'bg-amber-400' : isBlocked ? 'bg-red-400' : 'bg-emerald-400'
                            }`}
                          />
                          {getStatusLabel(user.status)}
                        </span>
                      </td>

                      {/* Downloads */}
                      <td className="py-3.5 px-4">
                        <div>
                          <div className="font-bold text-white text-xs">{user.total_downloads || 0} عملية</div>
                          <div className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1">
                            <span className="text-emerald-400 font-medium">
                              {user.successful_downloads || 0} ناجح
                            </span>
                            {user.failed_downloads > 0 && (
                              <span className="text-red-400">({user.failed_downloads} فشل)</span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Platforms */}
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap gap-1 max-w-[150px]">
                          {(user.platforms_used && user.platforms_used.length > 0 ? user.platforms_used : ['TikTok']).map(
                            (p, idx) => (
                              <span
                                key={idx}
                                className="bg-slate-950 text-slate-300 border border-slate-800 text-[10px] px-1.5 py-0.5 rounded font-medium"
                              >
                                {p}
                              </span>
                            )
                          )}
                        </div>
                      </td>

                      {/* Last Active */}
                      <td className="py-3.5 px-4 text-slate-300">
                        <div>{formatRelativeTime(user.last_active)}</div>
                        <div className="text-[10px] text-slate-500">
                          انضم {new Date(user.first_seen).toLocaleDateString('ar-EG')}
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {/* Send Message */}
                          <button
                            onClick={() => {
                              setSelectedUser(user);
                              setIsMsgModalOpen(true);
                            }}
                            className="p-1.5 rounded-lg bg-indigo-600/20 text-indigo-400 hover:bg-indigo-600 hover:text-white border border-indigo-500/30 transition-all cursor-pointer"
                            title="إرسال رسالة مباشرة للمستخدم"
                          >
                            <Send className="w-3.5 h-3.5" />
                          </button>

                          {/* Toggle VIP */}
                          <button
                            onClick={() => handleToggleStatus(user, isVip ? 'active' : 'vip')}
                            className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                              isVip
                                ? 'bg-amber-600/30 text-amber-300 border-amber-500/40 hover:bg-slate-800'
                                : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-amber-400 hover:bg-slate-700'
                            }`}
                            title={isVip ? 'إلغاء ترقية VIP' : 'ترقية إلى VIP'}
                          >
                            <Crown className="w-3.5 h-3.5" />
                          </button>

                          {/* Toggle Block */}
                          <button
                            onClick={() => handleToggleStatus(user, isBlocked ? 'active' : 'blocked')}
                            className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                              isBlocked
                                ? 'bg-red-600/30 text-red-300 border-red-500/40 hover:bg-slate-800'
                                : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-red-400 hover:bg-slate-700'
                            }`}
                            title={isBlocked ? 'إلغاء الحظر' : 'حظر المستخدم'}
                          >
                            <UserX className="w-3.5 h-3.5" />
                          </button>

                          {/* Edit Notes / Info */}
                          <button
                            onClick={() => {
                              setSelectedUser(user);
                              setEditUserForm({ ...user });
                              setIsEditUserModalOpen(true);
                            }}
                            className="p-1.5 rounded-lg bg-slate-800 text-slate-400 border border-slate-700 hover:text-cyan-400 hover:bg-slate-700 transition-all cursor-pointer"
                            title="تعديل الملاحظات والحالة"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          {/* Delete */}
                          <button
                            onClick={() => handleDeleteUser(user)}
                            className="p-1.5 rounded-lg bg-slate-800 text-slate-400 border border-slate-700 hover:text-red-400 hover:bg-slate-700 transition-all cursor-pointer"
                            title="حذف من اللوحة"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL 1: Direct Message Modal */}
      {isMsgModalOpen && selectedUser && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-indigo-600/20 text-indigo-400 flex items-center justify-center">
                  <Send className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">إرسال رسالة مباشرة للمستخدم</h3>
                  <p className="text-xs text-slate-400">
                    المستلم: {selectedUser.first_name || selectedUser.chat_id} (
                    <code>{selectedUser.chat_id}</code>)
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsMsgModalOpen(false)}
                className="text-slate-400 hover:text-white text-xs p-1"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 my-4">
              {/* Quick Templates */}
              <div>
                <label className="text-[11px] text-slate-400 font-medium block mb-1.5">نماذج رسائل جاهزة سريعة:</label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: '🎉 ترحيب', text: '👋 أهلاً بك في بوت التحميل الذكي! نتمنى لك تجربة ممتعة.' },
                    { label: '👑 ترقية VIP', text: '👑 تهانينا! تمت ترقية حسابك إلى باقة VIP المميزة مع سرعة تحميل فائقة وأولوية مطلقة.' },
                    { label: '⚡ تحديث خوادم', text: '🚀 تم تحديث محرك استخراج الفيديوهات بنجاح وإضافة دعم أحدث المنصات.' },
                    { label: '⚠️ تنبيه استخدام', text: '⚠️ تنبيه: يرجى إرسال روابط فيديو صالحة فقط للاستمتاع بأفضل جودة.' },
                  ].map((tpl, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setMsgText(tpl.text)}
                      className="bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] px-2.5 py-1 rounded-lg border border-slate-700 transition-colors"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Message Input */}
              <div>
                <label className="text-xs text-slate-300 font-medium block mb-1">
                  نص الرسالة (يدعم تنسيق HTML مثل <code>&lt;b&gt;عريض&lt;/b&gt;</code>):
                </label>
                <textarea
                  rows={5}
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  placeholder="اكتب رسالتك للمستخدم هنا..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 resize-none font-sans"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setIsMsgModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition-colors"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={isSendingMsg || !msgText.trim()}
                onClick={handleSendDirectMessage}
                className="flex items-center gap-2 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold shadow-lg shadow-indigo-600/30 transition-all cursor-pointer"
              >
                {isSendingMsg ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>جاري الإرسال عبر تيليجرام...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>إرسال الآن</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Broadcast Announcement Modal */}
      {isBroadcastModalOpen && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-indigo-600/20 text-indigo-400 flex items-center justify-center">
                  <Radio className="w-4 h-4 text-indigo-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">إذاعة رسالة جماعية (Broadcast)</h3>
                  <p className="text-xs text-slate-400">إرسال إشعار فوري لجميع المشتركين عبر البوت</p>
                </div>
              </div>
              <button
                onClick={() => !isBroadcasting && setIsBroadcastModalOpen(false)}
                className="text-slate-400 hover:text-white text-xs p-1"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 my-4">
              {/* Target Audience */}
              <div>
                <label className="text-xs text-slate-300 font-medium block mb-1.5">الفئة المستهدفة:</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'all', label: `الكل (${users.length})` },
                    { id: 'vip', label: `VIP فقط (${vipUsersCount})` },
                    { id: 'active', label: `النشطين (${activeUsersCount})` },
                  ].map((target) => (
                    <button
                      key={target.id}
                      type="button"
                      onClick={() => setBroadcastTarget(target.id as any)}
                      className={`px-3 py-2 rounded-xl text-xs font-medium border transition-all ${
                        broadcastTarget === target.id
                          ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/20'
                          : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                      }`}
                    >
                      {target.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Broadcast Content */}
              <div>
                <label className="text-xs text-slate-300 font-medium block mb-1">
                  نص الإشعار الجماعي (يدعم HTML):
                </label>
                <textarea
                  rows={6}
                  value={broadcastText}
                  onChange={(e) => setBroadcastText(e.target.value)}
                  placeholder="📣 أهلاً بكم جميعاً! تم إطلاق تحديث جديد في البوت..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 resize-none font-sans"
                />
              </div>

              {/* Progress feedback */}
              {broadcastProgress && (
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-slate-300">جاري الإرسال للمشتركين...</span>
                    <span className="text-indigo-400 font-bold">
                      {broadcastProgress.sent} / {broadcastProgress.total}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-500 transition-all duration-200"
                      style={{
                        width: `${Math.round((broadcastProgress.sent / Math.max(broadcastProgress.total, 1)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                disabled={isBroadcasting}
                onClick={() => setIsBroadcastModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition-colors disabled:opacity-50"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={isBroadcasting || !broadcastText.trim()}
                onClick={handleBroadcast}
                className="flex items-center gap-2 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold shadow-lg shadow-indigo-600/30 transition-all cursor-pointer"
              >
                {isBroadcasting ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>جاري الإرسال ({broadcastProgress?.sent}/{broadcastProgress?.total})...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>بدء الإذاعة الجماعية</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Add Manual User Modal */}
      {isAddUserModalOpen && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-600/20 text-emerald-400 flex items-center justify-center">
                  <Plus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">إضافة مستخدم جديد يدوياً</h3>
                  <p className="text-xs text-slate-400">تسجيل حساب أو قناة في لوحة الإدارة</p>
                </div>
              </div>
              <button
                onClick={() => setIsAddUserModalOpen(false)}
                className="text-slate-400 hover:text-white text-xs p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-3.5 my-4">
              <div>
                <label className="text-xs text-slate-300 font-medium block mb-1">
                  معرف الدردشة (Chat ID / User ID) *
                </label>
                <input
                  type="text"
                  required
                  value={newUserForm.chat_id}
                  onChange={(e) => setNewUserForm({ ...newUserForm, chat_id: e.target.value })}
                  placeholder="مثال: 123456789 أو -100123456789"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-300 font-medium block mb-1">الاسم الأول / العنوان</label>
                  <input
                    type="text"
                    value={newUserForm.first_name}
                    onChange={(e) => setNewUserForm({ ...newUserForm, first_name: e.target.value })}
                    placeholder="مثال: أحمد"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-300 font-medium block mb-1">اسم المستخدم (Username)</label>
                  <input
                    type="text"
                    value={newUserForm.username}
                    onChange={(e) => setNewUserForm({ ...newUserForm, username: e.target.value })}
                    placeholder="مثال: ahmed_dev"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-300 font-medium block mb-1">نوع الحساب</label>
                  <select
                    value={newUserForm.type}
                    onChange={(e) => setNewUserForm({ ...newUserForm, type: e.target.value as any })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="private">محادثة خاصة</option>
                    <option value="channel">قناة تيليجرام</option>
                    <option value="group">مجموعة</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-300 font-medium block mb-1">الحالة</label>
                  <select
                    value={newUserForm.status}
                    onChange={(e) => setNewUserForm({ ...newUserForm, status: e.target.value as any })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="active">نشط (Active)</option>
                    <option value="vip">عضو مميز (VIP)</option>
                    <option value="blocked">محظور (Blocked)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-300 font-medium block mb-1">ملاحظات إدارية</label>
                <input
                  type="text"
                  value={newUserForm.notes}
                  onChange={(e) => setNewUserForm({ ...newUserForm, notes: e.target.value })}
                  placeholder="ملاحظات اختيارية عن المستخدم..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddUserModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition-colors"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-lg shadow-emerald-600/20 transition-all cursor-pointer"
                >
                  حفظ المستخدم
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: Edit User Modal */}
      {isEditUserModalOpen && selectedUser && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-indigo-600/20 text-indigo-400 flex items-center justify-center">
                  <Edit3 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">تعديل بيانات المستخدم</h3>
                  <p className="text-xs text-slate-400">معرف: {selectedUser.chat_id}</p>
                </div>
              </div>
              <button
                onClick={() => setIsEditUserModalOpen(false)}
                className="text-slate-400 hover:text-white text-xs p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveEditUser} className="space-y-3.5 my-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-300 font-medium block mb-1">الاسم</label>
                  <input
                    type="text"
                    value={editUserForm.first_name || ''}
                    onChange={(e) => setEditUserForm({ ...editUserForm, first_name: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-300 font-medium block mb-1">اسم المستخدم</label>
                  <input
                    type="text"
                    value={editUserForm.username || ''}
                    onChange={(e) => setEditUserForm({ ...editUserForm, username: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-300 font-medium block mb-1">الحالة</label>
                  <select
                    value={editUserForm.status || 'active'}
                    onChange={(e) => setEditUserForm({ ...editUserForm, status: e.target.value as any })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="active">نشط (Active)</option>
                    <option value="vip">عضو مميز (VIP)</option>
                    <option value="blocked">محظور (Blocked)</option>
                    <option value="admin">مسؤول (Admin)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-300 font-medium block mb-1">نوع المحادثة</label>
                  <select
                    value={editUserForm.type || 'private'}
                    onChange={(e) => setEditUserForm({ ...editUserForm, type: e.target.value as any })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="private">محادثة خاصة</option>
                    <option value="channel">قناة تيليجرام</option>
                    <option value="group">مجموعة</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-300 font-medium block mb-1">ملاحظات إدارية</label>
                <textarea
                  rows={3}
                  value={editUserForm.notes || ''}
                  onChange={(e) => setEditUserForm({ ...editUserForm, notes: e.target.value })}
                  placeholder="أدخل أي ملاحظات مخصصة..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsEditUserModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition-colors"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-lg shadow-indigo-600/20 transition-all cursor-pointer"
                >
                  تحديث التعديلات
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
