// Projet Supabase : MY-dtf (rgvstogngayhbyvijrbd)
// Configuration d'une installation My DTF. Chaque atelier a ses propres valeurs :
// les fournir au build (fichier .env ou variables VITE_*), sans toucher au code.
const env = import.meta.env;
export const CONFIG = {
  supabaseUrl: env.VITE_SUPABASE_URL || 'https://rgvstogngayhbyvijrbd.supabase.co',
  supabaseAnonKey: env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJndnN0b2duZ2F5aGJ5dmlqcmJkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzNzc3MjIsImV4cCI6MjExMTk1MzcyMn0.TfiRtb6p1jmDd3AEan4_sFUj0yk8z9z0qRts8hH-6VE',
  appName: env.VITE_APP_NAME || 'debieb Graphic',
  adminUrl: env.VITE_ADMIN_URL || 'mydtf-admin.pages.dev',
  clientUrl: env.VITE_CLIENT_URL || 'mydtf.pages.dev',
  // Worker Cloudflare qui stocke les fichiers prêts à imprimer (R2).
  filesUrl: env.VITE_FILES_URL || 'https://mydtf-files.mydtf.workers.dev',
};
