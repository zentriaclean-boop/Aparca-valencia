// Configuración. Si SUPABASE_URL y SUPABASE_ANON_KEY están vacíos, los avisos
// de "dejo sitio" se guardan solo en este dispositivo (modo prueba).
// La anon key de Supabase es pública por diseño; la seguridad va en las políticas RLS.
window.APP_CONFIG = {
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: "",
  REPORT_TTL_MIN: 10,      // minutos que dura un aviso de sitio libre
  RADIUS_M: 300,           // radio de análisis alrededor del destino
  ARRIVE_M: 250            // distancia a la que se considera que has llegado
};
