/* ============================================================================
   SAKURUMAH — FAMILY BUDGET & MONTHLY BILL CALENDAR LOGIC
   Supports both Interactive Local Sandbox (Demo) & Supabase Cloud Sync
   ============================================================================ */

(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const fmtRp = (n) => 'Rp ' + Math.round(Number(n || 0)).toLocaleString('id-ID');
  const escapeHtml = (s) => String(s || '').replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[m]);

  function toISODate(d) {
    const dt = new Date(d);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  }

  function todayISO() {
    return toISODate(new Date());
  }

  function yesterdayISO() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return toISODate(d);
  }

  function uid() {
    return (crypto && crypto.randomUUID)
      ? crypto.randomUUID()
      : 'id-' + Math.random().toString(36).slice(2, 11) + Date.now().toString(36);
  }

  // Monoline SVG Icons Library (Zero Emojis)
  const ICONS = {
    'shopping-bag': '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
    'heart': '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>',
    'zap': '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
    'truck': '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>',
    'coffee': '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24"><path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/></svg>',
    'shield': '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    'briefcase': '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>',
    'trending-up': '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>',
    'repeat': '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>',
    'tag': '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>'
  };

  // ---- APPLICATION STATE ----
  const state = {
    sb: null,
    mode: 'demo', // 'demo' | 'cloud'
    activeTab: 'overview',
    cycleOffset: 0, // 0 = current cycle, -1 = prev, +1 = next
    customCycleOverrides: JSON.parse(localStorage.getItem('sr_cycle_overrides') || '{}'),
    selectedCalDate: null,
    privacyBlur: false,
    unlocked: false,

    settings: {
      family_name: 'Keluarga Syahrul & Aulia',
      cycle_start_day: 1,
      savings_target_pct: 20,
      member_labels: ['Suami', 'Istri', 'Bersama'],
      pin_enabled: false,
      privacy_pin: '1234'
    },
    wallets: [],
    categories: [],
    billTemplates: [],
    monthlyBills: [],
    savingsGoals: [],
    transactions: [],

    // Quick-entry state
    txType: 'expense',
    txAmountRaw: 0,
    txCategoryId: null,
    txWalletId: localStorage.getItem('sr_last_wallet') || null,
    txToWalletId: null,

    cashflowChart: null,
    categoryChart: null
  };

  function toast(msg, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast-msg ${type}`;
    el.textContent = msg;
    $('toast-stack').appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }

  // ---- CYCLE DATE ENGINE (SUPPORTS CUSTOM PAYDAY & OVERRIDES) ----
  function getCycleInfo(offset = state.cycleOffset) {
    const startDay = Number(state.settings.cycle_start_day || 1);
    const now = new Date();
    let baseYear = now.getFullYear();
    let baseMonth = now.getMonth(); // 0..11

    // If startDay > 1 and today's date >= startDay, the active cycle belongs to next month's label
    if (startDay > 1 && now.getDate() >= startDay) {
      baseMonth += 1;
    }

    const target = new Date(baseYear, baseMonth + offset, 1);
    const y = target.getFullYear();
    const m = target.getMonth();
    const key = `${y}-${String(m + 1).padStart(2, '0')}`;

    let startDate, endDate;
    if (state.customCycleOverrides[key]) {
      startDate = state.customCycleOverrides[key].start;
      endDate = state.customCycleOverrides[key].end;
    } else if (startDay === 1) {
      startDate = toISODate(new Date(y, m, 1));
      endDate = toISODate(new Date(y, m + 1, 0));
    } else {
      startDate = toISODate(new Date(y, m - 1, startDay));
      endDate = toISODate(new Date(y, m, startDay - 1));
    }

    const monthName = target.toLocaleDateString('id-ID', { month: 'short', year: 'numeric' });
    const sFmt = new Date(startDate + 'T00:00:00').toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
    const eFmt = new Date(endDate + 'T00:00:00').toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });

    return {
      key,
      label: `Siklus ${monthName}`,
      rangeLabel: `${sFmt} – ${eFmt}`,
      startDate,
      endDate,
      year: y,
      month: m
    };
  }

  // ---- DEFAULT DEMO SANDBOX DATA ----
  function createInitialDemoData() {
    const wBank = uid(), wCash = uid(), wEw = uid(), wSave = uid();
    const cDapur = uid(), cAnak = uid(), cTagihan = uid(), cTrans = uid(), cJajan = uid(), cTab = uid(), cGaji = uid(), cBonus = uid();
    const t1 = uid(), t2 = uid(), t3 = uid(), t4 = uid(), t5 = uid();

    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const curKey = `${y}-${String(m + 1).padStart(2, '0')}`;
    const prevDate = new Date(y, m - 1, 15);
    const prevKey = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;

    const dStr = (year, month, day) => {
      const last = new Date(year, month + 1, 0).getDate();
      return toISODate(new Date(year, month, Math.min(day, last)));
    };

    const bill1Id = uid();

    return {
      settings: {
        family_name: 'Keluarga Syahrul & Aulia',
        cycle_start_day: 1,
        savings_target_pct: 20,
        member_labels: ['Suami', 'Istri', 'Bersama'],
        pin_enabled: false,
        privacy_pin: '1234'
      },
      wallets: [
        { id: wBank, name: 'Rekening Utama Mandiri', wallet_type: 'Bank', balance: 6450000, sort_order: 1, is_active: true },
        { id: wCash, name: 'Dompet Tunai Harian', wallet_type: 'Tunai', balance: 680000, sort_order: 2, is_active: true },
        { id: wEw, name: 'Livin / QRIS Harian', wallet_type: 'E-Wallet', balance: 920000, sort_order: 3, is_active: true },
        { id: wSave, name: 'Tabungan Dana Darurat', wallet_type: 'Tabungan', balance: 12500000, sort_order: 4, is_active: true }
      ],
      categories: [
        { id: cDapur, name: 'Dapur & Sembako', tx_type: 'expense', icon_key: 'shopping-bag', monthly_limit: 2200000, sort_order: 1, is_active: true },
        { id: cAnak, name: 'Kebutuhan Anak', tx_type: 'expense', icon_key: 'heart', monthly_limit: 1250000, sort_order: 2, is_active: true },
        { id: cTagihan, name: 'Tagihan & Utilitas', tx_type: 'expense', icon_key: 'zap', monthly_limit: 1450000, sort_order: 3, is_active: true },
        { id: cTrans, name: 'Transport & BBM', tx_type: 'expense', icon_key: 'truck', monthly_limit: 650000, sort_order: 4, is_active: true },
        { id: cJajan, name: 'Makan Luar & Kopi', tx_type: 'expense', icon_key: 'coffee', monthly_limit: 600000, sort_order: 5, is_active: true },
        { id: cTab, name: 'Alokasi Tabungan', tx_type: 'expense', icon_key: 'shield', monthly_limit: 1800000, sort_order: 6, is_active: true },
        { id: cGaji, name: 'Gaji Bulanan', tx_type: 'income', icon_key: 'briefcase', monthly_limit: 0, sort_order: 7, is_active: true },
        { id: cBonus, name: 'Lembur & Tambahan', tx_type: 'income', icon_key: 'trending-up', monthly_limit: 0, sort_order: 8, is_active: true }
      ],
      billTemplates: [
        { id: t1, title: 'Internet Rumah & Wi-Fi', category_id: cTagihan, default_wallet_id: wBank, default_amount: 365000, due_day: 5, notes: 'Tagihan tetap tgl 5', is_active: true },
        { id: t2, title: 'Token Listrik & PLN', category_id: cTagihan, default_wallet_id: wEw, default_amount: 350000, due_day: 10, notes: 'Token listrik rumah', is_active: true },
        { id: t3, title: 'Air Bersih PDAM', category_id: cTagihan, default_wallet_id: wEw, default_amount: 115000, due_day: 16, notes: 'Cek meteran air', is_active: true },
        { id: t4, title: 'BPJS Kesehatan Keluarga', category_id: cTagihan, default_wallet_id: wBank, default_amount: 250000, due_day: 20, notes: 'Iuran bulanan', is_active: true },
        { id: t5, title: 'Stok Popok & Perlengkapan Anak', category_id: cAnak, default_wallet_id: wEw, default_amount: 420000, due_day: 24, notes: 'Belanja bulanan', is_active: true }
      ],
      monthlyBills: [
        { id: bill1Id, template_id: t1, billing_cycle: curKey, title: 'Internet Rumah & Wi-Fi', category_id: cTagihan, wallet_id: wBank, due_date: dStr(y, m, 5), amount: 365000, status: 'paid', paid_date: dStr(y, m, 4), notes: 'Lunas via m-Banking' },
        { id: uid(), template_id: t2, billing_cycle: curKey, title: 'Token Listrik & PLN', category_id: cTagihan, wallet_id: wEw, due_date: dStr(y, m, 10), amount: 350000, status: 'unpaid', paid_date: null, notes: 'Token listrik rumah' },
        { id: uid(), template_id: t3, billing_cycle: curKey, title: 'Air Bersih PDAM', category_id: cTagihan, wallet_id: wEw, due_date: dStr(y, m, 16), amount: 115000, status: 'unpaid', paid_date: null, notes: 'Cek meteran air' },
        { id: uid(), template_id: t4, billing_cycle: curKey, title: 'BPJS Kesehatan Keluarga', category_id: cTagihan, wallet_id: wBank, due_date: dStr(y, m, 20), amount: 250000, status: 'unpaid', paid_date: null, notes: 'Iuran bulanan' },
        { id: uid(), template_id: t5, billing_cycle: curKey, title: 'Stok Popok & Perlengkapan Anak', category_id: cAnak, wallet_id: wEw, due_date: dStr(y, m, 24), amount: 420000, status: 'unpaid', paid_date: null, notes: 'Belanja bulanan' }
      ],
      savingsGoals: [
        { id: uid(), title: 'Dana Darurat 6 Bulan', target_amount: 25000000, current_amount: 12500000, target_date: dStr(y, m + 8, 1), notes: 'Prioritas ketahanan keluarga' },
        { id: uid(), title: 'Tabungan Pendidikan Anak', target_amount: 15000000, current_amount: 3400000, target_date: dStr(y, m + 18, 1), notes: 'Dana masuk sekolah' },
        { id: uid(), title: 'Pajak & Servis Kendaraan', target_amount: 2500000, current_amount: 1450000, target_date: dStr(y, m + 4, 15), notes: 'STNK & perawatan tahunan' }
      ],
      transactions: [
        { id: uid(), tx_type: 'income', title: 'Gaji Pokok Bulanan', amount: 8500000, category_id: cGaji, wallet_id: wBank, to_wallet_id: null, member_label: 'Suami', need_type: 'Pemasukan', tx_date: dStr(y, m, 1), notes: 'Transfer payroll' },
        { id: uid(), tx_type: 'income', title: 'Insentif Lembur & Proyek', amount: 1350000, category_id: cBonus, wallet_id: wBank, to_wallet_id: null, member_label: 'Suami', need_type: 'Pemasukan', tx_date: dStr(y, m, 3), notes: 'Tambahan bulan ini' },
        { id: uid(), tx_type: 'expense', title: 'Bayar Tagihan: Internet Rumah & Wi-Fi', amount: 365000, category_id: cTagihan, wallet_id: wBank, to_wallet_id: null, member_label: 'Suami', need_type: 'Rutin', tx_date: dStr(y, m, 4), notes: 'Lunas via m-Banking', bill_id: bill1Id },
        { id: uid(), tx_type: 'expense', title: 'Belanja Mingguan Sayur, Ayam & Beras', amount: 485000, category_id: cDapur, wallet_id: wEw, to_wallet_id: null, member_label: 'Istri', need_type: 'Pokok', tx_date: dStr(y, m, 5), notes: 'Pasar & minimarket' },
        { id: uid(), tx_type: 'expense', title: 'Isi BBM Pertamax Motor & Mobil', amount: 210000, category_id: cTrans, wallet_id: wCash, to_wallet_id: null, member_label: 'Suami', need_type: 'Rutin', tx_date: dStr(y, m, 7), notes: 'Full tank' },
        { id: uid(), tx_type: 'expense', title: 'Susu & Buah MPASI Calestia', amount: 340000, category_id: cAnak, wallet_id: wEw, to_wallet_id: null, member_label: 'Bersama', need_type: 'Pokok', tx_date: dStr(y, m, 9), notes: 'Stok 2 minggu' },
        { id: uid(), tx_type: 'expense', title: 'Ngopi Sore & Roti Akhir Pekan', amount: 95000, category_id: cJajan, wallet_id: wEw, to_wallet_id: null, member_label: 'Bersama', need_type: 'Keinginan', tx_date: dStr(y, m, 11), notes: 'Quality time' },
        { id: uid(), tx_type: 'expense', title: 'Belanja Bahan Masak & Galon', amount: 310000, category_id: cDapur, wallet_id: wCash, to_wallet_id: null, member_label: 'Istri', need_type: 'Pokok', tx_date: todayISO(), notes: 'Belanja harian' },
        // Previous month history for MoM comparison & chart
        { id: uid(), tx_type: 'income', title: 'Gaji Pokok Bulanan', amount: 8500000, category_id: cGaji, wallet_id: wBank, to_wallet_id: null, member_label: 'Suami', need_type: 'Pemasukan', tx_date: dStr(y, m - 1, 1), notes: '' },
        { id: uid(), tx_type: 'expense', title: 'Belanja Dapur Bulan Lalu', amount: 1950000, category_id: cDapur, wallet_id: wEw, to_wallet_id: null, member_label: 'Istri', need_type: 'Pokok', tx_date: dStr(y, m - 1, 12), notes: '' },
        { id: uid(), tx_type: 'expense', title: 'Tagihan Utilitas Bulan Lalu', amount: 1120000, category_id: cTagihan, wallet_id: wBank, to_wallet_id: null, member_label: 'Suami', need_type: 'Rutin', tx_date: dStr(y, m - 1, 15), notes: '' },
        { id: uid(), tx_type: 'expense', title: 'Kebutuhan Anak Bulan Lalu', amount: 1180000, category_id: cAnak, wallet_id: wEw, to_wallet_id: null, member_label: 'Bersama', need_type: 'Pokok', tx_date: dStr(y, m - 1, 18), notes: '' }
      ]
    };
  }

  function saveDemoStore() {
    if (state.mode !== 'demo') return;
    localStorage.setItem('sr_demo_db_v1', JSON.stringify({
      settings: state.settings,
      wallets: state.wallets,
      categories: state.categories,
      billTemplates: state.billTemplates,
      monthlyBills: state.monthlyBills,
      savingsGoals: state.savingsGoals,
      transactions: state.transactions
    }));
  }

  function loadDemoStore() {
    const raw = localStorage.getItem('sr_demo_db_v1');
    const data = raw ? JSON.parse(raw) : createInitialDemoData();
    Object.assign(state, data);
    if (!raw) saveDemoStore();
  }

  // ---- CONNECTION & DATA SYNC ----
  function getSupabaseCreds() {
    const cfg = window.SAKURUMAH_CONFIG || {};
    const lsUrl = localStorage.getItem('sr_sb_url');
    const lsKey = localStorage.getItem('sr_sb_key');
    const valid = (v) => v && !v.includes('MASUKKAN-');
    return {
      url: valid(cfg.SUPABASE_URL) ? cfg.SUPABASE_URL : lsUrl,
      key: valid(cfg.SUPABASE_ANON_KEY) ? cfg.SUPABASE_ANON_KEY : lsKey
    };
  }

  async function initDataLayer() {
    const forceDemo = localStorage.getItem('sr_force_demo') === '1';
    const { url, key } = getSupabaseCreds();

    if (!forceDemo && url && key) {
      try {
        state.sb = window.supabase.createClient(url, key);
        state.mode = 'cloud';
        await loadCloudData();
        updateConnectionUI();
        return;
      } catch (err) {
        console.error(err);
        toast('Gagal terhubung ke Supabase, beralih ke Mode Demo.', 'error');
      }
    }

    state.sb = null;
    state.mode = 'demo';
    loadDemoStore();
    updateConnectionUI();
    renderAll();
  }

  async function loadCloudData() {
    const [setR, walR, catR, tplR, billR, goalR, txR] = await Promise.all([
      state.sb.from('sr_family_settings').select('*').eq('id', 1).maybeSingle(),
      state.sb.from('sr_wallets').select('*').eq('is_active', true).order('sort_order'),
      state.sb.from('sr_budget_categories').select('*').eq('is_active', true).order('sort_order'),
      state.sb.from('sr_bill_templates').select('*').eq('is_active', true).order('due_day'),
      state.sb.from('sr_monthly_bills').select('*').order('due_date'),
      state.sb.from('sr_savings_goals').select('*').order('created_at'),
      state.sb.from('sr_transactions').select('*').order('tx_date', { ascending: false }).order('created_at', { ascending: false }).limit(500)
    ]);

    if (setR.error) throw setR.error;
    if (walR.error) throw walR.error;
    if (catR.error) throw catR.error;
    if (tplR.error) throw tplR.error;
    if (billR.error) throw billR.error;
    if (goalR.error) throw goalR.error;
    if (txR.error) throw txR.error;

    if (setR.data) state.settings = { ...state.settings, ...setR.data };
    state.wallets = walR.data || [];
    state.categories = catR.data || [];
    state.billTemplates = tplR.data || [];
    state.monthlyBills = billR.data || [];
    state.savingsGoals = goalR.data || [];
    state.transactions = txR.data || [];

    if (state.settings.pin_enabled && !state.unlocked) {
      $('modal-pin-lock').classList.remove('hidden');
    }
    renderAll();
  }

  function updateConnectionUI() {
    const isCloud = state.mode === 'cloud';
    $('conn-dot').className = isCloud ? 'mode-dot' : 'mode-dot demo';
    $('conn-title').textContent = isCloud ? 'Supabase Cloud' : 'Mode Demo Lokal';
    $('conn-desc').textContent = isCloud
      ? 'Data tersinkronisasi aman di database Supabase.'
      : 'Simulasi interaktif aman. Hubungkan Supabase kapan saja.';
    $('btn-mode-switch').textContent = isCloud ? 'Pengaturan Supabase' : 'Hubungkan Supabase';
    $('settings-mode-label').textContent = isCloud ? 'Supabase Cloud Aktif' : 'Mode Demo Lokal';
    $('btn-switch-to-demo').classList.toggle('hidden', !isCloud);
    $('btn-lock-app').classList.toggle('hidden', !(isCloud && state.settings.pin_enabled));
  }

  // ---- DATA MUTATION ADAPTERS (UNIFIED DEMO + CLOUD RPC) ----
  async function mutateRecordTx(payload) {
    if (state.mode === 'cloud') {
      const { error } = await state.sb.rpc('sr_record_family_transaction', {
        p_tx_type: payload.tx_type,
        p_title: payload.title,
        p_amount: payload.amount,
        p_category_id: payload.category_id || null,
        p_wallet_id: payload.wallet_id,
        p_to_wallet_id: payload.to_wallet_id || null,
        p_member_label: payload.member_label,
        p_need_type: payload.need_type,
        p_tx_date: payload.tx_date,
        p_notes: payload.notes || ''
      });
      if (error) throw error;
      await loadCloudData();
    } else {
      const w = state.wallets.find(x => x.id === payload.wallet_id);
      if (!w) throw new Error('Dompet tidak ditemukan.');
      if (payload.tx_type === 'expense') w.balance = Number(w.balance) - payload.amount;
      else if (payload.tx_type === 'income') w.balance = Number(w.balance) + payload.amount;
      else if (payload.tx_type === 'transfer') {
        const wTo = state.wallets.find(x => x.id === payload.to_wallet_id);
        if (!wTo || wTo.id === w.id) throw new Error('Dompet tujuan transfer harus berbeda.');
        w.balance = Number(w.balance) - payload.amount;
        wTo.balance = Number(wTo.balance) + payload.amount;
      }
      state.transactions.unshift({
        id: uid(),
        ...payload,
        created_at: new Date().toISOString()
      });
      saveDemoStore();
      renderAll();
    }
  }

  async function mutateUpdateTx(txId, payload) {
    if (state.mode === 'cloud') {
      const { error } = await state.sb.rpc('sr_update_family_transaction', {
        p_tx_id: txId,
        p_tx_type: payload.tx_type,
        p_title: payload.title,
        p_amount: payload.amount,
        p_category_id: payload.category_id || null,
        p_wallet_id: payload.wallet_id,
        p_to_wallet_id: payload.to_wallet_id || null,
        p_member_label: payload.member_label,
        p_need_type: payload.need_type,
        p_tx_date: payload.tx_date,
        p_notes: payload.notes || ''
      });
      if (error) throw error;
      await loadCloudData();
    } else {
      const old = state.transactions.find(t => t.id === txId);
      if (!old) throw new Error('Transaksi tidak ditemukan.');
      // Revert old
      const oldW = state.wallets.find(x => x.id === old.wallet_id);
      if (oldW) {
        if (old.tx_type === 'expense') oldW.balance += Number(old.amount);
        else if (old.tx_type === 'income') oldW.balance -= Number(old.amount);
        else if (old.tx_type === 'transfer') {
          oldW.balance += Number(old.amount);
          const oldTo = state.wallets.find(x => x.id === old.to_wallet_id);
          if (oldTo) oldTo.balance -= Number(old.amount);
        }
      }
      // Apply new
      const newW = state.wallets.find(x => x.id === payload.wallet_id);
      if (payload.tx_type === 'expense') newW.balance -= payload.amount;
      else if (payload.tx_type === 'income') newW.balance += payload.amount;
      else if (payload.tx_type === 'transfer') {
        const newTo = state.wallets.find(x => x.id === payload.to_wallet_id);
        newW.balance -= payload.amount;
        newTo.balance += payload.amount;
      }
      if (old.bill_id) {
        const b = state.monthlyBills.find(x => x.id === old.bill_id);
        if (b) { b.amount = payload.amount; b.paid_date = payload.tx_date; b.wallet_id = payload.wallet_id; }
      }
      Object.assign(old, payload);
      saveDemoStore();
      renderAll();
    }
  }

  async function mutateDeleteTx(txId) {
    if (state.mode === 'cloud') {
      const { error } = await state.sb.rpc('sr_delete_family_transaction', { p_tx_id: txId });
      if (error) throw error;
      await loadCloudData();
    } else {
      const idx = state.transactions.findIndex(t => t.id === txId);
      if (idx === -1) return;
      const old = state.transactions[idx];
      const w = state.wallets.find(x => x.id === old.wallet_id);
      if (w) {
        if (old.tx_type === 'expense') w.balance += Number(old.amount);
        else if (old.tx_type === 'income') w.balance -= Number(old.amount);
        else if (old.tx_type === 'transfer') {
          w.balance += Number(old.amount);
          const wTo = state.wallets.find(x => x.id === old.to_wallet_id);
          if (wTo) wTo.balance -= Number(old.amount);
        }
      }
      if (old.bill_id) {
        const b = state.monthlyBills.find(x => x.id === old.bill_id);
        if (b) { b.status = 'unpaid'; b.paid_date = null; b.transaction_id = null; }
      }
      if (old.goal_id) {
        const g = state.savingsGoals.find(x => x.id === old.goal_id);
        if (g) {
          g.current_amount = old.tx_type === 'expense'
            ? Math.max(0, Number(g.current_amount) - Number(old.amount))
            : Number(g.current_amount) + Number(old.amount);
        }
      }
      state.transactions.splice(idx, 1);
      saveDemoStore();
      renderAll();
    }
  }

  // ---- RENDERING ----
  function renderAll() {
    const cycle = getCycleInfo();
    $('brand-family-name').textContent = state.settings.family_name || 'SakuRumah';
    $('cycle-title-text').textContent = cycle.label;
    $('cycle-range-text').textContent = cycle.rangeLabel;

    if (localStorage.getItem('sr_hide_guide') === '1') {
      $('onboarding-guide').classList.add('hidden');
    }

    const cycleBills = state.monthlyBills.filter(b => b.billing_cycle === cycle.key);
    const unpaidCount = cycleBills.filter(b => b.status === 'unpaid').length;
    const badge = $('nav-unpaid-badge');
    badge.textContent = unpaidCount;
    badge.classList.toggle('hidden', unpaidCount === 0);

    renderOverview(cycle, cycleBills);
    renderLedger(cycle);
    renderBillsView(cycle, cycleBills);
    renderBudgetsAndGoals(cycle);
    renderWalletsAndSettings();
  }

  function getCycleTransactions(cycle = getCycleInfo()) {
    return state.transactions.filter(t => t.tx_date >= cycle.startDate && t.tx_date <= cycle.endDate);
  }

  // ---- TAB 1: OVERVIEW ----
  function renderOverview(cycle, cycleBills) {
    const txs = getCycleTransactions(cycle);
    const income = txs.filter(t => t.tx_type === 'income').reduce((s, t) => s + Number(t.amount), 0);
    const expense = txs.filter(t => t.tx_type === 'expense').reduce((s, t) => s + Number(t.amount), 0);
    const netFlow = income - expense;

    const liquidBalance = state.wallets
      .filter(w => w.wallet_type !== 'Tabungan')
      .reduce((s, w) => s + Number(w.balance), 0);
    const totalNetworth = state.wallets.reduce((s, w) => s + Number(w.balance), 0);
    const unpaidBillsTotal = cycleBills
      .filter(b => b.status === 'unpaid')
      .reduce((s, b) => s + Number(b.amount), 0);

    const safeToSpend = Math.max(0, liquidBalance - unpaidBillsTotal);

    // Remaining days in active cycle
    const today = new Date(todayISO() + 'T00:00:00');
    const endDt = new Date(cycle.endDate + 'T00:00:00');
    const startDt = new Date(cycle.startDate + 'T00:00:00');
    const daysLeft = Math.max(1, Math.round((endDt - Math.max(today, startDt)) / 86400000) + 1);
    const dailySafe = safeToSpend / daysLeft;

    const totalBudget = state.categories
      .filter(c => c.tx_type === 'expense')
      .reduce((s, c) => s + Number(c.monthly_limit), 0);
    const budgetPct = totalBudget > 0 ? Math.round(expense / totalBudget * 100) : 0;
    const savingsRate = income > 0 ? Math.round(Math.max(0, netFlow) / income * 100) : 0;

    $('hero-safe-spend').textContent = fmtRp(safeToSpend);
    $('hero-daily-allowance').textContent = `Jatah harian aman: ${fmtRp(dailySafe)} / hari (${daysLeft} hari tersisa)`;
    $('hero-liquid-balance').textContent = fmtRp(liquidBalance);
    $('hero-unpaid-bills').textContent = fmtRp(unpaidBillsTotal);

    $('kpi-income').textContent = fmtRp(income);
    $('kpi-income-sub').textContent = `${txs.filter(t => t.tx_type === 'income').length} catatan masuk`;
    $('kpi-expense').textContent = fmtRp(expense);
    $('kpi-budget-pct').textContent = `${budgetPct}% dari total amplop anggaran`;
    $('kpi-net-flow').textContent = (netFlow < 0 ? '-' : '') + fmtRp(Math.abs(netFlow));
    $('kpi-net-flow').style.color = netFlow >= 0 ? 'var(--sage)' : 'var(--red)';
    $('kpi-savings-rate').textContent = `Rasio surplus: ${savingsRate}% (Target ${state.settings.savings_target_pct}%)`;
    $('kpi-total-networth').textContent = fmtRp(totalNetworth);

    // Urgent bill banner (H-3 or overdue)
    const todayStr = todayISO();
    const soonLimit = toISODate(new Date(Date.now() + 3 * 86400000));
    const urgentBills = cycleBills.filter(b => b.status === 'unpaid' && b.due_date <= soonLimit);
    const banner = $('urgent-bills-banner');
    if (urgentBills.length > 0) {
      const nextBill = urgentBills[0];
      const isOverdue = nextBill.due_date < todayStr;
      banner.className = `alert-banner ${isOverdue ? 'urgent' : ''}`;
      banner.innerHTML = `
        <div style="font-size:13px;">
          <strong>${isOverdue ? 'Tagihan Lewat Jatuh Tempo:' : 'Segera Jatuh Tempo:'}</strong>
          ${escapeHtml(nextBill.title)} (<span class="num">${fmtRp(nextBill.amount)}</span> • tgl ${nextBill.due_date})
          ${urgentBills.length > 1 ? ` + ${urgentBills.length - 1} tagihan lainnya` : ''}
        </div>
        <button class="btn btn-primary btn-sm" data-open-pay-bill="${nextBill.id}">Bayar Sekarang</button>
      `;
    } else {
      banner.classList.add('hidden');
    }

    // Rule-Based Smart Insights
    const insights = [];
    const totalCycleDays = Math.max(1, Math.round((endDt - startDt) / 86400000) + 1);
    const elapsedDays = Math.min(totalCycleDays, Math.max(1, Math.round((today - startDt) / 86400000) + 1));
    const timePct = elapsedDays / totalCycleDays * 100;

    state.categories.filter(c => c.tx_type === 'expense' && Number(c.monthly_limit) > 0).forEach(cat => {
      const spent = txs.filter(t => t.tx_type === 'expense' && t.category_id === cat.id).reduce((s, t) => s + Number(t.amount), 0);
      const usedPct = spent / Number(cat.monthly_limit) * 100;
      if (usedPct >= 100) {
        insights.push({ cls: 'warn', text: `Pos ${cat.name} sudah mencapai ${Math.round(usedPct)}% (${fmtRp(spent)}) dari batas ${fmtRp(cat.monthly_limit)}.` });
      } else if (usedPct > timePct + 18 && state.cycleOffset === 0) {
        insights.push({ cls: 'warn', text: `Laju belanja ${cat.name} (${Math.round(usedPct)}%) lebih cepat dari berjalannya hari siklus (${Math.round(timePct)}%).` });
      }
    });

    const wantsTotal = txs.filter(t => t.tx_type === 'expense' && t.need_type === 'Keinginan').reduce((s, t) => s + Number(t.amount), 0);
    if (expense > 0) {
      const wantsRatio = Math.round(wantsTotal / expense * 100);
      insights.push({
        cls: wantsRatio <= 25 ? 'good' : 'warn',
        text: `Proporsi pengeluaran "Keinginan" saat ini ${wantsRatio}% (${fmtRp(wantsTotal)}) dari total pengeluaran siklus.`
      });
    }

    if (insights.length === 0) {
      insights.push({ cls: 'good', text: 'Seluruh pos anggaran dan jadwal tagihan masih berada di jalur aman.' });
    }

    $('smart-insights-list').innerHTML = insights.slice(0, 4).map(i => `
      <div class="insight-row ${i.cls}">${escapeHtml(i.text)}</div>
    `).join('');

    // Recent 5 transactions
    const recent = txs.slice(0, 5);
    $('overview-recent-tx').innerHTML = recent.length
      ? recent.map(renderTxRowHtml).join('')
      : `<p style="font-size:13px; color:var(--text-muted); padding:14px 0;">Belum ada catatan pada siklus ini. Klik <strong>Catat Cepat</strong> untuk memulai.</p>`;

    renderCharts(txs);
  }

  function renderCharts(currentCycleTxs) {
    // 6-Cycle Cashflow Bar Chart
    const labels = [];
    const incArr = [];
    const expArr = [];
    for (let i = -5; i <= 0; i++) {
      const c = getCycleInfo(state.cycleOffset + i);
      labels.push(c.label.replace('Siklus ', ''));
      const cTxs = getCycleTransactions(c);
      incArr.push(cTxs.filter(t => t.tx_type === 'income').reduce((s, t) => s + Number(t.amount), 0));
      expArr.push(cTxs.filter(t => t.tx_type === 'expense').reduce((s, t) => s + Number(t.amount), 0));
    }

    const ctx1 = $('cashflow-chart').getContext('2d');
    if (state.cashflowChart) state.cashflowChart.destroy();
    state.cashflowChart = new Chart(ctx1, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          { label: 'Pemasukan', data: incArr, backgroundColor: '#2D6A56', borderRadius: 5 },
          { label: 'Pengeluaran', data: expArr, backgroundColor: '#142923', borderRadius: 5 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { family: 'Plus Jakarta Sans', size: 11 } } } },
        scales: {
          y: { beginAtZero: true, grid: { color: '#EFECE6' }, ticks: { font: { size: 10 }, callback: v => 'Rp ' + (v / 1000000).toFixed(1) + 'jt' } },
          x: { grid: { display: false }, ticks: { font: { size: 11 } } }
        }
      }
    });

    // Category Doughnut Chart
    const expCats = state.categories.filter(c => c.tx_type === 'expense');
    const catLabels = [];
    const catVals = [];
    expCats.forEach(c => {
      const sum = currentCycleTxs.filter(t => t.tx_type === 'expense' && t.category_id === c.id).reduce((s, t) => s + Number(t.amount), 0);
      if (sum > 0) {
        catLabels.push(c.name);
        catVals.push(sum);
      }
    });

    const ctx2 = $('category-chart').getContext('2d');
    if (state.categoryChart) state.categoryChart.destroy();
    state.categoryChart = new Chart(ctx2, {
      type: 'doughnut',
      data: {
        labels: catLabels.length ? catLabels : ['Belum ada data'],
        datasets: [{
          data: catVals.length ? catVals : [1],
          backgroundColor: catVals.length
            ? ['#142923', '#2D6A56', '#568F7C', '#B4690E', '#C23B2B', '#7C8783', '#A69F91']
            : ['#E5E3DC'],
          borderWidth: 2,
          borderColor: '#FFFFFF'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '66%',
        plugins: {
          legend: { position: 'right', labels: { boxWidth: 10, font: { family: 'Plus Jakarta Sans', size: 11 } } }
        }
      }
    });
  }

  // ---- TAB 2: LEDGER ----
  function renderTxRowHtml(tx) {
    const cat = state.categories.find(c => c.id === tx.category_id);
    const w = state.wallets.find(x => x.id === tx.wallet_id);
    const wTo = tx.to_wallet_id ? state.wallets.find(x => x.id === tx.to_wallet_id) : null;
    const iconSvg = tx.tx_type === 'transfer' ? ICONS.repeat : (ICONS[cat?.icon_key] || ICONS.tag);
    const sign = tx.tx_type === 'income' ? '+' : (tx.tx_type === 'expense' ? '−' : '⇄');

    return `
      <div class="tx-row">
        <div class="tx-left">
          <div class="tx-icon-box ${tx.tx_type}">${iconSvg}</div>
          <div class="tx-info">
            <div class="tx-title">${escapeHtml(tx.title)}</div>
            <div class="tx-meta">
              <span class="num">${tx.tx_date}</span>
              <span>•</span>
              <span>${tx.tx_type === 'transfer' ? `${escapeHtml(w?.name || '')} → ${escapeHtml(wTo?.name || '')}` : escapeHtml(w?.name || '')}</span>
              ${cat ? `<span>• ${escapeHtml(cat.name)}</span>` : ''}
              <span class="pill pill-neutral">${escapeHtml(tx.member_label)}</span>
            </div>
          </div>
        </div>
        <div class="tx-right">
          <div class="tx-amount num sensitive-num ${tx.tx_type}">${sign} ${fmtRp(tx.amount)}</div>
          <button class="icon-btn" style="width:30px; height:30px;" data-edit-tx="${tx.id}" title="Edit Transaksi">
            <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          </button>
          <button class="icon-btn" style="width:30px; height:30px; color:var(--red);" data-del-tx="${tx.id}" title="Hapus Transaksi">
            <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </button>
        </div>
      </div>
    `;
  }

  function renderLedger(cycle) {
    // Populate filter dropdowns preserving selection
    const curW = $('ledger-wallet-filter').value || 'all';
    const curC = $('ledger-category-filter').value || 'all';
    const curM = $('ledger-member-filter').value || 'all';

    $('ledger-wallet-filter').innerHTML = `<option value="all">Semua Dompet</option>` +
      state.wallets.map(w => `<option value="${w.id}">${escapeHtml(w.name)}</option>`).join('');
    $('ledger-wallet-filter').value = curW;

    $('ledger-category-filter').innerHTML = `<option value="all">Semua Kategori</option>` +
      state.categories.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
    $('ledger-category-filter').value = curC;

    const members = state.settings.member_labels || ['Suami', 'Istri', 'Bersama'];
    $('ledger-member-filter').innerHTML = `<option value="all">Semua Anggota</option>` +
      members.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('');
    $('ledger-member-filter').value = curM;

    const q = ($('ledger-search').value || '').trim().toLowerCase();
    const fType = $('ledger-type-filter').value;

    const filtered = getCycleTransactions(cycle).filter(t => {
      if (fType !== 'all' && t.tx_type !== fType) return false;
      if (curW !== 'all' && t.wallet_id !== curW && t.to_wallet_id !== curW) return false;
      if (curC !== 'all' && t.category_id !== curC) return false;
      if (curM !== 'all' && t.member_label !== curM) return false;
      if (q && !t.title.toLowerCase().includes(q) && !(t.notes || '').toLowerCase().includes(q)) return false;
      return true;
    });

    $('ledger-tx-list').innerHTML = filtered.length
      ? filtered.map(renderTxRowHtml).join('')
      : `<p style="text-align:center; color:var(--text-muted); padding:28px 0; font-size:13px;">Tidak ada transaksi yang cocok dengan filter.</p>`;
  }

  // ---- TAB 3: BILLS CALENDAR ----
  function renderBillsView(cycle, cycleBills) {
    $('cal-month-heading').textContent = `Kalender ${cycle.label}`;
    const firstOfMonth = new Date(cycle.year, cycle.month, 1);
    const startWeekday = firstOfMonth.getDay(); // 0=Sun
    const gridStart = new Date(cycle.year, cycle.month, 1 - startWeekday);
    const todayStr = todayISO();

    let cellsHtml = '';
    for (let i = 0; i < 42; i++) {
      const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      const iso = toISODate(d);
      const isOutside = d.getMonth() !== cycle.month;
      const isToday = iso === todayStr;
      const isSelected = state.selectedCalDate === iso;
      const dayBills = cycleBills.filter(b => b.due_date === iso);

      const dotsHtml = dayBills.map(b => {
        const cls = b.status === 'paid' ? 'paid' : (b.due_date < todayStr ? 'overdue' : 'unpaid');
        return `<span class="cal-dot ${cls}" title="${escapeHtml(b.title)}"></span>`;
      }).join('');

      cellsHtml += `
        <div class="cal-cell ${isOutside ? 'outside' : ''} ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}" data-cal-date="${iso}">
          <span class="cal-day-num num">${d.getDate()}</span>
          <div class="cal-dots">${dotsHtml}</div>
        </div>
      `;
    }
    $('calendar-grid').innerHTML = cellsHtml;

    $('btn-show-all-bills').classList.toggle('hidden', !state.selectedCalDate);
    $('bills-list-heading').textContent = state.selectedCalDate
      ? `Tagihan Tanggal ${state.selectedCalDate}`
      : `Daftar Tagihan ${cycle.label}`;

    const visibleBills = state.selectedCalDate
      ? cycleBills.filter(b => b.due_date === state.selectedCalDate)
      : cycleBills;

    $('monthly-bills-list').innerHTML = visibleBills.length ? visibleBills.map(b => {
      const isOverdue = b.status === 'unpaid' && b.due_date < todayStr;
      const pillCls = b.status === 'paid' ? 'pill-sage' : (isOverdue ? 'pill-red' : 'pill-amber');
      const pillTxt = b.status === 'paid' ? `Lunas (${b.paid_date || ''})` : (isOverdue ? 'Lewat Tempo' : `Jatuh Tempo ${b.due_date}`);
      return `
        <div class="bill-item ${b.status}">
          <div class="bill-item-top">
            <div>
              <strong style="font-size:13.5px;">${escapeHtml(b.title)}</strong>
              <div style="margin-top:4px;"><span class="pill ${pillCls}">${pillTxt}</span></div>
            </div>
            <strong class="num sensitive-num" style="font-size:14.5px;">${fmtRp(b.amount)}</strong>
          </div>
          <div class="bill-item-actions">
            ${b.status === 'unpaid'
              ? `<button class="btn btn-sage btn-sm" data-open-pay-bill="${b.id}">Bayar Tagihan</button>`
              : `<button class="btn btn-outline btn-sm" data-unpay-bill="${b.id}">Batalkan Lunas</button>`}
          </div>
        </div>
      `;
    }).join('') : `<p style="font-size:13px; color:var(--text-muted);">Belum ada jadwal tagihan. Klik <strong>Generate Jadwal Rutin</strong> di kalender.</p>`;

    // Master Templates
    $('bill-templates-list').innerHTML = state.billTemplates.map(tpl => `
      <div class="tx-row">
        <div>
          <strong style="font-size:13px;">${escapeHtml(tpl.title)}</strong>
          <div style="font-size:11.5px; color:var(--text-muted);">Tiap tanggal <span class="num">${tpl.due_day}</span> • Est. <span class="num">${fmtRp(tpl.default_amount)}</span></div>
        </div>
        <div style="display:flex; gap:6px;">
          <button class="btn btn-outline btn-sm" data-edit-tpl="${tpl.id}">Edit</button>
          <button class="btn btn-danger-outline btn-sm" data-del-tpl="${tpl.id}">Hapus</button>
        </div>
      </div>
    `).join('');
  }

  // ---- TAB 4: BUDGETS & SAVINGS GOALS ----
  function renderBudgetsAndGoals(cycle) {
    const txs = getCycleTransactions(cycle);
    const expCats = state.categories.filter(c => c.tx_type === 'expense');

    $('budget-envelopes-grid').innerHTML = expCats.map(c => {
      const limit = Number(c.monthly_limit || 0);
      const spent = txs.filter(t => t.tx_type === 'expense' && t.category_id === c.id).reduce((s, t) => s + Number(t.amount), 0);
      const pct = limit > 0 ? Math.min(100, Math.round(spent / limit * 100)) : 0;
      const barCls = spent > limit && limit > 0 ? 'over' : (pct >= 75 ? 'warn' : '');
      const rem = limit - spent;

      return `
        <div class="envelope-card">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <div style="display:flex; align-items:center; gap:8px;">
              <span style="color:var(--ink);">${ICONS[c.icon_key] || ICONS.tag}</span>
              <strong style="font-size:13.5px;">${escapeHtml(c.name)}</strong>
            </div>
            <button class="btn btn-outline btn-sm" data-edit-cat="${c.id}">Atur Batas</button>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${barCls}" style="width:${limit > 0 ? pct : 0}%;"></div>
          </div>
          <div style="display:flex; justify-content:space-between; font-size:12px;">
            <span class="num sensitive-num">Terpakai: <strong>${fmtRp(spent)}</strong></span>
            <span class="num sensitive-num" style="color:var(--text-muted);">Batas: ${fmtRp(limit)}</span>
          </div>
          <div style="font-size:11.5px; margin-top:4px; color:${rem < 0 ? 'var(--red)' : 'var(--sage)'}; font-weight:700;">
            ${limit === 0 ? 'Tanpa batas anggaran' : (rem >= 0 ? `Sisa aman: ${fmtRp(rem)}` : `Melebihi batas ${fmtRp(Math.abs(rem))}`)}
          </div>
        </div>
      `;
    }).join('');

    $('savings-goals-grid').innerHTML = state.savingsGoals.map(g => {
      const target = Number(g.target_amount || 1);
      const cur = Number(g.current_amount || 0);
      const pct = Math.min(100, Math.round(cur / target * 100));
      return `
        <div class="envelope-card">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
            <div>
              <strong style="font-size:14px;">${escapeHtml(g.title)}</strong>
              <div style="font-size:11.5px; color:var(--text-muted);">${g.target_date ? `Target: ${g.target_date}` : 'Tabungan fleksibel'}</div>
            </div>
            <span class="pill pill-sage num">${pct}%</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${pct}%;"></div>
          </div>
          <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:12px;">
            <span class="num sensitive-num">Terkumpul: <strong>${fmtRp(cur)}</strong></span>
            <span class="num sensitive-num" style="color:var(--text-muted);">Dari ${fmtRp(target)}</span>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button class="btn btn-sage btn-sm" data-goal-mut="${g.id}" data-dir="deposit">+ Setor</button>
            <button class="btn btn-outline btn-sm" data-goal-mut="${g.id}" data-dir="withdraw">− Tarik</button>
            <button class="btn btn-outline btn-sm" data-edit-goal="${g.id}">Edit</button>
          </div>
        </div>
      `;
    }).join('');
  }

  // ---- TAB 5: WALLETS & SETTINGS ----
  function renderWalletsAndSettings() {
    $('wallets-grid').innerHTML = state.wallets.map(w => `
      <div class="wallet-card">
        <div>
          <span class="pill pill-neutral">${escapeHtml(w.wallet_type)}</span>
          <h4 style="font-size:14.5px; font-weight:800; margin-top:8px;">${escapeHtml(w.name)}</h4>
          <div class="num sensitive-num" style="font-size:20px; font-weight:800; margin-top:4px;">${fmtRp(w.balance)}</div>
        </div>
        <div style="display:flex; gap:6px;">
          <button class="btn btn-outline btn-sm" style="flex:1;" data-reconcile-wallet="${w.id}">Sesuaikan Saldo</button>
          <button class="btn btn-outline btn-sm" data-edit-wallet="${w.id}">Edit</button>
        </div>
      </div>
    `).join('');

    $('set-family-name').value = state.settings.family_name || '';
    $('set-cycle-day').value = state.settings.cycle_start_day || 1;
    $('set-savings-pct').value = state.settings.savings_target_pct ?? 20;
    $('set-members').value = (state.settings.member_labels || ['Suami', 'Istri', 'Bersama']).join(', ');
    $('set-pin-enabled').value = String(Boolean(state.settings.pin_enabled));
    $('set-privacy-pin').value = state.settings.privacy_pin || '1234';
  }

  // ---- QUICK-ENTRY DRAWER LOGIC (< 5 SECONDS DAILY INPUT) ----
  function openQuickEntry(editTx = null) {
    if (editTx) {
      $('drawer-tx-title').textContent = 'Edit Transaksi';
      $('tx-edit-id').value = editTx.id;
      state.txType = editTx.tx_type;
      state.txAmountRaw = Number(editTx.amount);
      state.txCategoryId = editTx.category_id;
      state.txWalletId = editTx.wallet_id;
      state.txToWalletId = editTx.to_wallet_id;
      $('tx-title-input').value = editTx.title;
      $('tx-date-input').value = editTx.tx_date;
      $('tx-notes-input').value = editTx.notes || '';
      $('btn-tx-save-another').classList.add('hidden');
      $('tx-optional-box').classList.remove('hidden');
    } else {
      $('drawer-tx-title').textContent = 'Catat Transaksi Cepat';
      $('tx-edit-id').value = '';
      state.txType = 'expense';
      state.txAmountRaw = 0;
      $('tx-title-input').value = '';
      $('tx-date-input').value = todayISO();
      $('tx-notes-input').value = '';
      $('btn-tx-save-another').classList.remove('hidden');
      $('tx-optional-box').classList.add('hidden');
    }

    syncQuickEntryUI(editTx);
    $('drawer-tx').classList.remove('hidden');
    setTimeout(() => $('tx-amount-display').focus(), 80);
  }

  function syncQuickEntryUI(editTx = null) {
    document.querySelectorAll('#tx-type-tabs .seg-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.txType === state.txType);
    });

    $('tx-amount-display').value = state.txAmountRaw > 0 ? state.txAmountRaw.toLocaleString('id-ID') : '';
    $('tx-category-section').classList.toggle('hidden', state.txType === 'transfer');
    $('tx-to-wallet-section').classList.toggle('hidden', state.txType !== 'transfer');
    $('tx-need-field').classList.toggle('hidden', state.txType !== 'expense');
    $('tx-wallet-label').textContent = state.txType === 'income' ? 'Masuk ke Dompet' : 'Dari Dompet';

    // 1-Tap Category Grid
    const cats = state.categories.filter(c => c.tx_type === (state.txType === 'income' ? 'income' : 'expense'));
    if (!cats.some(c => c.id === state.txCategoryId)) {
      state.txCategoryId = cats[0]?.id || null;
    }
    $('tx-cat-grid').innerHTML = cats.map(c => `
      <button type="button" class="cat-tap-btn ${c.id === state.txCategoryId ? 'active' : ''}" data-pick-cat="${c.id}">
        ${ICONS[c.icon_key] || ICONS.tag}
        <span>${escapeHtml(c.name)}</span>
      </button>
    `).join('');

    // Wallet Pills
    if (!state.wallets.some(w => w.id === state.txWalletId)) {
      state.txWalletId = state.wallets[0]?.id || null;
    }
    $('tx-wallet-pills').innerHTML = state.wallets.map(w => `
      <button type="button" class="wallet-pill ${w.id === state.txWalletId ? 'active' : ''}" data-pick-wallet="${w.id}">
        ${escapeHtml(w.name)}
      </button>
    `).join('');

    if (state.txType === 'transfer') {
      if (!state.txToWalletId || state.txToWalletId === state.txWalletId) {
        state.txToWalletId = state.wallets.find(w => w.id !== state.txWalletId)?.id || null;
      }
      $('tx-to-wallet-pills').innerHTML = state.wallets.map(w => `
        <button type="button" class="wallet-pill ${w.id === state.txToWalletId ? 'active' : ''}" data-pick-to-wallet="${w.id}">
          ${escapeHtml(w.name)}
        </button>
      `).join('');
    }

    const members = state.settings.member_labels || ['Suami', 'Istri', 'Bersama'];
    $('tx-member-select').innerHTML = members.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('');
    if (editTx) {
      $('tx-member-select').value = editTx.member_label;
      if (editTx.tx_type === 'expense') $('tx-need-select').value = editTx.need_type;
    }
  }

  async function submitQuickEntry(keepOpen = false) {
    if (state.txAmountRaw <= 0) {
      toast('Masukkan nominal terlebih dahulu.', 'error');
      $('tx-amount-display').focus();
      return;
    }

    const editId = $('tx-edit-id').value;
    const cat = state.categories.find(c => c.id === state.txCategoryId);
    const defaultTitle = state.txType === 'transfer' ? 'Transfer Antar Dompet' : (cat?.name || 'Catatan Harian');

    const payload = {
      tx_type: state.txType,
      title: $('tx-title-input').value.trim() || defaultTitle,
      amount: state.txAmountRaw,
      category_id: state.txType === 'transfer' ? null : state.txCategoryId,
      wallet_id: state.txWalletId,
      to_wallet_id: state.txType === 'transfer' ? state.txToWalletId : null,
      member_label: $('tx-member-select').value || 'Bersama',
      need_type: state.txType === 'expense' ? $('tx-need-select').value : (state.txType === 'income' ? 'Pemasukan' : 'Transfer'),
      tx_date: $('tx-date-input').value || todayISO(),
      notes: $('tx-notes-input').value.trim()
    };

    try {
      localStorage.setItem('sr_last_wallet', state.txWalletId);
      if (editId) {
        await mutateUpdateTx(editId, payload);
        toast('Transaksi diperbarui.');
        $('drawer-tx').classList.add('hidden');
      } else {
        await mutateRecordTx(payload);
        toast('Catatan tersimpan.');
        if (keepOpen) {
          state.txAmountRaw = 0;
          $('tx-amount-display').value = '';
          $('tx-title-input').value = '';
          $('tx-amount-display').focus();
        } else {
          $('drawer-tx').classList.add('hidden');
        }
      }
    } catch (err) {
      toast(err.message || 'Gagal menyimpan transaksi.', 'error');
    }
  }

  // ---- NAVIGATION & EVENT LISTENERS ----
  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.view-pane').forEach(p => p.classList.add('hidden'));
    $('tab-' + tabName).classList.remove('hidden');

    document.querySelectorAll('[data-tab]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
  }

  function bindEvents() {
    // Tab navigation (Desktop Sidebar + Mobile Bottom Bar + Shortcut buttons)
    document.querySelectorAll('[data-tab]').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
    document.querySelectorAll('[data-goto-tab]').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.gotoTab));
    });

    // Close modal/drawer buttons
    document.querySelectorAll('[data-close-el]').forEach(btn => {
      btn.addEventListener('click', () => $(btn.dataset.closeEl).classList.add('hidden'));
    });

    // Cycle Switcher & Adjust
    $('btn-prev-cycle').addEventListener('click', () => { state.cycleOffset -= 1; state.selectedCalDate = null; renderAll(); });
    $('btn-next-cycle').addEventListener('click', () => { state.cycleOffset += 1; state.selectedCalDate = null; renderAll(); });
    $('btn-open-cycle-adjust').addEventListener('click', () => {
      const c = getCycleInfo();
      $('adj-cycle-day').value = state.settings.cycle_start_day || 1;
      $('adj-custom-start').value = c.startDate;
      $('adj-custom-end').value = c.endDate;
      $('modal-cycle').classList.remove('hidden');
    });

    $('btn-apply-cycle-adjust').addEventListener('click', async () => {
      const newDay = Math.min(28, Math.max(1, Number($('adj-cycle-day').value || 1)));
      const cStart = $('adj-custom-start').value;
      const cEnd = $('adj-custom-end').value;

      state.settings.cycle_start_day = newDay;
      if (state.mode === 'cloud') {
        await state.sb.from('sr_family_settings').update({ cycle_start_day: newDay }).eq('id', 1);
      } else {
        saveDemoStore();
      }

      const updatedCycle = getCycleInfo();
      if (cStart && cEnd && (cStart !== updatedCycle.startDate || cEnd !== updatedCycle.endDate)) {
        state.customCycleOverrides[updatedCycle.key] = { start: cStart, end: cEnd };
        localStorage.setItem('sr_cycle_overrides', JSON.stringify(state.customCycleOverrides));
      }

      $('modal-cycle').classList.add('hidden');
      toast('Pengaturan siklus diperbarui.');
      renderAll();
    });

    $('btn-reset-cycle-custom').addEventListener('click', () => {
      const c = getCycleInfo();
      delete state.customCycleOverrides[c.key];
      localStorage.setItem('sr_cycle_overrides', JSON.stringify(state.customCycleOverrides));
      $('modal-cycle').classList.add('hidden');
      toast('Rentang siklus dikembalikan ke standar.');
      renderAll();
    });

    // Privacy Blur & Lock
    $('btn-toggle-blur').addEventListener('click', () => {
      state.privacyBlur = !state.privacyBlur;
      document.body.classList.toggle('privacy-blur', state.privacyBlur);
      $('btn-toggle-blur').classList.toggle('active', state.privacyBlur);
    });

    $('btn-lock-app').addEventListener('click', () => {
      state.unlocked = false;
      $('unlock-pin-input').value = '';
      $('modal-pin-lock').classList.remove('hidden');
    });

    $('unlock-pin-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if ($('unlock-pin-input').value === String(state.settings.privacy_pin || '1234')) {
        state.unlocked = true;
        $('modal-pin-lock').classList.add('hidden');
      } else {
        toast('PIN salah.', 'error');
      }
    });

    $('btn-dismiss-guide').addEventListener('click', () => {
      localStorage.setItem('sr_hide_guide', '1');
      $('onboarding-guide').classList.add('hidden');
    });

    // Quick Entry Drawer
    $('btn-desktop-quick-add').addEventListener('click', () => openQuickEntry(null));
    $('fab-quick-add').addEventListener('click', () => openQuickEntry(null));

    $('tx-type-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tx-type]');
      if (!btn) return;
      state.txType = btn.dataset.txType;
      syncQuickEntryUI();
    });

    $('tx-amount-display').addEventListener('input', (e) => {
      const digits = e.target.value.replace(/\D/g, '');
      state.txAmountRaw = Number(digits || 0);
      e.target.value = state.txAmountRaw > 0 ? state.txAmountRaw.toLocaleString('id-ID') : '';
    });

    $('tx-preset-chips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-add-amt]');
      if (!btn) return;
      const val = Number(btn.dataset.addAmt);
      state.txAmountRaw = val === 0 ? 0 : state.txAmountRaw + val;
      $('tx-amount-display').value = state.txAmountRaw > 0 ? state.txAmountRaw.toLocaleString('id-ID') : '';
    });

    $('tx-cat-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-cat]');
      if (btn) { state.txCategoryId = btn.dataset.pickCat; syncQuickEntryUI(); }
    });

    $('tx-wallet-pills').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-wallet]');
      if (btn) { state.txWalletId = btn.dataset.pickWallet; syncQuickEntryUI(); }
    });

    $('tx-to-wallet-pills').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-to-wallet]');
      if (btn) { state.txToWalletId = btn.dataset.pickToWallet; syncQuickEntryUI(); }
    });

    $('btn-toggle-tx-optional').addEventListener('click', () => {
      const box = $('tx-optional-box');
      const hidden = box.classList.toggle('hidden');
      $('btn-toggle-tx-optional').textContent = (hidden ? '▸' : '▾') + ' Atur tanggal, anggota & sifat pengeluaran';
    });

    $('btn-tx-today').addEventListener('click', () => { $('tx-date-input').value = todayISO(); });
    $('btn-tx-yesterday').addEventListener('click', () => { $('tx-date-input').value = yesterdayISO(); });

    $('tx-form').addEventListener('submit', (e) => { e.preventDefault(); submitQuickEntry(false); });
    $('btn-tx-save-another').addEventListener('click', () => submitQuickEntry(true));

    // Edit & Delete Transaction delegation (Overview & Ledger)
    document.body.addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-edit-tx]');
      const delBtn = e.target.closest('[data-del-tx]');
      if (editBtn) {
        const tx = state.transactions.find(t => t.id === editBtn.dataset.editTx);
        if (tx) openQuickEntry(tx);
      } else if (delBtn) {
        if (!confirm('Hapus transaksi ini? Saldo dompet akan dikembalikan otomatis.')) return;
        try {
          await mutateDeleteTx(delBtn.dataset.delTx);
          toast('Transaksi dihapus & saldo disesuaikan.');
        } catch (err) { toast(err.message, 'error'); }
      }
    });

    // Ledger filters & export
    ['ledger-search', 'ledger-type-filter', 'ledger-wallet-filter', 'ledger-category-filter', 'ledger-member-filter'].forEach(id => {
      $(id).addEventListener('input', () => renderLedger(getCycleInfo()));
      $(id).addEventListener('change', () => renderLedger(getCycleInfo()));
    });

    $('btn-export-csv').addEventListener('click', () => {
      const cycle = getCycleInfo();
      const txs = getCycleTransactions(cycle);
      const rows = [['Tanggal', 'Tipe', 'Judul', 'Kategori', 'Dompet', 'Anggota', 'Sifat', 'Nominal', 'Catatan']];
      txs.forEach(t => {
        const cat = state.categories.find(c => c.id === t.category_id)?.name || '-';
        const wal = state.wallets.find(w => w.id === t.wallet_id)?.name || '-';
        rows.push([t.tx_date, t.tx_type, `"${t.title}"`, `"${cat}"`, `"${wal}"`, t.member_label, t.need_type, t.amount, `"${t.notes || ''}"`]);
      });
      const blob = new Blob([rows.map(r => r.join(',')).join('\n')], { type: 'text/csv;charset=utf-8;' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `SakuRumah-${cycle.key}.csv`;
      a.click();
      toast('File CSV siklus berhasil diunduh.');
    });

    $('btn-print-report').addEventListener('click', () => {
      const cycle = getCycleInfo();
      const txs = getCycleTransactions(cycle);
      const inc = txs.filter(t => t.tx_type === 'income').reduce((s, t) => s + Number(t.amount), 0);
      const exp = txs.filter(t => t.tx_type === 'expense').reduce((s, t) => s + Number(t.amount), 0);
      $('print-report-sheet').innerHTML = `
        <h2>LAPORAN KEUANGAN KELUARGA — ${escapeHtml(state.settings.family_name)}</h2>
        <p>${escapeHtml(cycle.label)} (${escapeHtml(cycle.rangeLabel)})</p>
        <table>
          <tr><th>Total Pemasukan</th><td>${fmtRp(inc)}</td><th>Total Pengeluaran</th><td>${fmtRp(exp)}</td></tr>
          <tr><th>Surplus Bersih</th><td colspan="3"><strong>${fmtRp(inc - exp)}</strong></td></tr>
        </table>
        <table>
          <thead><tr><th>Tanggal</th><th>Keterangan</th><th>Kategori</th><th>Anggota</th><th>Nominal</th></tr></thead>
          <tbody>
            ${txs.map(t => {
              const c = state.categories.find(x => x.id === t.category_id)?.name || (t.tx_type === 'transfer' ? 'Transfer' : '-');
              return `<tr><td>${t.tx_date}</td><td>${escapeHtml(t.title)}</td><td>${escapeHtml(c)}</td><td>${escapeHtml(t.member_label)}</td><td>${t.tx_type === 'income' ? '+' : '-'}${fmtRp(t.amount)}</td></tr>`;
            }).join('')}
          </tbody>
        </table>
      `;
      window.print();
    });

    // Calendar & Bills interactions
    $('calendar-grid').addEventListener('click', (e) => {
      const cell = e.target.closest('[data-cal-date]');
      if (!cell) return;
      const d = cell.dataset.calDate;
      state.selectedCalDate = state.selectedCalDate === d ? null : d;
      const cycle = getCycleInfo();
      renderBillsView(cycle, state.monthlyBills.filter(b => b.billing_cycle === cycle.key));
    });

    $('btn-show-all-bills').addEventListener('click', () => {
      state.selectedCalDate = null;
      const cycle = getCycleInfo();
      renderBillsView(cycle, state.monthlyBills.filter(b => b.billing_cycle === cycle.key));
    });

    $('btn-generate-bills').addEventListener('click', async () => {
      const cycle = getCycleInfo();
      try {
        if (state.mode === 'cloud') {
          const { data, error } = await state.sb.rpc('sr_generate_cycle_bills', {
            p_cycle_key: cycle.key,
            p_start_date: cycle.startDate,
            p_end_date: cycle.endDate
          });
          if (error) throw error;
          await loadCloudData();
          toast(`${data.inserted} jadwal tagihan baru dibuat.`);
        } else {
          let added = 0;
          state.billTemplates.filter(t => t.is_active).forEach(tpl => {
            const exists = state.monthlyBills.some(b => b.template_id === tpl.id && b.billing_cycle === cycle.key);
            if (!exists) {
              const lastDay = new Date(cycle.year, cycle.month + 1, 0).getDate();
              const due = toISODate(new Date(cycle.year, cycle.month, Math.min(tpl.due_day, lastDay)));
              state.monthlyBills.push({
                id: uid(),
                template_id: tpl.id,
                billing_cycle: cycle.key,
                title: tpl.title,
                category_id: tpl.category_id,
                wallet_id: tpl.default_wallet_id,
                due_date: due,
                amount: tpl.default_amount,
                status: 'unpaid',
                paid_date: null,
                notes: tpl.notes
              });
              added += 1;
            }
          });
          saveDemoStore();
          renderAll();
          toast(`${added} jadwal tagihan rutin disiapkan.`);
        }
      } catch (err) { toast(err.message, 'error'); }
    });

    document.body.addEventListener('click', async (e) => {
      const payBtn = e.target.closest('[data-open-pay-bill]');
      const unpayBtn = e.target.closest('[data-unpay-bill]');
      if (payBtn) {
        const bill = state.monthlyBills.find(b => b.id === payBtn.dataset.openPayBill);
        if (!bill) return;
        $('pb-bill-id').value = bill.id;
        $('pb-bill-title').textContent = bill.title;
        $('pb-amount').value = bill.amount;
        $('pb-date').value = todayISO();
        $('pb-wallet').innerHTML = state.wallets.map(w => `<option value="${w.id}">${escapeHtml(w.name)}</option>`).join('');
        if (bill.wallet_id) $('pb-wallet').value = bill.wallet_id;
        $('pb-member').innerHTML = (state.settings.member_labels || ['Suami', 'Istri', 'Bersama']).map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('');
        $('modal-pay-bill').classList.remove('hidden');
      } else if (unpayBtn) {
        if (!confirm('Batalkan status lunas tagihan ini?')) return;
        try {
          if (state.mode === 'cloud') {
            const { error } = await state.sb.rpc('sr_unpay_monthly_bill', { p_bill_id: unpayBtn.dataset.unpayBill });
            if (error) throw error;
            await loadCloudData();
          } else {
            const b = state.monthlyBills.find(x => x.id === unpayBtn.dataset.unpayBill);
            if (b && b.transaction_id) await mutateDeleteTx(b.transaction_id);
            else if (b) { b.status = 'unpaid'; b.paid_date = null; saveDemoStore(); renderAll(); }
          }
          toast('Status tagihan dikembalikan ke Belum Dibayar.');
        } catch (err) { toast(err.message, 'error'); }
      }
    });

    $('pay-bill-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const billId = $('pb-bill-id').value;
      const amt = Number($('pb-amount').value);
      const pDate = $('pb-date').value;
      const wId = $('pb-wallet').value;
      const mem = $('pb-member').value;

      try {
        if (state.mode === 'cloud') {
          const { error } = await state.sb.rpc('sr_pay_monthly_bill', {
            p_bill_id: billId,
            p_wallet_id: wId,
            p_actual_amount: amt,
            p_paid_date: pDate,
            p_member_label: mem
          });
          if (error) throw error;
          await loadCloudData();
        } else {
          const b = state.monthlyBills.find(x => x.id === billId);
          const w = state.wallets.find(x => x.id === wId);
          w.balance -= amt;
          const txId = uid();
          state.transactions.unshift({
            id: txId, tx_type: 'expense', title: 'Bayar Tagihan: ' + b.title, amount: amt,
            category_id: b.category_id, wallet_id: wId, to_wallet_id: null,
            member_label: mem, need_type: 'Rutin', tx_date: pDate, notes: b.notes || '', bill_id: b.id
          });
          b.status = 'paid'; b.amount = amt; b.wallet_id = wId; b.paid_date = pDate; b.transaction_id = txId;
          saveDemoStore();
          renderAll();
        }
        $('modal-pay-bill').classList.add('hidden');
        toast('Tagihan lunas & tercatat di Buku Kas.');
      } catch (err) { toast(err.message, 'error'); }
    });

    // Bill Templates CRUD
    function openBillTplModal(tpl = null) {
      $('bt-category').innerHTML = state.categories.filter(c => c.tx_type === 'expense').map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
      $('bt-wallet').innerHTML = state.wallets.map(w => `<option value="${w.id}">${escapeHtml(w.name)}</option>`).join('');
      if (tpl) {
        $('bt-modal-heading').textContent = 'Edit Tagihan Rutin';
        $('bt-id').value = tpl.id;
        $('bt-title').value = tpl.title;
        $('bt-amount').value = tpl.default_amount;
        $('bt-due-day').value = tpl.due_day;
        if (tpl.category_id) $('bt-category').value = tpl.category_id;
        if (tpl.default_wallet_id) $('bt-wallet').value = tpl.default_wallet_id;
        $('bt-notes').value = tpl.notes || '';
      } else {
        $('bt-modal-heading').textContent = 'Tambah Tagihan Rutin';
        $('bill-tpl-form').reset();
        $('bt-id').value = '';
        $('bt-due-day').value = 10;
      }
      $('modal-bill-tpl').classList.remove('hidden');
    }

    $('btn-add-bill-tpl').addEventListener('click', () => openBillTplModal(null));
    $('bill-templates-list').addEventListener('click', async (e) => {
      const ed = e.target.closest('[data-edit-tpl]');
      const dl = e.target.closest('[data-del-tpl]');
      if (ed) openBillTplModal(state.billTemplates.find(x => x.id === ed.dataset.editTpl));
      else if (dl && confirm('Hapus template tagihan rutin ini?')) {
        if (state.mode === 'cloud') {
          await state.sb.from('sr_bill_templates').update({ is_active: false }).eq('id', dl.dataset.delTpl);
          await loadCloudData();
        } else {
          state.billTemplates = state.billTemplates.filter(x => x.id !== dl.dataset.delTpl);
          saveDemoStore(); renderAll();
        }
        toast('Template tagihan dihapus.');
      }
    });

    $('bill-tpl-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = $('bt-id').value;
      const payload = {
        title: $('bt-title').value.trim(),
        default_amount: Number($('bt-amount').value),
        due_day: Math.min(31, Math.max(1, Number($('bt-due-day').value))),
        category_id: $('bt-category').value || null,
        default_wallet_id: $('bt-wallet').value || null,
        notes: $('bt-notes').value.trim(),
        is_active: true
      };
      if (state.mode === 'cloud') {
        if (id) await state.sb.from('sr_bill_templates').update(payload).eq('id', id);
        else await state.sb.from('sr_bill_templates').insert(payload);
        await loadCloudData();
      } else {
        if (id) Object.assign(state.billTemplates.find(x => x.id === id), payload);
        else state.billTemplates.push({ id: uid(), ...payload });
        saveDemoStore(); renderAll();
      }
      $('modal-bill-tpl').classList.add('hidden');
      toast('Template tagihan disimpan.');
    });

    // Categories & Envelopes Adjust
    $('btn-add-category').addEventListener('click', () => {
      $('cat-modal-title').textContent = 'Tambah Kategori Baru';
      $('category-form').reset();
      $('cat-id').value = '';
      $('modal-category').classList.remove('hidden');
    });

    $('budget-envelopes-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-edit-cat]');
      if (!btn) return;
      const c = state.categories.find(x => x.id === btn.dataset.editCat);
      if (!c) return;
      $('cat-modal-title').textContent = 'Sesuaikan Amplop Anggaran';
      $('cat-id').value = c.id;
      $('cat-name').value = c.name;
      $('cat-type').value = c.tx_type;
      $('cat-limit').value = c.monthly_limit;
      $('modal-category').classList.remove('hidden');
    });

    $('category-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = $('cat-id').value;
      const payload = {
        name: $('cat-name').value.trim(),
        tx_type: $('cat-type').value,
        monthly_limit: Number($('cat-limit').value || 0),
        icon_key: 'tag',
        is_active: true
      };
      if (state.mode === 'cloud') {
        if (id) await state.sb.from('sr_budget_categories').update({ name: payload.name, tx_type: payload.tx_type, monthly_limit: payload.monthly_limit }).eq('id', id);
        else await state.sb.from('sr_budget_categories').insert(payload);
        await loadCloudData();
      } else {
        if (id) Object.assign(state.categories.find(x => x.id === id), { name: payload.name, tx_type: payload.tx_type, monthly_limit: payload.monthly_limit });
        else state.categories.push({ id: uid(), ...payload, sort_order: state.categories.length + 1 });
        saveDemoStore(); renderAll();
      }
      $('modal-category').classList.add('hidden');
      toast('Batas amplop diperbarui.');
    });

    // Savings Goals
    $('btn-add-goal').addEventListener('click', () => {
      $('goal-modal-title').textContent = 'Tambah Target Tabungan';
      $('goal-form').reset();
      $('goal-id').value = '';
      $('modal-goal').classList.remove('hidden');
    });

    $('savings-goals-grid').addEventListener('click', (e) => {
      const mutBtn = e.target.closest('[data-goal-mut]');
      const edBtn = e.target.closest('[data-edit-goal]');
      if (mutBtn) {
        const g = state.savingsGoals.find(x => x.id === mutBtn.dataset.goalMut);
        const dir = mutBtn.dataset.dir;
        $('gm-goal-id').value = g.id;
        $('gm-direction').value = dir;
        $('gm-title').textContent = dir === 'deposit' ? 'Setor ke Target Tabungan' : 'Tarik Dana Target Tabungan';
        $('gm-subtitle').textContent = `${g.title} (Terkumpul saat ini: ${fmtRp(g.current_amount)})`;
        $('gm-wallet-label').textContent = dir === 'deposit' ? 'Ambil dari Dompet' : 'Masukkan ke Dompet';
        $('gm-wallet').innerHTML = state.wallets.map(w => `<option value="${w.id}">${escapeHtml(w.name)}</option>`).join('');
        $('gm-amount').value = '';
        $('gm-notes').value = '';
        $('modal-goal-mut').classList.remove('hidden');
      } else if (edBtn) {
        const g = state.savingsGoals.find(x => x.id === edBtn.dataset.editGoal);
        $('goal-modal-title').textContent = 'Edit Target Tabungan';
        $('goal-id').value = g.id;
        $('goal-title').value = g.title;
        $('goal-target').value = g.target_amount;
        $('goal-date').value = g.target_date || '';
        $('goal-notes').value = g.notes || '';
        $('modal-goal').classList.remove('hidden');
      }
    });

    $('goal-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = $('goal-id').value;
      const payload = {
        title: $('goal-title').value.trim(),
        target_amount: Number($('goal-target').value),
        target_date: $('goal-date').value || null,
        notes: $('goal-notes').value.trim()
      };
      if (state.mode === 'cloud') {
        if (id) await state.sb.from('sr_savings_goals').update(payload).eq('id', id);
        else await state.sb.from('sr_savings_goals').insert({ ...payload, current_amount: 0 });
        await loadCloudData();
      } else {
        if (id) Object.assign(state.savingsGoals.find(x => x.id === id), payload);
        else state.savingsGoals.push({ id: uid(), current_amount: 0, ...payload });
        saveDemoStore(); renderAll();
      }
      $('modal-goal').classList.add('hidden');
      toast('Target tabungan disimpan.');
    });

    $('goal-mut-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const gId = $('gm-goal-id').value;
      const dir = $('gm-direction').value;
      const amt = Number($('gm-amount').value);
      const wId = $('gm-wallet').value;
      const notes = $('gm-notes').value.trim();

      try {
        if (state.mode === 'cloud') {
          const { error } = await state.sb.rpc('sr_adjust_savings_goal', {
            p_goal_id: gId, p_wallet_id: wId, p_direction: dir, p_amount: amt, p_tx_date: todayISO(), p_notes: notes
          });
          if (error) throw error;
          await loadCloudData();
        } else {
          const g = state.savingsGoals.find(x => x.id === gId);
          const w = state.wallets.find(x => x.id === wId);
          if (dir === 'withdraw' && Number(g.current_amount) < amt) throw new Error('Saldo target tidak mencukupi.');
          if (dir === 'deposit') {
            g.current_amount = Number(g.current_amount) + amt;
            w.balance = Number(w.balance) - amt;
            state.transactions.unshift({ id: uid(), tx_type: 'expense', title: 'Setor Tabungan: ' + g.title, amount: amt, category_id: null, wallet_id: wId, member_label: 'Bersama', need_type: 'Tabungan', tx_date: todayISO(), notes, goal_id: gId });
          } else {
            g.current_amount = Number(g.current_amount) - amt;
            w.balance = Number(w.balance) + amt;
            state.transactions.unshift({ id: uid(), tx_type: 'income', title: 'Tarik Tabungan: ' + g.title, amount: amt, category_id: null, wallet_id: wId, member_label: 'Bersama', need_type: 'Pemasukan', tx_date: todayISO(), notes, goal_id: gId });
          }
          saveDemoStore(); renderAll();
        }
        $('modal-goal-mut').classList.add('hidden');
        toast(dir === 'deposit' ? 'Setoran tabungan berhasil.' : 'Penarikan tabungan berhasil.');
      } catch (err) { toast(err.message, 'error'); }
    });

    // Wallets & Quick Reconcile
    $('btn-add-wallet').addEventListener('click', () => {
      $('w-modal-title').textContent = 'Tambah Dompet / Rekening';
      $('wallet-form').reset();
      $('w-id').value = '';
      $('w-initial-field').classList.remove('hidden');
      $('modal-wallet').classList.remove('hidden');
    });

    $('wallets-grid').addEventListener('click', (e) => {
      const recBtn = e.target.closest('[data-reconcile-wallet]');
      const edBtn = e.target.closest('[data-edit-wallet]');
      if (recBtn) {
        const w = state.wallets.find(x => x.id === recBtn.dataset.reconcileWallet);
        $('rec-wallet-id').value = w.id;
        $('rec-wallet-info').textContent = `${w.name} — Saldo tercatat sistem: ${fmtRp(w.balance)}`;
        $('rec-actual').value = w.balance;
        $('modal-reconcile').classList.remove('hidden');
      } else if (edBtn) {
        const w = state.wallets.find(x => x.id === edBtn.dataset.editWallet);
        $('w-modal-title').textContent = 'Edit Dompet';
        $('w-id').value = w.id;
        $('w-name').value = w.name;
        $('w-type').value = w.wallet_type;
        $('w-initial-field').classList.add('hidden');
        $('modal-wallet').classList.remove('hidden');
      }
    });

    $('wallet-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = $('w-id').value;
      const name = $('w-name').value.trim();
      const wType = $('w-type').value;
      const bal = Number($('w-balance').value || 0);

      if (state.mode === 'cloud') {
        if (id) await state.sb.from('sr_wallets').update({ name, wallet_type: wType }).eq('id', id);
        else await state.sb.from('sr_wallets').insert({ name, wallet_type: wType, balance: bal, sort_order: state.wallets.length + 1 });
        await loadCloudData();
      } else {
        if (id) Object.assign(state.wallets.find(x => x.id === id), { name, wallet_type: wType });
        else state.wallets.push({ id: uid(), name, wallet_type: wType, balance: bal, sort_order: state.wallets.length + 1, is_active: true });
        saveDemoStore(); renderAll();
      }
      $('modal-wallet').classList.add('hidden');
      toast('Data dompet disimpan.');
    });

    $('reconcile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const wId = $('rec-wallet-id').value;
      const actual = Number($('rec-actual').value);
      const asTx = $('rec-as-tx').value === 'true';

      try {
        if (state.mode === 'cloud') {
          const { error } = await state.sb.rpc('sr_reconcile_wallet_balance', {
            p_wallet_id: wId, p_actual_balance: actual, p_record_as_tx: asTx, p_tx_date: todayISO()
          });
          if (error) throw error;
          await loadCloudData();
        } else {
          const w = state.wallets.find(x => x.id === wId);
          const diff = actual - Number(w.balance);
          if (diff !== 0) {
            if (asTx) {
              await mutateRecordTx({
                tx_type: diff > 0 ? 'income' : 'expense',
                title: `Penyesuaian Saldo (${w.name})`,
                amount: Math.abs(diff),
                category_id: null,
                wallet_id: wId,
                to_wallet_id: null,
                member_label: 'Bersama',
                need_type: diff > 0 ? 'Pemasukan' : 'Rutin',
                tx_date: todayISO(),
                notes: 'Koreksi selisih saldo aktual'
              });
            } else {
              w.balance = actual;
              saveDemoStore(); renderAll();
            }
          }
        }
        $('modal-reconcile').classList.add('hidden');
        toast('Saldo dompet berhasil disesuaikan.');
      } catch (err) { toast(err.message, 'error'); }
    });

    // Settings & Supabase Connection
    $('settings-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const members = $('set-members').value.split(',').map(s => s.trim()).filter(Boolean);
      const payload = {
        family_name: $('set-family-name').value.trim(),
        cycle_start_day: Math.min(28, Math.max(1, Number($('set-cycle-day').value || 1))),
        savings_target_pct: Number($('set-savings-pct').value || 20),
        member_labels: members.length ? members : ['Suami', 'Istri', 'Bersama'],
        pin_enabled: $('set-pin-enabled').value === 'true',
        privacy_pin: $('set-privacy-pin').value.trim() || '1234'
      };
      state.settings = { ...state.settings, ...payload };

      if (state.mode === 'cloud') {
        await state.sb.from('sr_family_settings').upsert({ id: 1, ...payload });
        await loadCloudData();
      } else {
        saveDemoStore();
        renderAll();
      }
      updateConnectionUI();
      toast('Pengaturan disimpan.');
    });

    const openSbModal = () => {
      const { url, key } = getSupabaseCreds();
      $('sb-url-input').value = url || '';
      $('sb-key-input').value = key || '';
      $('modal-supabase').classList.remove('hidden');
    };
    $('btn-mode-switch').addEventListener('click', openSbModal);
    $('btn-open-sb-modal').addEventListener('click', openSbModal);

    $('btn-save-sb-creds').addEventListener('click', async () => {
      const url = $('sb-url-input').value.trim();
      const key = $('sb-key-input').value.trim();
      if (!url || !key) return toast('URL dan Anon Key wajib diisi.', 'error');
      localStorage.setItem('sr_sb_url', url);
      localStorage.setItem('sr_sb_key', key);
      localStorage.removeItem('sr_force_demo');
      $('modal-supabase').classList.add('hidden');
      await initDataLayer();
      if (state.mode === 'cloud') toast('Berhasil terhubung ke Supabase Cloud!');
    });

    $('btn-switch-to-demo').addEventListener('click', async () => {
      localStorage.setItem('sr_force_demo', '1');
      await initDataLayer();
      toast('Beralih ke Mode Demo Lokal.');
    });

    $('btn-reset-demo').addEventListener('click', () => {
      if (!confirm('Reset seluruh data simulasi demo ke kondisi awal?')) return;
      localStorage.removeItem('sr_demo_db_v1');
      localStorage.removeItem('sr_cycle_overrides');
      state.customCycleOverrides = {};
      if (state.mode === 'demo') {
        loadDemoStore();
        renderAll();
      }
      toast('Data demo direset ke kondisi awal.');
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    initDataLayer();
  });
})();
