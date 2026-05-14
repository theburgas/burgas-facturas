# Configuracion de Escaner de Facturas

Este documento explica como configurar la aplicacion para que cualquier empleado pueda sacar una foto de una factura desde el celular, extraer los datos con Gemini y guardarlos en Google Sheets.

## Que Hace La Aplicacion

La aplicacion permite:

- Sacar o subir una foto de una factura desde el celular.
- Leer la factura automaticamente con Gemini.
- Mostrar los datos detectados para revisar y corregir.
- Guardar la factura en Google Sheets.
- Guardar la imagen original en Google Drive.
- Actualizar automaticamente una hoja de proveedores.

El empleado no carga toda la factura manualmente: solo revisa los datos extraidos antes de guardar.

## Requisitos

Necesitas:

- Una cuenta de Google.
- Un Google Sheet para guardar la informacion.
- Acceso a Google Apps Script.
- Una API key de Gemini desde Google AI Studio.
- El archivo `index.html` de la aplicacion.
- El archivo `apps-script.gs` con el codigo del backend.

## Paso 1: Preparar La Planilla Original Del Cliente

1. Abrir la planilla original del cliente en Google Drive.
2. Si todavia es un archivo `.xlsx`, abrirlo con Google Sheets y convertirlo:

```text
Archivo -> Guardar como Hojas de calculo de Google
```

3. Confirmar que la planilla convertida sea la que se va a usar en produccion.
4. Copiar el ID de la URL de la planilla para configurar `SPREADSHEET_ID`.

Ejemplo de URL:

```text
https://docs.google.com/spreadsheets/d/1ABCDEF123456789/edit
```

El ID es:

```text
1ABCDEF123456789
```

No hace falta crear las hojas internas manualmente. El sistema las crea automaticamente cuando se guarda la primera factura.

La planilla debe tener pestanas de stock que empiecen con `STOCK`, por ejemplo:

```text
STOCK LUNES 4
STOCK JUEVES 7
STOCK DOMINGO 10
```

La aplicacion detecta automaticamente esas pestanas y las muestra en un selector antes de guardar cada factura.

Para crear un nuevo dia de stock, no crear una pestana vacia. Duplicar una pestana/template existente y renombrarla, por ejemplo:

```text
STOCK jueves 14
```

La app trabaja con productos existentes en el template. Por ahora no crea productos nuevos automaticamente. Si la pestana elegida esta vacia o ningun producto de la factura existe en columna B, el guardado se bloquea antes de crear registros internos.

Las hojas que se van a crear son:

- `Facturas`
- `ItemsFactura`
- `Proveedores`
- `Logs`

## Paso 2: Crear El Apps Script

1. Abrir el Google Sheet.
2. Ir a:

```text
Extensiones -> Apps Script
```

3. Borrar cualquier codigo inicial que aparezca en `Code.gs`.
4. Pegar en `Code.gs` el contenido completo del archivo:

```text
apps-script.gs
```

5. Crear un archivo HTML en Apps Script:

```text
+ -> HTML
```

6. Ponerle este nombre exacto:

```text
index
```

7. Pegar dentro de ese archivo HTML el contenido completo de:

```text
index.html
```

8. Guardar el proyecto.

## Paso 3: Crear La API Key De Gemini

1. Entrar a Google AI Studio:

```text
https://aistudio.google.com/app/apikey
```

2. Crear una API key nueva.
3. Copiar la API key.

Importante: no pegar esta clave en el archivo `index.html`. La clave va solamente en Google Apps Script.

## Paso 4: Configurar Las Propiedades Del Script

En Google Apps Script:

1. Ir a `Project Settings`.
2. Buscar la seccion `Script Properties`.
3. Agregar esta propiedad obligatoria:

```text
GEMINI_API_KEY=pegar_aca_la_api_key_de_gemini
```

Propiedades opcionales:

```text
DRIVE_FOLDER_ID=id_de_la_carpeta_de_drive
```

Usar `DRIVE_FOLDER_ID` si se quiere guardar las fotos de facturas en una carpeta especifica de Google Drive.

Si no se configura, el sistema crea automaticamente una carpeta llamada:

```text
Facturas Burgas
```

Tambien se puede configurar:

```text
SPREADSHEET_ID=id_de_la_planilla
```

