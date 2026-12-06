'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Bell, Download, ShieldCheck, Users } from 'lucide-react';
import { useAuth, useI18n } from '@/components/AppProviders';
import { DirectionalChevron, INTERACTIVE_ITEM_CLASS } from '@/components/InteractiveCard';

interface TemplateRow {
  id: string;
  code: string;
  channel: string;
  subject_en: string | null;
  subject_ar: string | null;
  body_en: string;
  body_ar: string;
}

interface NotificationLogRow {
  id: string;
  channel: string;
  recipient: string;
  message_body: string;
  delivery_status: string;
  provider_message: string | null;
  created_at: string;
}

export function NotificationsModule() {
  const { locale } = useI18n();
  const { authFetch } = useAuth();
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [logs, setLogs] = useState<NotificationLogRow[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const [sendForm, setSendForm] = useState({
    channel: 'email' as 'email' | 'whatsapp' | 'sms',
    recipient: '',
    language: 'ar' as 'ar' | 'en',
    subject: '',
    messageBody: '',
  });

  const loadData = useCallback(async () => {
    const res = await authFetch('/api/portal/notifications');
    if (res.ok) {
      const d = await res.json();
      setTemplates(d.templates ?? []);
      setLogs(d.logs ?? []);
    }
  }, [authFetch]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData]);

  const sendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/portal/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'send_manual', ...sendForm }),
    });
    const d = await res.json();
    if (res.ok) {
      setMsg(`Notification logged: status=${d.deliveryStatus} (${d.providerMessage})`);
      setSendForm((prev) => ({ ...prev, recipient: '', subject: '', messageBody: '' }));
      loadData();
    }
  };

  return (
    <div className="space-y-6">
      {msg && <div className="bg-amber-50 border border-amber-200 text-amber-900 p-3 rounded-xl text-xs font-semibold">{msg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={sendNotification} className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
          <h3 className="font-bold text-[#441A8D] flex items-center gap-1.5 text-sm">
            <Bell className="w-4 h-4" />
            <span>{locale === 'ar' ? 'إرسال إشعار للمريض' : 'Send Patient Notification'}</span>
          </h3>
          <p className="text-[11px] text-slate-500">
            Email/WhatsApp dispatches log transparently as <code>not_configured</code> unless provider credentials are configured in server Secrets.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={sendForm.channel}
              onChange={(e) => setSendForm({ ...sendForm, channel: e.target.value as 'email' | 'whatsapp' | 'sms' })}
              className="rounded-xl border border-slate-200 px-2.5 py-2 bg-white"
            >
              <option value="email">Email (SMTP / Nodemailer)</option>
              <option value="whatsapp">WhatsApp Cloud API</option>
              <option value="sms">SMS</option>
            </select>
            <select
              value={sendForm.language}
              onChange={(e) => setSendForm({ ...sendForm, language: e.target.value as 'ar' | 'en' })}
              className="rounded-xl border border-slate-200 px-2.5 py-2 bg-white"
            >
              <option value="ar">Arabic</option>
              <option value="en">English</option>
            </select>
          </div>
          <input
            type="text"
            required
            placeholder="Recipient phone or email *"
            value={sendForm.recipient}
            onChange={(e) => setSendForm({ ...sendForm, recipient: e.target.value })}
            className="w-full rounded-xl border border-slate-200 px-3 py-2"
          />
          <input
            type="text"
            placeholder="Subject (for Email)"
            value={sendForm.subject}
            onChange={(e) => setSendForm({ ...sendForm, subject: e.target.value })}
            className="w-full rounded-xl border border-slate-200 px-3 py-2"
          />
          <textarea
            rows={3}
            required
            placeholder="Message body *"
            value={sendForm.messageBody}
            onChange={(e) => setSendForm({ ...sendForm, messageBody: e.target.value })}
            className="w-full rounded-xl border border-slate-200 px-3 py-2"
          />
          <button type="submit" className="w-full rounded-xl bg-[#441A8D] text-white font-bold py-2.5 cursor-pointer">
            Dispatch Notification
          </button>

          <div className="pt-3 border-t border-slate-100 space-y-2">
            <h4 className="font-bold text-slate-900">Bilingual Templates ({templates.length})</h4>
            {templates.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() =>
                  setSendForm((prev) => ({
                    ...prev,
                    subject: (prev.language === 'ar' ? tpl.subject_ar : tpl.subject_en) || '',
                    messageBody: prev.language === 'ar' ? tpl.body_ar : tpl.body_en,
                  }))
                }
                className={`group w-full text-start p-3 flex items-center justify-between gap-2 ${INTERACTIVE_ITEM_CLASS}`}
              >
                <div className="min-w-0 flex-1">
                  <p className="font-mono font-bold text-[#441A8D]">{tpl.code}</p>
                  <p className="text-slate-600 truncate">{locale === 'ar' ? tpl.body_ar : tpl.body_en}</p>
                </div>
                <DirectionalChevron locale={locale} className="w-4 h-4 text-[#441A8D] shrink-0" />
              </button>
            ))}
          </div>
        </form>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
          <h3 className="font-bold text-slate-900 text-sm">Notification Delivery Log</h3>
          {logs.map((l) => (
            <div key={l.id} className="rounded-xl border border-slate-200 p-3 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold inline-flex items-center gap-1.5" dir="ltr">
                  <span>{l.channel}</span>
                  <ArrowRight className="w-3 h-3 text-[#441A8D]" aria-hidden="true" />
                  <span>{l.recipient}</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded font-bold ${
                    l.delivery_status === 'sent' ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {l.delivery_status}
                </span>
              </div>
              <p className="text-slate-700">{l.message_body}</p>
              {l.provider_message && <p className="text-[11px] text-slate-500">{l.provider_message}</p>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AdminModule() {
  const { locale } = useI18n();
  const { authFetch, user } = useAuth();

  const [settings, setSettings] = useState<Array<{ key: string; value: string; verification_status: string; description: string | null }>>([]);
  const [services, setServices] = useState<Array<{ id: string; specialty_id: string; code: string; name_en: string; name_ar: string; default_price_piastres: number; specialty_en: string }>>([]);
  const [specialties, setSpecialties] = useState<Array<{ id: string; name_en: string; name_ar: string }>>([]);
  const [users, setUsers] = useState<Array<{ id: string; email: string; full_name_en: string; role_code: string; is_active: boolean }>>([]);
  const [auditLogs, setAuditLogs] = useState<Array<{ id: string; actor_email: string | null; action: string; summary: string; created_at: string }>>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [newUser, setNewUser] = useState({
    email: '',
    fullNameEn: '',
    fullNameAr: '',
    roleCode: 'receptionist' as 'super_admin' | 'clinic_manager' | 'receptionist' | 'doctor' | 'accountant' | 'insurance_coordinator',
    password: '',
  });

  const [newService, setNewService] = useState({
    specialtyId: '',
    code: '',
    nameEn: '',
    nameAr: '',
    priceEgp: '350',
  });

  const perms = new Set(user?.permissions ?? []);
  const isAdmin = user?.role_code === 'super_admin';
  const canSettings = isAdmin || perms.has('admin:settings');
  const canUsers = isAdmin || perms.has('admin:users');
  const canCms = isAdmin || perms.has('cms:manage');

  const loadData = useCallback(async () => {
    const res = await authFetch('/api/portal/admin');
    if (res.ok) {
      const d = await res.json();
      setSettings(d.settings ?? []);
      setServices(d.services ?? []);
      setSpecialties(d.specialties ?? []);
      setUsers(d.users ?? []);
      setAuditLogs(d.auditLogs ?? []);
    }
  }, [authFetch]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData]);

  const updateSetting = async (key: string, value: string, verificationStatus: 'pending_confirmation' | 'confirmed') => {
    const res = await authFetch('/api/portal/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update_setting', key, value, verificationStatus }),
    });
    if (res.ok) {
      setMsg(`Saved setting '${key}'`);
      loadData();
    }
  };

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const res = await authFetch('/api/portal/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create_staff_user', ...newUser }),
    });
    const d = await res.json();
    if (!res.ok) setErr(d.error || 'Could not create user');
    else {
      setMsg(`Created staff account #${d.userId}`);
      setNewUser({ email: '', fullNameEn: '', fullNameAr: '', roleCode: 'receptionist', password: '' });
      loadData();
    }
  };

  const toggleUserActive = async (userId: string, currentActive: boolean) => {
    const res = await authFetch('/api/portal/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'toggle_user_active', userId, isActive: !currentActive }),
    });
    if (res.ok) loadData();
    else setErr((await res.json()).error || 'Cannot update user');
  };

  const createService = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/portal/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'upsert_service',
        specialtyId: newService.specialtyId,
        code: newService.code,
        nameEn: newService.nameEn,
        nameAr: newService.nameAr,
        defaultPricePiastres: Math.round(Number(newService.priceEgp || 0) * 100),
      }),
    });
    if (res.ok) {
      setMsg('Service tariff saved.');
      setNewService({ specialtyId: '', code: '', nameEn: '', nameAr: '', priceEgp: '350' });
      loadData();
    }
  };

  const downloadBackup = async () => {
    const res = await authFetch('/api/portal/admin?mode=backup');
    if (!res.ok) return;
    const json = await res.json();
    const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `promed-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 text-xs">
      {err && <div className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl font-semibold">{err}</div>}
      {msg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-3 rounded-xl font-semibold">{msg}</div>}

      {/* Settings & Backup */}
      {canSettings && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-[#441A8D] text-sm">
              {locale === 'ar' ? 'إعدادات العيادة وبيانات التواصل المعتمدة' : 'Clinic Settings & Verification Status'}
            </h3>
            <button
              type="button"
              onClick={downloadBackup}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#441A8D] text-white font-bold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{locale === 'ar' ? 'تصدير نسخة احتياطية JSON' : 'Export Verified JSON Backup'}</span>
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {settings.map((s) => (
              <SettingEditorRow key={s.key} setting={s} onSave={updateSetting} />
            ))}
          </div>
        </div>
      )}

      {/* Services & Tariffs */}
      {canCms && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <h3 className="font-bold text-[#441A8D] text-sm">Services & Tariffs ({services.length})</h3>
          <form onSubmit={createService} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
            <select
              required
              value={newService.specialtyId}
              onChange={(e) => setNewService({ ...newService, specialtyId: e.target.value })}
              className="rounded-xl border border-slate-200 px-2.5 py-2 bg-white"
            >
              <option value="">Specialty...</option>
              {specialties.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {sp.name_en}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              placeholder="Code (e.g. LAB-CBC)"
              value={newService.code}
              onChange={(e) => setNewService({ ...newService, code: e.target.value })}
              className="rounded-xl border border-slate-200 px-2.5 py-2"
            />
            <input
              type="text"
              required
              placeholder="Name EN"
              value={newService.nameEn}
              onChange={(e) => setNewService({ ...newService, nameEn: e.target.value })}
              className="rounded-xl border border-slate-200 px-2.5 py-2"
            />
            <input
              type="text"
              required
              placeholder="الاسم بالعربية"
              value={newService.nameAr}
              onChange={(e) => setNewService({ ...newService, nameAr: e.target.value })}
              className="rounded-xl border border-slate-200 px-2.5 py-2"
            />
            <button type="submit" className="rounded-xl bg-[#206EB6] text-white font-bold py-2 cursor-pointer">
              Add Service ({newService.priceEgp} EGP)
            </button>
          </form>
        </div>
      )}

      {/* Staff RBAC Management */}
      {canUsers && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={createUser} className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h3 className="font-bold text-[#441A8D] flex items-center gap-1.5 text-sm">
              <Users className="w-4 h-4" />
              <span>Create Staff User (RBAC)</span>
            </h3>
            <input
              type="email"
              required
              placeholder="Staff Email *"
              value={newUser.email}
              onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                placeholder="Full Name (EN) *"
                value={newUser.fullNameEn}
                onChange={(e) => setNewUser({ ...newUser, fullNameEn: e.target.value })}
                className="rounded-xl border border-slate-200 px-3 py-2"
              />
              <input
                type="text"
                required
                placeholder="الاسم (عربي) *"
                value={newUser.fullNameAr}
                onChange={(e) => setNewUser({ ...newUser, fullNameAr: e.target.value })}
                className="rounded-xl border border-slate-200 px-3 py-2"
              />
            </div>
            <select
              value={newUser.roleCode}
              onChange={(e) =>
                setNewUser({
                  ...newUser,
                  roleCode: e.target.value as
                    | 'super_admin'
                    | 'clinic_manager'
                    | 'receptionist'
                    | 'doctor'
                    | 'accountant'
                    | 'insurance_coordinator',
                })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
            >
              <option value="receptionist">Receptionist</option>
              <option value="doctor">Doctor</option>
              <option value="accountant">Accountant</option>
              <option value="insurance_coordinator">Insurance & International Coordinator</option>
              <option value="clinic_manager">Clinic Manager</option>
              <option value="super_admin">Super Admin</option>
            </select>
            <input
              type="password"
              required
              minLength={8}
              placeholder="Temporary Password (min 8 chars) *"
              value={newUser.password}
              onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2"
            />
            <button type="submit" className="w-full rounded-xl bg-[#441A8D] text-white font-bold py-2.5 cursor-pointer">
              Create Staff Account
            </button>
          </form>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-2.5">
            <h3 className="font-bold text-slate-900 text-sm">Staff Directory ({users.length})</h3>
            {users.map((u) => (
              <div key={u.id} className="flex items-center justify-between border-b border-slate-100 py-2">
                <div>
                  <p className="font-bold text-slate-900">
                    {u.full_name_en} <span className="font-mono text-[#441A8D]">({u.role_code})</span>
                  </p>
                  <p className="text-slate-500">{u.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleUserActive(u.id, u.is_active)}
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                    u.is_active ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {u.is_active ? 'Active' : 'Suspended'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Immutable Audit Trail */}
      {auditLogs.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2.5">
          <h3 className="font-bold text-slate-900 flex items-center gap-1.5 text-sm">
            <ShieldCheck className="w-4 h-4 text-[#206EB6]" />
            <span>Audit Log (Latest {auditLogs.length} Events)</span>
          </h3>
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
            {auditLogs.map((log) => (
              <div key={log.id} className="py-2 flex flex-wrap justify-between gap-2">
                <div>
                  <span className="font-mono font-bold text-[#441A8D] me-2">{log.action}</span>
                  <span className="text-slate-800">{log.summary}</span>
                </div>
                <span className="font-mono text-slate-500">
                  {log.actor_email || 'public'} · {log.created_at}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function SettingEditorRow({
  setting,
  onSave,
}: {
  setting: { key: string; value: string; verification_status: string; description: string | null };
  onSave: (key: string, value: string, status: 'pending_confirmation' | 'confirmed') => Promise<void>;
}) {
  const [val, setVal] = useState(setting.value);
  const [st, setSt] = useState<'pending_confirmation' | 'confirmed'>(
    setting.verification_status === 'confirmed' ? 'confirmed' : 'pending_confirmation'
  );

  return (
    <div className="rounded-xl border border-slate-200 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono font-bold text-[#441A8D]">{setting.key}</span>
        <select
          value={st}
          onChange={(e) => setSt(e.target.value as 'pending_confirmation' | 'confirmed')}
          className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold ${
            st === 'confirmed' ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-amber-300 bg-amber-50 text-amber-800'
          }`}
        >
          <option value="pending_confirmation">Pending Confirmation</option>
          <option value="confirmed">Confirmed</option>
        </select>
      </div>
      <div className="flex gap-2">
        <input
          type="text"
          value={val}
          onChange={(e) => setVal(e.target.value)}
          className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5"
        />
        <button
          type="button"
          onClick={() => onSave(setting.key, val, st)}
          className="px-3 py-1.5 rounded-lg bg-[#441A8D] text-white font-bold cursor-pointer"
        >
          Save
        </button>
      </div>
    </div>
  );
}
