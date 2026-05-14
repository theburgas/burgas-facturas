# Burgas Facturas

Aplicacion mobile-first para cargar facturas de proveedores en Google Sheets a partir de una foto o imagen.

## Que Resuelve

- Un empleado saca una foto o sube una imagen de una factura.
- Gemini extrae proveedor, CUIT, numero, fecha, total e items.
- La app muestra los datos en un formulario editable para revision.
- Al confirmar, se guarda la factura, sus items, la imagen original y se actualiza la pestana de stock elegida.

## Arquitectura

```text
Celular / navegador
  -> Web App de Google Apps Script
  -> Gemini API
  -> Google Sheets
  -> Google Drive
```

El frontend esta en `index.html` y el backend/proxy esta en `apps-script.gs`.

La app debe abrirse desde la URL `/exec` publicada por Apps Script. No se recomienda usar `localhost` para el flujo real porque Google Apps Script no habilita CORS para ese uso.

## Archivos Principales

- `index.html`: UI mobile para sacar foto, subir imagen, revisar datos y guardar.
- `apps-script.gs`: backend de Apps Script; llama a Gemini, guarda en Sheets/Drive y actualiza stock.
- `CONFIGURACION_CLIENTE.md`: guia paso a paso para configurar la app en la planilla real del cliente.
- `AGENTS.md`: notas tecnicas para futuras sesiones de OpenCode.

## Google Sheets

La planilla del cliente debe tener pestanas de stock cuyo nombre empiece con `STOCK`, por ejemplo:

```text
STOCK LUNES 4
STOCK JUEVES 7
STOCK jueves 14
```

Cada pestana de stock debe respetar esta estructura:

```text
Fila 3: encabezados
Columna B: PRODUCTO
Columna E: CANTIDAD ACTUAL
Columna H: PRECIO UNIT.
```

Para crear un nuevo dia, duplicar una pestana/template existente. No crear pestanas vacias: la app no crea productos nuevos automaticamente.

## Hojas Internas

La app crea y mantiene estas hojas para base de datos y auditoria:

```text
Facturas
ItemsFactura
Proveedores
Logs
```

Despues de guardar, el script las oculta para que el cliente trabaje principalmente con las pestanas de stock.

## Configuracion Rapida

1. Abrir la Google Sheet original del cliente.
2. Ir a `Extensiones -> Apps Script`.
3. Pegar `apps-script.gs` en `Code.gs`.
4. Crear un archivo HTML llamado exactamente `index`.
5. Pegar el contenido de `index.html` en ese archivo HTML.
6. Configurar `Script Properties`:

```text
GEMINI_API_KEY=tu_api_key_de_gemini
SPREADSHEET_ID=id_de_la_sheet_original
```

Opcional:

```text
DRIVE_FOLDER_ID=id_de_la_carpeta_de_drive
GEMINI_MODEL=gemini-2.5-flash
GEMINI_FALLBACK_MODELS=gemini-2.0-flash,gemini-1.5-flash
```

7. Publicar como Web App:

```text
Deploy -> New deployment -> Web app
Execute as: Me
Who has access: Anyone
```

8. Abrir la URL generada que termina en `/exec`.

Para la guia completa, ver `CONFIGURACION_CLIENTE.md`.

## Uso Diario

1. Abrir la URL `/exec` desde el celular.
2. Tocar `Sacar foto` o `Subir imagen`.
3. Tocar `Extraer datos`.
4. Revisar y corregir los datos extraidos.
5. Elegir la pestana de stock del dia.
6. Tocar `Guardar en base`.
7. Verificar el mensaje final de stock actualizado.

## Notas Operativas

- La cantidad de cada producto es obligatoria antes de guardar.
- Si la pestana de stock esta vacia, el guardado se bloquea.
- Si ningun producto de la factura existe en la pestana de stock elegida, el guardado se bloquea.
- Si Gemini esta saturado, el script reintenta y usa modelos fallback.
- La API key de Gemini nunca debe ir en `index.html`; va en `Script Properties`.

## Desarrollo Local

No hay build, package manager ni test runner.

Para visualizar el HTML localmente:

```bash
python3 -m http.server 8000
```

Pero el flujo real debe probarse desde Apps Script (`/exec`) para evitar problemas de CORS.
