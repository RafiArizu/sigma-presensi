# Instruksi AI Agent
File ini adalah instruksi untuk AI Agent


## Before You Start
- Baca PRD.md
- Baca DESIGN.md
- Read ARCHITECTURE.md
- Periksa Komponen yang tersedia sebelum membuat yang baru

## General Rules
- Guanakan TypeScript
- Gunakan kembali komponen yang sudah ada
- Tetapkan components modular
- Ikuti struktur folder yang sudah ada
- Tanya sebelum membuat perubahan arsitektr
- Ask before making major architectural changes

## Security
- Jangan pernah memperlihatkan API Keys
- Never expose API keys
- Tetapkan secrets di environment variables
- Validasi user input
- Verifikasi otorisasi server-side

## Commands
npm install
npm run dev
npm run build
npm run lint
npm run test
npm run db:migrate (untuk menjalankan migrasi)