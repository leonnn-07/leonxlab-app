import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { adminFetch, Badge, Field, Notice, Panel, PageHeader, Stat, Table, idr, shortDate } from './shared';

const PAYMENT_PROVIDERS = ['qrisstatik', 'midtrans', 'duitku', 'xendit', 'doku', 'ipaymu', 'faspay', 'fasypay'];

export function LxPaySection() {
  const [overview, setOverview] = useState(null);
  const [message, setMessage] = useState({ text: '', tone: 'info' });
  const [editing, setEditing] = useState(null);
  const [editForm, setEditForm] = useState({ feeMode: 'customer', feePercent: 1, uniqueCodeEnabled: true, provider: 'qrisstatik', qrisPayload: '', apiWebhookUrl: '' });
  const [stmtMerchant, setStmtMerchant] = useState('');
  const [statement, setStatement] = useState('');
  const [stmtResult, setStmtResult] = useState(null);

  useEffect(() => {
    void adminFetch('/api/lxpay/admin/overview').then(setOverview).catch(() => setOverview(null));
  }, []);

  async function saveMerchant(merchantId, event) {
    event.preventDefault();
    try {
      await adminFetch(`/api/lxpay/admin/merchants/${encodeURIComponent(merchantId)}/settings`, { method: 'POST', json: editForm });
      setEditing(null);
      setMessage({ text: 'Pengaturan merchant tersimpan.', tone: 'success' });
      void adminFetch('/api/lxpay/admin/overview').then(setOverview);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal menyimpan.', tone: 'error' });
    }
  }

  async function rotateKey(merchantId) {
    try {
      const { apiKey } = await adminFetch(`/api/lxpay/admin/merchants/${encodeURIComponent(merchantId)}/register-api-key`, { method: 'POST' });
      setMessage({ text: `API key baru: ${apiKey} (tampilkan sekali ini ke merchant)`, tone: 'success' });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal rotasi kunci API.', tone: 'error' });
    }
  }

  async function settle() {
    if (!stmtMerchant) return setMessage({ text: 'Pilih merchant terlebih dahulu.', tone: 'error' });
    try {
      const result = await adminFetch(`/api/lxpay/admin/merchants/${encodeURIComponent(stmtMerchant)}/settle`, { method: 'POST', json: { statement } });
      setStmtResult(result);
      setMessage({ text: `Selesai: ${result.settled.length} transaksi tercatat, ${result.unmatched.length} baris tidak cocok.`, tone: result.unmatched.length ? 'amber' : 'success' });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Settlement gagal.', tone: 'error' });
    }
  }

  async function completeWithdrawal(reference) {
    try {
      await adminFetch(`/api/lxpay/admin/withdrawals/${encodeURIComponent(reference)}/complete`, { method: 'POST' });
      setMessage({ text: 'Penarikan ditandai selesai.', tone: 'success' });
      void adminFetch('/api/lxpay/admin/overview').then(setOverview);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal menyelesaikan penarikan.', tone: 'error' });
    }
  }

  async function cancelWithdrawal(reference) {
    try {
      await adminFetch(`/api/lxpay/admin/withdrawals/${encodeURIComponent(reference)}/cancel`, { method: 'POST' });
      setMessage({ text: 'Penarikan dibatalkan, saldo dikembalikan.', tone: 'success' });
      void adminFetch('/api/lxpay/admin/overview').then(setOverview);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal membatalkan penarikan.', tone: 'error' });
    }
  }

  if (!overview) return _jsx(PageHeader, { title: 'LxPay Gateway', description: 'Memuat…' });
  const { platform, providers, qrisConfigured, merchants, pendingWithdrawals } = overview;

  return _jsx("div", { children: [
    _jsx(PageHeader, { title: 'LxPay Gateway', description: 'Pembayaran sendiri LeonXLab: merchant self-register, QRIS statis, settlement via mutasi rekening, dan penarikan.' }),
    message.text && _jsx(Notice, { text: message.text, tone: message.tone }),
    _jsx("div", { className: 'grid gap-4 xl:grid-cols-4 mb-4', children: [
      _jsx(Stat, { label: 'Saldo platform (LxPay)', value: idr(platform.balance), note: 'Sisa float untuk menangani selisih kode unik' }),
      _jsx(Stat, { label: 'Merchant terdaftar', value: merchants.length, note: platform.isPlatform ? 'termasuk toko LeonXLab' : '' }),
      _jsx(Stat, { label: 'QRIS tersedia', value: qrisConfigured ? 'Ya' : 'Belum', note: platform.qrisConfigured ? 'QRIS milik toko aktif' : 'Isi config.qrisString / qrisPayload merchant' }),
      _jsx(Stat, { label: 'Penarikan menunggu', value: pendingWithdrawals.length, note: 'Selesaikan atau batalkan dari admin' }),
    ] }),
    _jsx(Panel, { title: 'Provider pembayaran', children: _jsxs("div", { className: 'grid gap-2 sm:grid-cols-3 text-[13px]', children: providers.map((p) => _jsx("div", { key: p.name, className: 'flex items-center gap-2 rounded border border-[color:var(--line)] bg-white p-3', children: [
      _jsx(Badge, { tone: p.configured ? (p.active ? 'green' : 'grey') : 'red', children: p.name }),
      _jsx("span", { className: 'ml-auto text-[color:var(--ink-3)]', children: p.configured ? (p.active ? 'Dikonfigurasi' : 'Dikonfigurasi, belum dipakai') : 'Belum ada kredensial (LXPAY_*)' }),
    ] })) }) }),
    _jsx("p", { className: 'mt-3 text-xs text-[color:var(--ink-2)]', children: 'Aktifkan provider lewat Config Vars Heroku: `LXPAY_MIDTRANS_KEY`, `LXPAY_MIDTRANS_SECRET`, dst. QRIS statis selalu tersedia jika `QRIS_STRING` diisi.' }),
    _jsx(Panel, { title: 'Daftar merchant', children: _jsxs("div", {}, [
      _jsx(Table, { head: ['Merchant', 'WA', 'Mode biaya', 'Pajak', 'Saldo', 'Provider', 'Siap', 'Aksi'], children: [
        ...merchants.map((m) => _jsx("tr", { key: m.merchantId, children: [
          _jsx("td", { children: m.name + (m.isPlatform ? ' (LxPay toko)' : '') + (m.holdsStore ? ' · toko' : '') }),
          _jsx("td", { children: m.waNumber || '—' }),
          _jsx("td", { children: m.feeMode }),
          _jsx("td", { children: m.feePercent + '%' }),
          _jsx("td", { children: idr(m.balance) }),
          _jsx("td", { children: m.provider }),
          _jsx("td", { children: m.providerReady ? _jsx(Badge, { tone: 'green', children: 'Ya' }) : _jsx(Badge, { tone: 'red', children: 'Tidak' }) }),
          _jsx("td", { className: 'flex gap-1', children: m.isPlatform ? _jsx("span", { className: 'text-xs text-[color:var(--ink-3)]', children: 'sistem' }) : _jsx("div", { className: 'flex flex-wrap gap-2', children: [
          _jsx("button", { type: 'button', className: 'btn-outline text-[11px] px-2 py-1', onClick: () => { setEditForm({ feeMode: m.feeMode, feePercent: m.feePercent, uniqueCodeEnabled: true, provider: m.provider, qrisPayload: m.qrisPayload || '', apiWebhookUrl: m.apiWebhookUrl || '' }); setEditing(m.merchantId); }, children: 'Atur' }),
          _jsx("button", { type: 'button', className: 'btn-outline text-[11px] px-2 py-1', onClick: () => void rotateKey(m.merchantId), children: 'Kunci API' }),
        ] }) }),
        ] })})),
        merchants.length === 0 && _jsx("tr", { key: 'empty', children: _jsx("td", { colSpan: 8, className: 'text-center text-[color:var(--ink-3)]', children: 'Belum ada merchant terdaftar.' }) }),
      ] }),
      editing && _jsx("div", { className: 'mt-4 card p-4', children: _jsxs("div", {}, [
      _jsx("h3", { className: 'text-sm font-semibold mb-3', children: 'Pengaturan merchant: ' + (merchants.find((m) => m.merchantId === editing)?.name || '') }),
      _jsx("form", { onSubmit: (e) => saveMerchant(editing, e), className: 'grid gap-3 sm:grid-cols-2', children: [
        _jsx(Field, { label: 'Siapa yang membayar pajak 1%', children: _jsx("select", { className: 'input', value: editForm.feeMode, onChange: (e) => setEditForm({ ...editForm, feeMode: e.target.value }), children: [
          _jsx("option", { value: 'customer', children: 'Pelanggan (nominal ditambah)' }),
          _jsx("option", { value: 'platform', children: 'Platform (dikurangi dari merchant)' }),
        ] }) }),
        _jsx(Field, { label: 'Pajak (%)', children: _jsx("input", { className: 'input', type: 'number', min: '0', max: '10', value: editForm.feePercent, onChange: (e) => setEditForm({ ...editForm, feePercent: Number(e.target.value) || 0 }) }) }),
        _jsx(Field, { label: 'Provider', children: _jsx("select", { className: 'input', value: editForm.provider, onChange: (e) => setEditForm({ ...editForm, provider: e.target.value }), children: PAYMENT_PROVIDERS.map((p) => _jsx("option", { key: p, value: p, children: p })) }) }),
        _jsx(Field, { label: 'QRIS payload milik merchant (kosongkan = pakai QRIS toko)', children: _jsx("textarea", { className: 'input min-h-24 font-mono text-xs', value: editForm.qrisPayload, onChange: (e) => setEditForm({ ...editForm, qrisPayload: e.target.value }) }) }),
        _jsx(Field, { label: 'Webhook URL merchant (opsional)', children: _jsx("input", { className: 'input', value: editForm.apiWebhookUrl, onChange: (e) => setEditForm({ ...editForm, apiWebhookUrl: e.target.value }) }) }),
        _jsx("div", { className: 'sm:col-span-2 flex items-end gap-2', children: [
          _jsx("button", { type: 'submit', className: 'btn-primary', children: 'Simpan' }),
          _jsx("button", { type: 'button', className: 'btn-outline', onClick: () => setEditing(null), children: 'Batal' }),
        ] }),
      ] }),
    ] }) }),
    _jsx(Panel, { title: 'Settlement (mutasi rekening toko)', children: _jsxs("div", {}, [
      _jsx("p", { className: 'text-[13px] text-[color:var(--ink-2)]', children: 'Tempel satu baris mutasi per baris (contoh: `2026-05-20 Rp1.234.000 QRIS`). Setiap nominal dicocokkan FIFO dengan transaksi PENDING yang sama dalam 24 jam terakhir.' }),
      _jsx("div", { className: 'mt-3 grid gap-3 sm:grid-cols-2', children: [
        _jsx(Field, { label: 'Merchant', children: _jsx("select", { className: 'input', value: stmtMerchant, onChange: (e) => setStmtMerchant(e.target.value), children: [
          _jsx("option", { value: '', children: '— pilih merchant —' }),
          ...merchants.map((m) => _jsx("option", { key: m.merchantId, value: m.merchantId, children: m.name + ' (' + m.merchantId + ')' })),
        ] }) }),
        _jsx(Field, { label: 'Baris mutasi', children: _jsx("textarea", { className: 'input min-h-32 font-mono text-xs', value: statement, onChange: (e) => setStatement(e.target.value) }) }),
      ] }),
      _jsx("div", { className: 'mt-3 flex items-end gap-2', children: [
        _jsx("button", { type: 'button', className: 'btn-primary', disabled: !stmtMerchant, onClick: () => void settle(), children: 'Proses settlement' }),
        stmtResult && _jsx("div", { className: 'ml-auto text-[13px] text-[color:var(--ink-2)]', children: stmtResult.settled.length + ' tercatat · ' + stmtResult.unmatched.length + ' tidak cocok' }),
      ] }),
      stmtResult && stmtResult.unmatched.length && _jsx("div", { className: 'mt-3 overflow-x-auto text-[12px]', children: _jsx(Table, { head: ['Baris', 'Nominal', 'Keterangan'], children: stmtResult.unmatched.map((u, i) => _jsx("tr", { key: i, children: [
        _jsx("td", { children: u.line }),
        _jsx("td", { children: u.amount ? idr(u.amount) : '—' }),
        _jsx("td", { children: u.reason }),
      ] })) }) }),
    ] }) }),
    _jsx(Panel, { title: 'Penarikan merchant (menunggu)', children: _jsx(Table, { head: ['Referensi', 'Merchant', 'Jumlah', 'Biaya+Pajak', 'Terima', 'Rekening', 'Dibuat', 'Aksi'], children: [
      ...pendingWithdrawals.map((w) => _jsx("tr", { key: w.reference, children: [
        _jsx("td", { children: _jsx("code", { className: 'font-mono text-xs truncate block', children: w.reference }) }),
        _jsx("td", { children: w.merchantId }),
        _jsx("td", { children: idr(w.amount) }),
        _jsx("td", { children: idr(w.feeAmount) }),
        _jsx("td", { children: idr(w.netAmount) }),
        _jsx("td", { children: w.bankCode + ' ' + w.accountIdentifier }),
        _jsx("td", { children: shortDate(w.createdAt) }),
        _jsx("td", { className: 'flex gap-1', children: [
          _jsx("button", { type: 'button', className: 'btn-outline text-[11px] px-2 py-1', onClick: () => void completeWithdrawal(w.reference), children: 'Selesai' }),
          _jsx("button", { type: 'button', className: 'btn-outline text-[11px] px-2 py-1', onClick: () => void cancelWithdrawal(w.reference), children: 'Batal' }),
        ] }),
      ] })})),
      pendingWithdrawals.length === 0 && _jsx("tr", { key: 'empty', children: _jsx("td", { colSpan: 8, className: 'text-center text-[color:var(--ink-3)]', children: 'Tidak ada penarikan menunggu.' }) }),
    ] }) }),
  ] });
}
