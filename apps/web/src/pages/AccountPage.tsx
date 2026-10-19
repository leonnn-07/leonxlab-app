import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  isAdmin?: boolean;
}

interface License {
  id: string;
  licenseId: string;
  title?: string;
  organizer?: string;
  year?: number;
  environment: string;
  licenseType: string;
  status: string;
  expiresAt?: string;
  issuedAt: string;
}

export function AccountPage() {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [licenses, setLicenses] = useState<License[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editData, setEditData] = useState<Partial<User> | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const fetchSession = async () => {
      try {
        const token = localStorage.getItem('leonxlab_token');
        const res = await fetch('/api/auth/me', {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (!res.ok) {
          navigate('/');
          return;
        }
        const data = await res.json();
        if (data.ok && data.user) {
          setUser(data.user);
          setEditData(data.user);
          if (data.user.id) {
            const licensesRes = await fetch(`/api/licenses/customer/${data.user.id}`);
            if (licensesRes.ok) {
              const licensesData = await licensesRes.json();
              setLicenses(licensesData || []);
            }
          }
        }
      } catch (error) {
        console.error('Failed to fetch session', error);
        navigate('/');
      } finally {
        setLoading(false);
      }
    };

    fetchSession();
  }, [navigate]);

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { 
        method: 'POST',
        credentials: 'include' 
      });
      localStorage.removeItem('leonxlab_token');
      localStorage.removeItem('leonxlab_phone');
      navigate('/');
    } catch (error) {
      console.error('Logout failed', error);
    }
  };

  const handleSaveProfile = async () => {
    if (!user || !editData) return;

    try {
      const token = localStorage.getItem('leonxlab_token');
      const res = await fetch('/api/auth/me', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: 'include',
        body: JSON.stringify({
          name: editData.name || 'Not set',
          phone: editData.phone,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        setMessage(`Error: ${err.error}`);
        return;
      }

      const data = await res.json();
      if (data.ok && data.user) {
        setUser(data.user);
        if (data.user.phone) localStorage.setItem('leonxlab_phone', data.user.phone);
        setEditing(false);
        setMessage('Profile updated successfully');
        setTimeout(() => setMessage(''), 3000);
      }
    } catch (error) {
      setMessage(`Error: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  };

  const handleCancel = () => {
    setEditData(user);
    setEditing(false);
    setMessage('');
  };

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-950 px-6 py-10 text-slate-100">
        <div className="mx-auto max-w-3xl text-center">
          <p>Loading...</p>
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="min-h-screen bg-slate-950 px-6 py-10 text-slate-100">
        <div className="mx-auto max-w-3xl text-center">
          <p>Redirecting...</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-10 text-slate-100">
      <div className="mx-auto max-w-3xl rounded-3xl border border-slate-800 bg-slate-900 p-8">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-cyan-400">Account</p>
            <h1 className="mt-3 text-3xl font-bold">Customer Portal</h1>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => navigate('/')}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm font-medium"
            >
              Home
            </button>
            <button
              onClick={handleLogout}
              className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-sm font-medium"
            >
              Logout
            </button>
          </div>
        </div>

        {message && (
          <div className={`mt-6 p-3 rounded-lg text-sm ${message.startsWith('Error') ? 'bg-red-900/30 text-red-300' : 'bg-green-900/30 text-green-300'}`}>
            {message}
          </div>
        )}

        {/* Profile Section */}
        <div className="mt-8 rounded-2xl border border-slate-700 bg-slate-950 p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-semibold">Profile Information</h2>
            <button
              onClick={() => {
                if (editing) {
                  handleCancel();
                } else {
                  setEditing(true);
                }
              }}
              className={`px-3 py-1 rounded text-sm font-medium ${
                editing
                  ? 'bg-slate-700 hover:bg-slate-600'
                  : 'bg-cyan-600 hover:bg-cyan-700'
              }`}
            >
              {editing ? 'Cancel' : 'Edit'}
            </button>
          </div>

          {editing && editData ? (
            <div className="space-y-4">
              <div>
                <label className="block text-sm text-slate-400 mb-2">Name</label>
                <input
                  type="text"
                  value={editData.name || ''}
                  onChange={(e) => setEditData({ ...editData, name: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded px-3 py-2 text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-sm text-slate-400 mb-2">Email</label>
                <p className="rounded px-3 py-2 text-slate-400">{user.email || 'Not set'}</p>
              </div>
              <div>
                <label className="block text-sm text-slate-400 mb-2">Phone Number</label>
                <input
                  type="tel"
                  value={editData.phone || ''}
                  onChange={(e) => setEditData({ ...editData, phone: e.target.value })}
                  placeholder="Not set"
                  className="w-full bg-slate-800 border border-slate-700 rounded px-3 py-2 text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div className="flex gap-3 pt-4">
                <button
                  onClick={handleSaveProfile}
                  className="flex-1 px-4 py-2 rounded-lg bg-green-600 hover:bg-green-700 text-sm font-medium"
                >
                  Save Changes
                </button>
                <button
                  onClick={handleCancel}
                  className="flex-1 px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-sm font-medium"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-slate-300">
              <div>
                <p className="text-xs text-slate-400 mb-1">Name</p>
                <p className="text-base">{user.name || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400 mb-1">Email</p>
                <p className="text-base">{user.email || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400 mb-1">Phone Number</p>
                <p className="text-base">{user.phone || 'Not set'}</p>
              </div>
            </div>
          )}
        </div>

        {/* Licenses Section */}
        <div className="mt-8 rounded-2xl border border-slate-700 bg-slate-950 p-6">
          <h2 className="text-xl font-semibold mb-6">License</h2>
          
          {licenses && licenses.length > 0 ? (
            <div className="space-y-3">
              {licenses.map((license) => (
                <div key={license.id} className="border border-slate-700 rounded-lg p-4 bg-slate-950/50">
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <p className="font-semibold text-cyan-300">{license.title || 'DonasiX3'}</p>
                      <p className="text-xs text-slate-400 mt-1">
                        ID: {license.licenseId}
                      </p>
                    </div>
                    <span className={`px-2 py-1 rounded text-xs font-medium ${
                      license.status === 'active'
                        ? 'bg-green-900/40 text-green-300'
                        : license.status === 'expired'
                        ? 'bg-orange-900/40 text-orange-300'
                        : 'bg-red-900/40 text-red-300'
                    }`}>
                      {license.status === 'active' ? '🟢 Active' : license.status === 'expired' ? '🟠 Expired' : '🔴 Revoked'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-sm">
                    {license.organizer && (
                      <div>
                        <p className="text-xs text-slate-400">Organizer</p>
                        <p className="text-slate-300">{license.organizer}</p>
                      </div>
                    )}
                    {license.year && (
                      <div>
                        <p className="text-xs text-slate-400">Year</p>
                        <p className="text-slate-300">{license.year}</p>
                      </div>
                    )}
                    <div>
                      <p className="text-xs text-slate-400">Type</p>
                      <p className="text-slate-300">{license.licenseType}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Environment</p>
                      <p className="text-slate-300 capitalize">{license.environment}</p>
                    </div>
                    {license.expiresAt && (
                      <div className="col-span-2">
                        <p className="text-xs text-slate-400">Expires</p>
                        <p className="text-slate-300">{new Date(license.expiresAt).toLocaleDateString()}</p>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-slate-400">Active: -</p>
          )}
        </div>
      </div>
    </main>
  );
}
