-- ============================================================================
-- SAKURUMAH — FAMILY BUDGET & MONTHLY BILL CALENDAR (SUPABASE SCHEMA FINAL)
-- ============================================================================
-- Cara Pakai:
-- 1. Buka Dashboard Supabase -> menu "SQL Editor" -> "New query"
-- 2. Copy-paste seluruh isi file ini lalu klik "Run"
-- 3. 7 Tabel, 8 Fungsi Atomik (RPC), Policy RLS, dan Data Demo otomatis siap.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. FAMILY SETTINGS (Siklus Gajian, Target Tabungan, Anggota, PIN Privasi)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sr_family_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  family_name TEXT NOT NULL DEFAULT 'Keluarga Syahrul & Aulia',
  cycle_start_day INTEGER NOT NULL DEFAULT 1 CHECK (cycle_start_day BETWEEN 1 AND 28),
  savings_target_pct NUMERIC(5,2) NOT NULL DEFAULT 20.00 CHECK (savings_target_pct >= 0 AND savings_target_pct <= 90),
  member_labels JSONB NOT NULL DEFAULT '["Suami", "Istri", "Bersama"]'::JSONB,
  pin_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  privacy_pin TEXT NOT NULL DEFAULT '1234',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 2. WALLETS (Multi-Dompet & Rekening Keluarga)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sr_wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  wallet_type TEXT NOT NULL DEFAULT 'Bank' CHECK (wallet_type IN ('Bank', 'Tunai', 'E-Wallet', 'Tabungan')),
  balance NUMERIC(14,2) NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 3. BUDGET CATEGORIES (Amplop Anggaran & Kategori Pemasukan/Pengeluaran)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sr_budget_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  tx_type TEXT NOT NULL DEFAULT 'expense' CHECK (tx_type IN ('expense', 'income')),
  icon_key TEXT NOT NULL DEFAULT 'tag',
  monthly_limit NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (monthly_limit >= 0),
  sort_order INTEGER NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 4. BILL TEMPLATES (Master Tagihan Rutin Bulanan)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sr_bill_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  category_id UUID REFERENCES public.sr_budget_categories(id) ON DELETE SET NULL,
  default_wallet_id UUID REFERENCES public.sr_wallets(id) ON DELETE SET NULL,
  default_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (default_amount >= 0),
  due_day INTEGER NOT NULL DEFAULT 10 CHECK (due_day BETWEEN 1 AND 31),
  notes TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 5. MONTHLY BILLS (Jadwal Tagihan per Siklus Bulanan)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sr_monthly_bills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id UUID REFERENCES public.sr_bill_templates(id) ON DELETE SET NULL,
  billing_cycle TEXT NOT NULL, -- Format 'YYYY-MM'
  title TEXT NOT NULL,
  category_id UUID REFERENCES public.sr_budget_categories(id) ON DELETE SET NULL,
  wallet_id UUID REFERENCES public.sr_wallets(id) ON DELETE SET NULL,
  due_date DATE NOT NULL,
  amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'paid', 'skipped')),
  paid_date DATE,
  transaction_id UUID,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sr_monthly_bills_tpl_cycle
  ON public.sr_monthly_bills(template_id, billing_cycle)
  WHERE template_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sr_monthly_bills_cycle ON public.sr_monthly_bills(billing_cycle, due_date);

