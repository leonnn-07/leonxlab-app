import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
export function AccountPage() {
    const navigate = useNavigate();
    const [user, setUser] = useState(null);
    const [licenses, setLicenses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [editing, setEditing] = useState(false);
    const [editData, setEditData] = useState(null);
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
            }
            catch (error) {
                console.error('Failed to fetch session', error);
                navigate('/');
            }
            finally {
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
        }
        catch (error) {
            console.error('Logout failed', error);
        }
    };
    const handleSaveProfile = async () => {
        if (!user || !editData)
            return;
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
                if (data.user.phone)
                    localStorage.setItem('leonxlab_phone', data.user.phone);
                setEditing(false);
                setMessage('Profile updated successfully');
                setTimeout(() => setMessage(''), 3000);
            }
        }
        catch (error) {
            setMessage(`Error: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
    };
    const handleCancel = () => {
        setEditData(user);
        setEditing(false);
        setMessage('');
    };
    if (loading) {
        return (_jsx("main", { className: "min-h-screen bg-slate-950 px-6 py-10 text-slate-100", children: _jsx("div", { className: "mx-auto max-w-3xl text-center", children: _jsx("p", { children: "Loading..." }) }) }));
    }
    if (!user) {
        return (_jsx("main", { className: "min-h-screen bg-slate-950 px-6 py-10 text-slate-100", children: _jsx("div", { className: "mx-auto max-w-3xl text-center", children: _jsx("p", { children: "Redirecting..." }) }) }));
    }
    return (_jsx("main", { className: "min-h-screen bg-slate-950 px-6 py-10 text-slate-100", children: _jsxs("div", { className: "mx-auto max-w-3xl rounded-3xl border border-slate-800 bg-slate-900 p-8", children: [_jsxs("div", { className: "flex items-center justify-between", children: [_jsxs("div", { children: [_jsx("p", { className: "text-xs uppercase tracking-[0.25em] text-cyan-400", children: "Account" }), _jsx("h1", { className: "mt-3 text-3xl font-bold", children: "Customer Portal" })] }), _jsxs("div", { className: "flex gap-3", children: [_jsx("button", { onClick: () => navigate('/'), className: "px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm font-medium", children: "Home" }), _jsx("button", { onClick: handleLogout, className: "px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-sm font-medium", children: "Logout" })] })] }), message && (_jsx("div", { className: `mt-6 p-3 rounded-lg text-sm ${message.startsWith('Error') ? 'bg-red-900/30 text-red-300' : 'bg-green-900/30 text-green-300'}`, children: message })), _jsxs("div", { className: "mt-8 rounded-2xl border border-slate-700 bg-slate-950 p-6", children: [_jsxs("div", { className: "flex items-center justify-between mb-6", children: [_jsx("h2", { className: "text-xl font-semibold", children: "Profile Information" }), _jsx("button", { onClick: () => {
                                        if (editing) {
                                            handleCancel();
                                        }
                                        else {
                                            setEditing(true);
                                        }
                                    }, className: `px-3 py-1 rounded text-sm font-medium ${editing
                                        ? 'bg-slate-700 hover:bg-slate-600'
                                        : 'bg-cyan-600 hover:bg-cyan-700'}`, children: editing ? 'Cancel' : 'Edit' })] }), editing && editData ? (_jsxs("div", { className: "space-y-4", children: [_jsxs("div", { children: [_jsx("label", { className: "block text-sm text-slate-400 mb-2", children: "Name" }), _jsx("input", { type: "text", value: editData.name || '', onChange: (e) => setEditData({ ...editData, name: e.target.value }), className: "w-full bg-slate-800 border border-slate-700 rounded px-3 py-2 text-slate-100 focus:outline-none focus:border-cyan-500" })] }), _jsxs("div", { children: [_jsx("label", { className: "block text-sm text-slate-400 mb-2", children: "Email" }), _jsx("p", { className: "rounded px-3 py-2 text-slate-400", children: user.email || 'Not set' })] }), _jsxs("div", { children: [_jsx("label", { className: "block text-sm text-slate-400 mb-2", children: "Phone Number" }), _jsx("input", { type: "tel", value: editData.phone || '', onChange: (e) => setEditData({ ...editData, phone: e.target.value }), placeholder: "Not set", className: "w-full bg-slate-800 border border-slate-700 rounded px-3 py-2 text-slate-100 focus:outline-none focus:border-cyan-500" })] }), _jsxs("div", { className: "flex gap-3 pt-4", children: [_jsx("button", { onClick: handleSaveProfile, className: "flex-1 px-4 py-2 rounded-lg bg-green-600 hover:bg-green-700 text-sm font-medium", children: "Save Changes" }), _jsx("button", { onClick: handleCancel, className: "flex-1 px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-sm font-medium", children: "Cancel" })] })] })) : (_jsxs("div", { className: "space-y-3 text-slate-300", children: [_jsxs("div", { children: [_jsx("p", { className: "text-xs text-slate-400 mb-1", children: "Name" }), _jsx("p", { className: "text-base", children: user.name || '—' })] }), _jsxs("div", { children: [_jsx("p", { className: "text-xs text-slate-400 mb-1", children: "Email" }), _jsx("p", { className: "text-base", children: user.email || '—' })] }), _jsxs("div", { children: [_jsx("p", { className: "text-xs text-slate-400 mb-1", children: "Phone Number" }), _jsx("p", { className: "text-base", children: user.phone || 'Not set' })] })] }))] }), _jsxs("div", { className: "mt-8 rounded-2xl border border-slate-700 bg-slate-950 p-6", children: [_jsx("h2", { className: "text-xl font-semibold mb-6", children: "License" }), licenses && licenses.length > 0 ? (_jsx("div", { className: "space-y-3", children: licenses.map((license) => (_jsxs("div", { className: "border border-slate-700 rounded-lg p-4 bg-slate-950/50", children: [_jsxs("div", { className: "flex items-start justify-between mb-3", children: [_jsxs("div", { children: [_jsx("p", { className: "font-semibold text-cyan-300", children: license.title || 'DonasiX3' }), _jsxs("p", { className: "text-xs text-slate-400 mt-1", children: ["ID: ", license.licenseId] })] }), _jsx("span", { className: `px-2 py-1 rounded text-xs font-medium ${license.status === 'active'
                                                    ? 'bg-green-900/40 text-green-300'
                                                    : license.status === 'expired'
                                                        ? 'bg-orange-900/40 text-orange-300'
                                                        : 'bg-red-900/40 text-red-300'}`, children: license.status === 'active' ? '🟢 Active' : license.status === 'expired' ? '🟠 Expired' : '🔴 Revoked' })] }), _jsxs("div", { className: "grid grid-cols-2 gap-3 text-sm", children: [license.organizer && (_jsxs("div", { children: [_jsx("p", { className: "text-xs text-slate-400", children: "Organizer" }), _jsx("p", { className: "text-slate-300", children: license.organizer })] })), license.year && (_jsxs("div", { children: [_jsx("p", { className: "text-xs text-slate-400", children: "Year" }), _jsx("p", { className: "text-slate-300", children: license.year })] })), _jsxs("div", { children: [_jsx("p", { className: "text-xs text-slate-400", children: "Type" }), _jsx("p", { className: "text-slate-300", children: license.licenseType })] }), _jsxs("div", { children: [_jsx("p", { className: "text-xs text-slate-400", children: "Environment" }), _jsx("p", { className: "text-slate-300 capitalize", children: license.environment })] }), license.expiresAt && (_jsxs("div", { className: "col-span-2", children: [_jsx("p", { className: "text-xs text-slate-400", children: "Expires" }), _jsx("p", { className: "text-slate-300", children: new Date(license.expiresAt).toLocaleDateString() })] }))] })] }, license.id))) })) : (_jsx("p", { className: "text-slate-400", children: "Active: -" }))] })] }) }));
}
