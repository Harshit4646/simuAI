import { useEffect, useState, type FormEvent } from 'react';
import { KeyRound, Shield, UserCheck, Users, ClipboardList } from 'lucide-react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import {
  adminUpdateUserApi,
  changePasswordApi,
  fetchAllUsersApi,
  fetchAuditLogsApi,
  updateProfileApi,
} from '../services/api';
import type { AuditLogEntry, UserProfile, UserRole } from '../types/auth';

export function ProfilePage() {
  const { user, permissions, refreshProfile } = useAuth();
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [organization, setOrganization] = useState(user?.organization || '');
  const [jobTitle, setJobTitle] = useState(user?.job_title || '');
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);
  const [savingPw, setSavingPw] = useState(false);

  const [adminUsers, setAdminUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name);
      setOrganization(user.organization || '');
      setJobTitle(user.job_title || '');
    }
  }, [user]);

  useEffect(() => {
    if (user?.role === 'admin') {
      void fetchAllUsersApi().then(setAdminUsers).catch(() => {});
      void fetchAuditLogsApi(20).then(setAuditLogs).catch(() => {});
    }
  }, [user?.role]);

  const handleProfileSave = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setProfileErr(null);
    setSavingProfile(true);
    try {
      await updateProfileApi({
        fullName: fullName.trim(),
        organization: organization.trim() || null,
        jobTitle: jobTitle.trim() || null,
      });
      await refreshProfile();
      setProfileMsg('Profile updated successfully.');
    } catch (err) {
      setProfileErr(
        axios.isAxiosError(err)
          ? err.response?.data?.error?.message || 'Failed to update profile'
          : 'Failed to update profile'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    setPwErr(null);
    if (newPassword.length < 8) {
      setPwErr('New password must be at least 8 characters.');
      return;
    }
    setSavingPw(true);
    try {
      await changePasswordApi({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setPwMsg('Password changed successfully.');
    } catch (err) {
      setPwErr(
        axios.isAxiosError(err)
          ? err.response?.data?.error?.message || 'Failed to change password'
          : 'Failed to change password'
      );
    } finally {
      setSavingPw(false);
    }
  };

  const handleRoleChange = async (userId: string, role: UserRole) => {
    try {
      const updated = await adminUpdateUserApi(userId, { role });
      setAdminUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
      const logs = await fetchAuditLogsApi(20);
      setAuditLogs(logs);
    } catch {
      // handled silently if unauthorized
    }
  };

  if (!user) return null;

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-800 bg-slate-900/65 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/15 text-cyan-300">
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-100">{user.full_name}</h2>
              <p className="text-xs text-slate-400">
                @{user.username} · {user.email}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-medium uppercase tracking-wide text-cyan-300">
            <Shield className="h-3.5 w-3.5" />
            {user.role.replace('_', ' ')}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {permissions.map((perm) => (
            <span
              key={perm}
              className="rounded-md border border-slate-700 bg-slate-950/70 px-2.5 py-1 text-[11px] text-slate-300"
            >
              {perm}
            </span>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={handleProfileSave} className="rounded-xl border border-slate-800 bg-slate-900/65 p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-200">Account Profile</h3>
          {profileMsg && <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">{profileMsg}</div>}
          {profileErr && <div className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">{profileErr}</div>}

          <div>
            <label className="block text-xs text-slate-400">Full Name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400">Organization</label>
            <input
              type="text"
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400">Job Title</label>
            <input
              type="text"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="rounded-lg bg-cyan-600 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-500 disabled:opacity-50"
          >
            {savingProfile ? 'Saving...' : 'Save Profile'}
          </button>
        </form>

        <form onSubmit={handlePasswordChange} className="rounded-xl border border-slate-800 bg-slate-900/65 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-200">Change Password</h3>
          </div>
          {pwMsg && <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">{pwMsg}</div>}
          {pwErr && <div className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">{pwErr}</div>}

          <div>
            <label className="block text-xs text-slate-400">Current Password</label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400">New Password</label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={savingPw}
            className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-4 py-2 text-sm font-medium text-cyan-300 hover:bg-cyan-500/25 disabled:opacity-50"
          >
            {savingPw ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </div>

      {user.role === 'admin' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-900/65 p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Users className="h-4 w-4 text-cyan-400" />
              <span>User Role Management (Admin)</span>
            </div>
            <div className="mt-4 space-y-3">
              {adminUsers.map((u) => (
                <div key={u.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2 text-xs">
                  <div>
                    <div className="font-medium text-slate-200">{u.full_name}</div>
                    <div className="text-slate-400">{u.email}</div>
                  </div>
                  <select
                    value={u.role}
                    onChange={(e) => void handleRoleChange(u.id, e.target.value as UserRole)}
                    aria-label={`Role for ${u.username}`}
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200"
                  >
                    <option value="admin">admin</option>
                    <option value="city_planner">city_planner</option>
                    <option value="analyst">analyst</option>
                    <option value="viewer">viewer</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/65 p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <ClipboardList className="h-4 w-4 text-cyan-400" />
              <span>Recent Audit Logs</span>
            </div>
            <div className="mt-4 space-y-2 max-h-72 overflow-y-auto">
              {auditLogs.map((log) => (
                <div key={log.id} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2 text-xs">
                  <div>
                    <span className="font-mono text-cyan-300">{log.action}</span>
                    <span className="ml-2 text-slate-400">{new Date(log.created_at).toLocaleString()}</span>
                  </div>
                  <span className={log.status === 'success' ? 'text-emerald-400' : 'text-rose-400'}>
                    {log.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
