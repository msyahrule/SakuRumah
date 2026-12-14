# SakuRumah — Shared Supabase Edition (Gabung 1 Proyek dengan Kasir-pos)

Versi ini menggunakan prefix **`sr_`** pada seluruh tabel (`sr_wallets`, `sr_transactions`, `sr_monthly_bills`, dll.) dan fungsi RPC (`sr_record_family_transaction`, dll.) sehingga dapat dijalankan bersama **Kasir-pos** di dalam **1 proyek Supabase yang sama** tanpa bentrok nama tabel maupun data.

## Cara Setup (2 Langkah)
1. Buka **SQL Editor** pada proyek Supabase Anda yang sama dengan `Kasir-pos` (`ctaxylzpwvmqqvikcowj`), lalu jalankan seluruh isi `schema.sql` dari folder ini.
2. Buka `index.html` dengan Live Server atau deploy langsung ke GitHub/Vercel — `config.js` sudah terisi kredensial proyek Supabase Anda.
