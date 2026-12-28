CREATE TABLE consultas (
  id INTEGER PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,          -- identifica la consulta en el link que recibe la persona
  creada TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  tipo TEXT NOT NULL,
  nombre TEXT NOT NULL,
  whatsapp TEXT NOT NULL,              -- 549 + característica + número
  email TEXT,
  con_google INTEGER NOT NULL DEFAULT 0,
  detalle TEXT NOT NULL DEFAULT '',
  aporte INTEGER, anios INTEGER, tasa INTEGER,
  consentimiento TEXT NOT NULL,        -- versión del texto que aceptó
  solicitud TEXT,                      -- JSON con los datos para contratar
  solicitada TEXT,
  estado TEXT NOT NULL DEFAULT 'nueva' CHECK (estado IN ('nueva', 'contactada', 'contratada', 'descartada')),
  envio TEXT NOT NULL DEFAULT 'manual' -- manual | pendiente | enviado | error
);
CREATE INDEX consultas_creada ON consultas (creada DESC);