-- ----------------------------------------------------------------------------
-- 6. SAVINGS GOALS (Target Tabungan Keluarga)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sr_savings_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  target_amount NUMERIC(14,2) NOT NULL CHECK (target_amount > 0),
  current_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (current_amount >= 0),
  target_date DATE,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 7. TRANSACTIONS (Buku Kas Detail: Pengeluaran, Pemasukan, Transfer)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sr_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tx_type TEXT NOT NULL CHECK (tx_type IN ('expense', 'income', 'transfer')),
  title TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  category_id UUID REFERENCES public.sr_budget_categories(id) ON DELETE SET NULL,
  wallet_id UUID NOT NULL REFERENCES public.sr_wallets(id) ON DELETE RESTRICT,
  to_wallet_id UUID REFERENCES public.sr_wallets(id) ON DELETE RESTRICT,
  member_label TEXT NOT NULL DEFAULT 'Bersama',
  need_type TEXT NOT NULL DEFAULT 'Pokok' CHECK (need_type IN ('Pokok', 'Rutin', 'Keinginan', 'Tabungan', 'Pemasukan', 'Transfer')),
  tx_date DATE NOT NULL DEFAULT CURRENT_DATE,
  notes TEXT DEFAULT '',
  bill_id UUID REFERENCES public.sr_monthly_bills(id) ON DELETE SET NULL,
  goal_id UUID REFERENCES public.sr_savings_goals(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sr_tx_date ON public.sr_transactions(tx_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sr_tx_wallet ON public.sr_transactions(wallet_id);

-- ============================================================================
-- FUNGSI ATOMIK (RPC) UNTUK AKURASI SALDO DOMPET, TAGIHAN & TABUNGAN
-- ============================================================================

-- A. Catat Transaksi Baru Atomik
CREATE OR REPLACE FUNCTION public.sr_record_family_transaction(
  p_tx_type TEXT,
  p_title TEXT,
  p_amount NUMERIC,
  p_category_id UUID DEFAULT NULL,
  p_wallet_id UUID DEFAULT NULL,
  p_to_wallet_id UUID DEFAULT NULL,
  p_member_label TEXT DEFAULT 'Bersama',
  p_need_type TEXT DEFAULT 'Pokok',
  p_tx_date DATE DEFAULT CURRENT_DATE,
  p_notes TEXT DEFAULT '',
  p_bill_id UUID DEFAULT NULL,
  p_goal_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_tx_id UUID;
  v_clean_title TEXT;
BEGIN
  IF COALESCE(p_amount, 0) <= 0 THEN
    RAISE EXCEPTION 'Nominal transaksi harus lebih dari 0.';
  END IF;
  IF p_wallet_id IS NULL THEN
    RAISE EXCEPTION 'Dompet sumber wajib dipilih.';
  END IF;

  v_clean_title := COALESCE(NULLIF(trim(p_title), ''), 'Catatan Harian');

  IF p_tx_type = 'expense' THEN
    UPDATE public.sr_wallets SET balance = balance - p_amount WHERE id = p_wallet_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Dompet tidak ditemukan.'; END IF;
  ELSIF p_tx_type = 'income' THEN
    UPDATE public.sr_wallets SET balance = balance + p_amount WHERE id = p_wallet_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Dompet tidak ditemukan.'; END IF;
  ELSIF p_tx_type = 'transfer' THEN
    IF p_to_wallet_id IS NULL OR p_to_wallet_id = p_wallet_id THEN
      RAISE EXCEPTION 'Dompet tujuan transfer harus berbeda dari dompet asal.';
    END IF;
    UPDATE public.sr_wallets SET balance = balance - p_amount WHERE id = p_wallet_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Dompet asal tidak ditemukan.'; END IF;
    UPDATE public.sr_wallets SET balance = balance + p_amount WHERE id = p_to_wallet_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Dompet tujuan tidak ditemukan.'; END IF;
  ELSE
    RAISE EXCEPTION 'Tipe transaksi tidak valid.';
  END IF;

  INSERT INTO public.sr_transactions (
    tx_type, title, amount, category_id, wallet_id, to_wallet_id,
    member_label, need_type, tx_date, notes, bill_id, goal_id
  )
  VALUES (
    p_tx_type,
    v_clean_title,
    p_amount,
    CASE WHEN p_tx_type = 'transfer' THEN NULL ELSE p_category_id END,
    p_wallet_id,
    CASE WHEN p_tx_type = 'transfer' THEN p_to_wallet_id ELSE NULL END,
    COALESCE(NULLIF(trim(p_member_label), ''), 'Bersama'),
    COALESCE(NULLIF(trim(p_need_type), ''), 'Pokok'),
    COALESCE(p_tx_date, CURRENT_DATE),
    COALESCE(trim(p_notes), ''),
    p_bill_id,
    p_goal_id
  )
  RETURNING id INTO v_tx_id;

  RETURN jsonb_build_object('id', v_tx_id, 'success', true);
END;
$$;

-- B. Edit Transaksi Atomik (Revert Dampak Saldo Lama -> Terapkan Nilai Baru)
CREATE OR REPLACE FUNCTION public.sr_update_family_transaction(
  p_tx_id UUID,
  p_tx_type TEXT,
  p_title TEXT,
  p_amount NUMERIC,
  p_category_id UUID DEFAULT NULL,
  p_wallet_id UUID DEFAULT NULL,
  p_to_wallet_id UUID DEFAULT NULL,
  p_member_label TEXT DEFAULT 'Bersama',
  p_need_type TEXT DEFAULT 'Pokok',
  p_tx_date DATE DEFAULT CURRENT_DATE,
  p_notes TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_old RECORD;
BEGIN
  SELECT * INTO v_old FROM public.sr_transactions WHERE id = p_tx_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaksi tidak ditemukan.';
  END IF;
  IF COALESCE(p_amount, 0) <= 0 THEN
    RAISE EXCEPTION 'Nominal harus lebih dari 0.';
  END IF;

  -- 1. Kembalikan saldo dampak transaksi lama
  IF v_old.tx_type = 'expense' THEN
    UPDATE public.sr_wallets SET balance = balance + v_old.amount WHERE id = v_old.wallet_id;
  ELSIF v_old.tx_type = 'income' THEN
    UPDATE public.sr_wallets SET balance = balance - v_old.amount WHERE id = v_old.wallet_id;
  ELSIF v_old.tx_type = 'transfer' THEN
    UPDATE public.sr_wallets SET balance = balance + v_old.amount WHERE id = v_old.wallet_id;
    IF v_old.to_wallet_id IS NOT NULL THEN
      UPDATE public.sr_wallets SET balance = balance - v_old.amount WHERE id = v_old.to_wallet_id;
    END IF;
  END IF;

  -- 2. Terapkan dampak transaksi baru
  IF p_tx_type = 'expense' THEN
    UPDATE public.sr_wallets SET balance = balance - p_amount WHERE id = p_wallet_id;
  ELSIF p_tx_type = 'income' THEN
    UPDATE public.sr_wallets SET balance = balance + p_amount WHERE id = p_wallet_id;
  ELSIF p_tx_type = 'transfer' THEN
    IF p_to_wallet_id IS NULL OR p_to_wallet_id = p_wallet_id THEN
      RAISE EXCEPTION 'Dompet tujuan transfer harus berbeda.';
    END IF;
    UPDATE public.sr_wallets SET balance = balance - p_amount WHERE id = p_wallet_id;
    UPDATE public.sr_wallets SET balance = balance + p_amount WHERE id = p_to_wallet_id;
  END IF;

  -- 3. Sinkronkan jika transaksi terkait tagihan bulanan
  IF v_old.bill_id IS NOT NULL THEN
    UPDATE public.sr_monthly_bills
    SET amount = p_amount, paid_date = COALESCE(p_tx_date, CURRENT_DATE), wallet_id = p_wallet_id
    WHERE id = v_old.bill_id;
  END IF;

  UPDATE public.sr_transactions
  SET tx_type = p_tx_type,
      title = COALESCE(NULLIF(trim(p_title), ''), 'Catatan Harian'),
      amount = p_amount,
      category_id = CASE WHEN p_tx_type = 'transfer' THEN NULL ELSE p_category_id END,
      wallet_id = p_wallet_id,
      to_wallet_id = CASE WHEN p_tx_type = 'transfer' THEN p_to_wallet_id ELSE NULL END,
      member_label = COALESCE(NULLIF(trim(p_member_label), ''), 'Bersama'),
      need_type = COALESCE(NULLIF(trim(p_need_type), ''), 'Pokok'),
      tx_date = COALESCE(p_tx_date, CURRENT_DATE),
      notes = COALESCE(trim(p_notes), '')
  WHERE id = p_tx_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- C. Hapus Transaksi Atomik (Otomatis Kembalikan Saldo, Status Tagihan & Goal)
CREATE OR REPLACE FUNCTION public.sr_delete_family_transaction(p_tx_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_old RECORD;
BEGIN
  SELECT * INTO v_old FROM public.sr_transactions WHERE id = p_tx_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaksi tidak ditemukan.';
  END IF;

  IF v_old.tx_type = 'expense' THEN
    UPDATE public.sr_wallets SET balance = balance + v_old.amount WHERE id = v_old.wallet_id;
  ELSIF v_old.tx_type = 'income' THEN
    UPDATE public.sr_wallets SET balance = balance - v_old.amount WHERE id = v_old.wallet_id;
  ELSIF v_old.tx_type = 'transfer' THEN
    UPDATE public.sr_wallets SET balance = balance + v_old.amount WHERE id = v_old.wallet_id;
    IF v_old.to_wallet_id IS NOT NULL THEN
      UPDATE public.sr_wallets SET balance = balance - v_old.amount WHERE id = v_old.to_wallet_id;
    END IF;
  END IF;

  IF v_old.bill_id IS NOT NULL THEN
    UPDATE public.sr_monthly_bills
    SET status = 'unpaid', paid_date = NULL, transaction_id = NULL
    WHERE id = v_old.bill_id;
  END IF;

  IF v_old.goal_id IS NOT NULL THEN
    IF v_old.tx_type = 'expense' THEN
      UPDATE public.sr_savings_goals SET current_amount = GREATEST(0, current_amount - v_old.amount) WHERE id = v_old.goal_id;
    ELSIF v_old.tx_type = 'income' THEN
      UPDATE public.sr_savings_goals SET current_amount = current_amount + v_old.amount WHERE id = v_old.goal_id;
    END IF;
  END IF;

  DELETE FROM public.sr_transactions WHERE id = p_tx_id;
  RETURN jsonb_build_object('success', true);
END;
$$;

-- D. Quick Reconcile / Penyesuaian Saldo Dompet
CREATE OR REPLACE FUNCTION public.sr_reconcile_wallet_balance(
  p_wallet_id UUID,
  p_actual_balance NUMERIC,
  p_record_as_tx BOOLEAN DEFAULT TRUE,
  p_tx_date DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_wallet RECORD;
  v_diff NUMERIC(14,2);
  v_cat_id UUID;
BEGIN
  SELECT * INTO v_wallet FROM public.sr_wallets WHERE id = p_wallet_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Dompet tidak ditemukan.'; END IF;

  v_diff := p_actual_balance - v_wallet.balance;
  IF v_diff = 0 THEN
    RETURN jsonb_build_object('success', true, 'diff', 0);
  END IF;

  IF p_record_as_tx THEN
    IF v_diff > 0 THEN
      SELECT id INTO v_cat_id FROM public.sr_budget_categories WHERE tx_type = 'income' LIMIT 1;
      PERFORM public.sr_record_family_transaction(
        'income', 'Penyesuaian Saldo (' || v_wallet.name || ')', v_diff,
        v_cat_id, p_wallet_id, NULL, 'Bersama', 'Pemasukan', p_tx_date, 'Koreksi selisih saldo aktual'
      );
    ELSE
      SELECT id INTO v_cat_id FROM public.sr_budget_categories WHERE tx_type = 'expense' ORDER BY sort_order DESC LIMIT 1;
      PERFORM public.sr_record_family_transaction(
        'expense', 'Penyesuaian / Admin (' || v_wallet.name || ')', ABS(v_diff),
        v_cat_id, p_wallet_id, NULL, 'Bersama', 'Rutin', p_tx_date, 'Koreksi selisih saldo aktual'
      );
    END IF;
  ELSE
    UPDATE public.sr_wallets SET balance = p_actual_balance WHERE id = p_wallet_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'diff', v_diff);
END;
$$;

-- E. Generate Tagihan Siklus Bulanan (Mendukung Tanggal Gajian Kustom & Clamping Tgl 29-31)
CREATE OR REPLACE FUNCTION public.sr_generate_cycle_bills(
  p_cycle_key TEXT,
  p_start_date DATE,
  p_end_date DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_tpl RECORD;
  v_d DATE;
  v_chosen_date DATE;
  v_last_day INTEGER;
  v_inserted INTEGER := 0;
BEGIN
  FOR v_tpl IN SELECT * FROM public.sr_bill_templates WHERE is_active = TRUE
  LOOP
    v_chosen_date := NULL;
    v_d := p_start_date;

    WHILE v_d <= p_end_date LOOP
      v_last_day := EXTRACT(DAY FROM (date_trunc('month', v_d) + INTERVAL '1 month - 1 day'))::INTEGER;
      IF EXTRACT(DAY FROM v_d)::INTEGER = LEAST(v_tpl.due_day, v_last_day) THEN
        v_chosen_date := v_d;
        EXIT;
      END IF;
      v_d := v_d + 1;
    END LOOP;

    IF v_chosen_date IS NULL THEN
      v_chosen_date := p_end_date;
    END IF;

    INSERT INTO public.sr_monthly_bills (
      template_id, billing_cycle, title, category_id, wallet_id, due_date, amount, status, notes
    )
    VALUES (
      v_tpl.id, p_cycle_key, v_tpl.title, v_tpl.category_id, v_tpl.default_wallet_id,
      v_chosen_date, v_tpl.default_amount, 'unpaid', v_tpl.notes
    )
    ON CONFLICT (template_id, billing_cycle) WHERE template_id IS NOT NULL DO NOTHING;

    IF FOUND THEN
      v_inserted := v_inserted + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'inserted', v_inserted);
END;
$$;

-- F. Bayar Tagihan Bulanan 1-Klik (Nominal & Tanggal Fleksibel)
CREATE OR REPLACE FUNCTION public.sr_pay_monthly_bill(
  p_bill_id UUID,
  p_wallet_id UUID,
  p_actual_amount NUMERIC,
  p_paid_date DATE DEFAULT CURRENT_DATE,
  p_member_label TEXT DEFAULT 'Bersama'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_bill RECORD;
  v_tx_res JSONB;
  v_tx_id UUID;
BEGIN
  SELECT * INTO v_bill FROM public.sr_monthly_bills WHERE id = p_bill_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tagihan tidak ditemukan.'; END IF;
  IF v_bill.status = 'paid' THEN RAISE EXCEPTION 'Tagihan ini sudah berstatus lunas.'; END IF;

  v_tx_res := public.sr_record_family_transaction(
    'expense',
    'Bayar Tagihan: ' || v_bill.title,
    p_actual_amount,
    v_bill.category_id,
    p_wallet_id,
    NULL,
    p_member_label,
    'Rutin',
    COALESCE(p_paid_date, CURRENT_DATE),
    COALESCE(v_bill.notes, ''),
    p_bill_id,
    NULL
  );

  v_tx_id := (v_tx_res->>'id')::UUID;

  UPDATE public.sr_monthly_bills
  SET status = 'paid',
      amount = p_actual_amount,
      wallet_id = p_wallet_id,
      paid_date = COALESCE(p_paid_date, CURRENT_DATE),
      transaction_id = v_tx_id
  WHERE id = p_bill_id;

  RETURN jsonb_build_object('success', true, 'transaction_id', v_tx_id);
END;
$$;

-- G. Batalkan Status Lunas Tagihan (Unpay)
CREATE OR REPLACE FUNCTION public.sr_unpay_monthly_bill(p_bill_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_bill RECORD;
BEGIN
  SELECT * INTO v_bill FROM public.sr_monthly_bills WHERE id = p_bill_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tagihan tidak ditemukan.'; END IF;

  IF v_bill.transaction_id IS NOT NULL THEN
    PERFORM public.sr_delete_family_transaction(v_bill.transaction_id);
  ELSE
    UPDATE public.sr_monthly_bills SET status = 'unpaid', paid_date = NULL WHERE id = p_bill_id;
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- H. Setor atau Tarik Target Tabungan Keluarga (2 Arah)
CREATE OR REPLACE FUNCTION public.sr_adjust_savings_goal(
  p_goal_id UUID,
  p_wallet_id UUID,
  p_direction TEXT, -- 'deposit' atau 'withdraw'
  p_amount NUMERIC,
  p_tx_date DATE DEFAULT CURRENT_DATE,
  p_notes TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_goal RECORD;
  v_cat_id UUID;
BEGIN
  SELECT * INTO v_goal FROM public.sr_savings_goals WHERE id = p_goal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Target tabungan tidak ditemukan.'; END IF;
  IF COALESCE(p_amount, 0) <= 0 THEN RAISE EXCEPTION 'Nominal harus lebih dari 0.'; END IF;

  IF p_direction = 'deposit' THEN
    SELECT id INTO v_cat_id FROM public.sr_budget_categories WHERE name ILIKE '%Tabungan%' AND tx_type = 'expense' LIMIT 1;
    UPDATE public.sr_savings_goals SET current_amount = current_amount + p_amount WHERE id = p_goal_id;
    PERFORM public.sr_record_family_transaction(
      'expense', 'Setor Tabungan: ' || v_goal.title, p_amount,
      v_cat_id, p_wallet_id, NULL, 'Bersama', 'Tabungan', p_tx_date, p_notes, NULL, p_goal_id
    );
  ELSIF p_direction = 'withdraw' THEN
    IF v_goal.current_amount < p_amount THEN
      RAISE EXCEPTION 'Saldo terkumpul di target ini tidak mencukupi.';
    END IF;
    SELECT id INTO v_cat_id FROM public.sr_budget_categories WHERE tx_type = 'income' LIMIT 1;
    UPDATE public.sr_savings_goals SET current_amount = current_amount - p_amount WHERE id = p_goal_id;
    PERFORM public.sr_record_family_transaction(
      'income', 'Tarik Tabungan: ' || v_goal.title, p_amount,
      v_cat_id, p_wallet_id, NULL, 'Bersama', 'Pemasukan', p_tx_date, p_notes, NULL, p_goal_id
    );
  ELSE
    RAISE EXCEPTION 'Arah mutasi tabungan tidak valid.';
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- ============================================================================
-- ROW LEVEL SECURITY & GRANT
-- ============================================================================
ALTER TABLE public.sr_family_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sr_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sr_budget_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sr_bill_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sr_monthly_bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sr_savings_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sr_transactions ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'sr_family_settings', 'sr_wallets', 'sr_budget_categories',
    'sr_bill_templates', 'sr_monthly_bills', 'sr_savings_goals', 'sr_transactions'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "allow_all_%s" ON public.%I;', t, t);
    EXECUTE format('CREATE POLICY "allow_all_%s" ON public.%I FOR ALL USING (true) WITH CHECK (true);', t, t);
  END LOOP;
END $$;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated;

-- ============================================================================
-- SEED DATA DEMO REALISTIS (KELUARGA MUDA INDONESIA)
-- ============================================================================
INSERT INTO public.sr_family_settings (id, family_name, cycle_start_day, savings_target_pct, member_labels, pin_enabled, privacy_pin)
VALUES (1, 'Keluarga Syahrul & Aulia', 1, 20, '["Suami", "Istri", "Bersama"]'::JSONB, FALSE, '1234')
ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE
  v_w_bank UUID;
  v_w_cash UUID;
  v_w_ewallet UUID;
  v_w_save UUID;
  v_c_dapur UUID;
  v_c_anak UUID;
  v_c_tagihan UUID;
  v_c_trans UUID;
  v_c_jajan UUID;
  v_c_tabungan UUID;
  v_c_gaji UUID;
  v_c_bonus UUID;
  v_cycle TEXT;
BEGIN
  IF (SELECT COUNT(*) FROM public.sr_wallets) = 0 THEN
    INSERT INTO public.sr_wallets (name, wallet_type, balance, sort_order) VALUES
      ('Rekening Utama Mandiri', 'Bank', 6450000, 1) RETURNING id INTO v_w_bank;
    INSERT INTO public.sr_wallets (name, wallet_type, balance, sort_order) VALUES
      ('Dompet Tunai Harian', 'Tunai', 680000, 2) RETURNING id INTO v_w_cash;
    INSERT INTO public.sr_wallets (name, wallet_type, balance, sort_order) VALUES
      ('Livin / QRIS Harian', 'E-Wallet', 920000, 3) RETURNING id INTO v_w_ewallet;
    INSERT INTO public.sr_wallets (name, wallet_type, balance, sort_order) VALUES
      ('Tabungan Dana Darurat', 'Tabungan', 12500000, 4) RETURNING id INTO v_w_save;

    INSERT INTO public.sr_budget_categories (name, tx_type, icon_key, monthly_limit, sort_order) VALUES
      ('Dapur & Sembako', 'expense', 'shopping-bag', 2200000, 1) RETURNING id INTO v_c_dapur;
    INSERT INTO public.sr_budget_categories (name, tx_type, icon_key, monthly_limit, sort_order) VALUES
      ('Kebutuhan Anak', 'expense', 'heart', 1250000, 2) RETURNING id INTO v_c_anak;
    INSERT INTO public.sr_budget_categories (name, tx_type, icon_key, monthly_limit, sort_order) VALUES
      ('Tagihan & Utilitas', 'expense', 'zap', 1450000, 3) RETURNING id INTO v_c_tagihan;
    INSERT INTO public.sr_budget_categories (name, tx_type, icon_key, monthly_limit, sort_order) VALUES
      ('Transport & BBM', 'expense', 'truck', 650000, 4) RETURNING id INTO v_c_trans;
    INSERT INTO public.sr_budget_categories (name, tx_type, icon_key, monthly_limit, sort_order) VALUES
      ('Makan Luar & Kopi', 'expense', 'coffee', 600000, 5) RETURNING id INTO v_c_jajan;
    INSERT INTO public.sr_budget_categories (name, tx_type, icon_key, monthly_limit, sort_order) VALUES
      ('Alokasi Tabungan', 'expense', 'shield', 1800000, 6) RETURNING id INTO v_c_tabungan;
    INSERT INTO public.sr_budget_categories (name, tx_type, icon_key, monthly_limit, sort_order) VALUES
      ('Gaji Bulanan', 'income', 'briefcase', 0, 7) RETURNING id INTO v_c_gaji;
    INSERT INTO public.sr_budget_categories (name, tx_type, icon_key, monthly_limit, sort_order) VALUES
      ('Lembur & Tambahan', 'income', 'trending-up', 0, 8) RETURNING id INTO v_c_bonus;

    INSERT INTO public.sr_bill_templates (title, category_id, default_wallet_id, default_amount, due_day, notes) VALUES
      ('Internet Rumah & Wi-Fi', v_c_tagihan, v_w_bank, 365000, 5, 'Tagihan tetap tiap tanggal 5'),
      ('Token Listrik & PLN', v_c_tagihan, v_w_ewallet, 350000, 10, 'Token bulanan rumah'),
      ('Air Bersih PDAM', v_c_tagihan, v_w_ewallet, 115000, 15, 'Cek meteran sebelum bayar'),
      ('BPJS Kesehatan Keluarga', v_c_tagihan, v_w_bank, 250000, 18, 'Autodebet / VA bulanan'),
      ('Stok Popok & Perlengkapan Bayi', v_c_anak, v_w_ewallet, 420000, 20, 'Belanja bulanan Calestia');

    INSERT INTO public.sr_savings_goals (title, target_amount, current_amount, target_date, notes) VALUES
      ('Dana Darurat 6 Bulan', 25000000, 12500000, (CURRENT_DATE + INTERVAL '8 months')::DATE, 'Prioritas ketahanan keluarga'),
      ('Tabungan Pendidikan Anak', 15000000, 3400000, (CURRENT_DATE + INTERVAL '18 months')::DATE, 'Dana masuk PAUD / TK'),
      ('Servis & Pajak Kendaraan Tahunan', 2500000, 1450000, (CURRENT_DATE + INTERVAL '4 months')::DATE, 'STNK, oli, dan ban');

    v_cycle := to_char(CURRENT_DATE, 'YYYY-MM');
    PERFORM public.sr_generate_cycle_bills(
      v_cycle,
      date_trunc('month', CURRENT_DATE)::DATE,
      (date_trunc('month', CURRENT_DATE) + INTERVAL '1 month - 1 day')::DATE
    );

    -- Catat transaksi realistis bulan berjalan
    INSERT INTO public.sr_transactions (tx_type, title, amount, category_id, wallet_id, member_label, need_type, tx_date, notes) VALUES
      ('income', 'Gaji Pokok Bulanan', 8500000, v_c_gaji, v_w_bank, 'Suami', 'Pemasukan', date_trunc('month', CURRENT_DATE)::DATE, 'Transfer payroll'),
      ('income', 'Insentif Lembur & Proyek', 1350000, v_c_bonus, v_w_bank, 'Suami', 'Pemasukan', (date_trunc('month', CURRENT_DATE) + INTERVAL '3 days')::DATE, 'Tambahan bulan ini'),
      ('expense', 'Belanja Mingguan Sayur, Ayam & Beras', 485000, v_c_dapur, v_w_ewallet, 'Istri', 'Pokok', (date_trunc('month', CURRENT_DATE) + INTERVAL '2 days')::DATE, 'Pasar & minimarket'),
      ('expense', 'Isi BBM Pertamax Motor & Mobil', 210000, v_c_trans, v_w_cash, 'Suami', 'Rutin', (date_trunc('month', CURRENT_DATE) + INTERVAL '4 days')::DATE, 'Full tank'),
      ('expense', 'Susu & Buah MPASI Calestia', 340000, v_c_anak, v_w_ewallet, 'Bersama', 'Pokok', (date_trunc('month', CURRENT_DATE) + INTERVAL '6 days')::DATE, 'Stok 2 minggu'),
      ('expense', 'Ngopi Sore & Roti Akhir Pekan', 95000, v_c_jajan, v_w_ewallet, 'Bersama', 'Keinginan', (date_trunc('month', CURRENT_DATE) + INTERVAL '8 days')::DATE, 'Quality time'),
      ('expense', 'Belanja Bahan Masak & Galon', 310000, v_c_dapur, v_w_cash, 'Istri', 'Pokok', CURRENT_DATE, 'Belanja harian');
  END IF;
END $$;
