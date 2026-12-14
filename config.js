// Configuración. Si SUPABASE_URL y SUPABASE_ANON_KEY están vacíos, los avisos
// de "dejo sitio" se guardan solo en este dispositivo (modo prueba).
// La anon key de Supabase es pública por diseño; la seguridad va en las políticas RLS.
window.APP_CONFIG = {
  SUPABASE_URL: "https://pnvrzljxssdrhorvheyk.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBudnJ6bGp4c3NkcmhvcnZoZXlrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4OTA3OTMsImV4cCI6MjExMjQ2Njc5M30.pVCWkg3ehOkgDnx8wt7pGnil9uacUNkE-5TDauPAJF4",
  VAPID_PUBLIC_KEY: "BHbbxLz1ouVpT58LBLtUYwurCQCMf-e6Aze86gvxt5AN7Mm1VxiB5HUuDmOO9SREzdcPtHY6EmuQE3xHbIjgnJc", // clave pública de notificaciones
  REPORT_TTL_MIN: 10,      // minutos que dura un aviso de sitio libre
  RADIUS_M: 300,           // radio de análisis alrededor del destino
  ARRIVE_M: 250            // distancia a la que se considera que has llegado
};