Para la planilla original del cliente, se recomienda configurarlo siempre. Asi no hay dudas sobre que Google Sheet modifica la app.

Tambien se puede elegir el modelo principal de Gemini y sus modelos de respaldo:

```text
GEMINI_MODEL=gemini-2.5-flash
GEMINI_FALLBACK_MODELS=gemini-2.0-flash,gemini-1.5-flash
```

Si Gemini responde `503 UNAVAILABLE` por alta demanda, el sistema reintenta automaticamente y despues prueba los modelos de respaldo. Normalmente no hace falta configurar estas propiedades porque ya hay valores por defecto en el codigo.

No hace falta configurar una propiedad para elegir el dia de stock. La app lista automaticamente las pestanas cuyo nombre empiece con `STOCK`.

Si se quiere dejar una hoja por defecto cuando la app no envie seleccion, se puede configurar opcionalmente:

```text
STOCK_SHEET_NAME=STOCK LUNES 4
```

Para uso normal, conviene no depender de esta propiedad y elegir la pestana desde la app.

El sistema espera esta estructura en cada pestana de stock:

- Fila 3: encabezados.
- Columna B: `PRODUCTO`.
- Columna E: `CANTIDAD ACTUAL`.
- Columna H: `PRECIO UNIT.`.

Cuando se guarda una factura, el empleado elige la pestana de stock. El sistema busca cada producto extraido en la columna B y suma la cantidad comprada en la columna E de esa pestana.

Ejemplo: si la factura trae `Aros de cebolla` con cantidad `2`, y en la hoja de stock ya existe `Aros de cebolla`, se suma `2` a `CANTIDAD ACTUAL`.

Si un producto no existe en la hoja de stock, no se crea automaticamente. Para cargar un nuevo producto, primero agregarlo al template de stock o duplicar un template que ya lo tenga.

## Paso 5: Publicar El Apps Script

En Google Apps Script:

1. Ir a:

```text
Deploy -> New deployment
```

2. Elegir tipo:

```text
Web app
```

3. Configurar:

```text
Execute as: Me
Who has access: Anyone
```

4. Crear el deploy.
5. Aceptar los permisos que pida Google.
6. Copiar la URL generada. Debe terminar en:

```text
/exec
```

Esa URL es la aplicacion. Abrila directamente desde el navegador o desde el celular.

## Paso 6: Configurar La Aplicacion Web

Si vas a usar la aplicacion desde la URL del Apps Script, no hace falta cambiar `APPS_SCRIPT_URL` para evitar CORS, porque la app usa `google.script.run` internamente.

La linea existe solo como respaldo para pruebas locales:

```js
const APPS_SCRIPT_URL = '...';
```

Si igual queres probar el `index.html` local con `fetch`, reemplazar el valor por la URL del Apps Script publicada en el paso anterior. Este modo puede fallar por CORS o permisos de Google, por eso para el cliente se recomienda abrir directamente la URL `/exec` del Apps Script.

Ejemplo:

```js
const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/XXXXXXXXXXXX/exec';
```

Guardar el archivo si se cambia esa URL.

## Paso 7: Probar Desde Una Computadora

Abrir directamente la URL del Web App que termina en `/exec`:

```text
https://script.google.com/macros/s/XXXXXXXXXXXX/exec
```

No probar desde `http://localhost`, `http://0.0.0.0` ni un servidor local para el flujo real. Google Apps Script no agrega headers CORS para ese uso y puede aparecer este error:

```text
Failed to fetch
No 'Access-Control-Allow-Origin' header
```

Probar el flujo completo:

1. Sacar una foto o subir una imagen de factura.
2. Tocar `Extraer datos`.
3. Revisar y corregir los campos.
4. Elegir la pestana de stock correspondiente, por ejemplo `STOCK LUNES 4`.
5. Tocar `Guardar en base`.
6. Verificar que se hayan creado filas en Google Sheets.
7. Verificar que la imagen se haya guardado en Drive.
8. Verificar que la columna E de la pestana de stock elegida haya sumado las cantidades de los productos encontrados.

## Paso 8: Probar Desde Un Celular

Abrir desde el celular la misma URL del Web App que termina en `/exec`.

Ejemplo:

```text
https://script.google.com/macros/s/XXXXXXXXXXXX/exec
```

No hace falta que el celular este en la misma red WiFi que la computadora, porque la app queda servida por Google Apps Script.

Desde el celular se muestran dos opciones:

- `Sacar foto`: abre la camara del celular.
- `Subir imagen`: permite elegir una imagen ya guardada en galeria/archivos.

## Paso 9: Publicar Cambios Nuevos

Cada vez que se cambie `apps-script.gs` o el archivo HTML `index`, hay que publicar una nueva version:

```text
Deploy -> Manage deployments -> Edit -> Version -> New version -> Deploy
```

Si no se publica una nueva version, Google sigue sirviendo el codigo viejo.

## Uso Diario

El empleado debe hacer esto:

1. Abrir la aplicacion desde el celular.
2. Tocar `Sacar foto` o `Subir imagen`.
3. Tocar `Extraer datos`.
4. Revisar proveedor, CUIT, numero de factura, fecha, total y productos.
5. Corregir cualquier dato mal leido.
6. Elegir la pestana de stock del dia.
7. Tocar `Guardar en base`.

## Hojas Internas

La app usa estas hojas como base de datos y auditoria:

- `Facturas`
- `ItemsFactura`
- `Proveedores`
- `Logs`

Estas hojas se mantienen para trazabilidad y la app las oculta automaticamente despues de guardar, para que el cliente trabaje principalmente con las pestanas `STOCK`.

## Que Datos Se Guardan

En `Facturas` se guarda:

- ID de factura.
- Fecha de carga.
- Usuario, si Google lo informa.
- Proveedor.
- CUIT.
- Numero de factura.
- Fecha de factura.
- Condicion de venta.
- Total.
- Observaciones.
- Link a la imagen original.
- Estado.

En `ItemsFactura` se guarda:

- ID de factura.
- Producto.
- Unidad.
- Cantidad.
- Precio unitario.
- Subtotal.

En `Proveedores` se recalcula automaticamente:

- CUIT.
- Proveedor.
- Ultima compra.
- Cantidad de facturas.
- Total comprado.
- Fecha de actualizacion.

En `Logs` se guardan eventos y errores para diagnostico.

## Recomendaciones Para Sacar Fotos

- Sacar la foto con buena luz.
- Evitar sombras sobre la factura.
- Asegurarse de que se vea toda la factura.
- Evitar fotos movidas o borrosas.
- Si la factura tiene varias paginas, cargar una foto por vez o adaptar el flujo antes de usarlo en produccion.

## Seguridad

- La API key de Gemini no debe estar en `index.html`.
- La API key debe estar solamente en `Script Properties` de Google Apps Script.
- El Apps Script se ejecuta con la cuenta configurada en el deploy.
- Las imagenes quedan guardadas en Google Drive de esa cuenta.
- La planilla debe compartirse solo con las personas que necesiten ver o administrar los datos.

## Costos Y Cuotas

La aplicacion no necesita hosting propio.

Usa:

- Google Apps Script.
- Google Sheets.
- Google Drive.
- Gemini API.

Gemini puede tener cuotas gratuitas o costos segun el uso. Conviene revisar el consumo si se empiezan a cargar muchas facturas por dia.

## Problemas Frecuentes

### No Extrae Datos

Revisar:

- Que `GEMINI_API_KEY` este configurada en Script Properties.
- Que el deploy del Apps Script sea la version mas nueva.
- Que la URL de `APPS_SCRIPT_URL` termine en `/exec`.
- Que la imagen no este borrosa.

### Guarda Pero No Aparece En Sheets

Revisar:

- Que el Apps Script este vinculado a la planilla correcta.
- Si se usa `SPREADSHEET_ID`, verificar que el ID sea correcto.
- Ver la hoja `Logs` para encontrar errores.

### No Guarda La Imagen En Drive

Revisar:

- Que el deploy tenga permisos de Drive aceptados.
- Si se usa `DRIVE_FOLDER_ID`, verificar que la carpeta exista y que la cuenta tenga permisos.

### Cambie El Codigo Pero Sigue Igual

Cada cambio en Apps Script requiere publicar una nueva version:

```text
Deploy -> Manage deployments -> Edit -> New version -> Deploy
```

## Mantenimiento

Cuando aparezcan facturas que Gemini lea mal, guardar ejemplos reales y ajustar el prompt dentro de `apps-script.gs` en la funcion:

```text
invoicePrompt_()
```

Despues de cambiar el prompt, publicar una nueva version del Apps Script.
