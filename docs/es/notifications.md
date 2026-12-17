# Notificaciones por correo (Resend)

Restobase incluye soporte opcional para alertas operativas por correo electrónico usando [Resend](https://resend.com). El envío de correos es completamente opcional: si no defines las variables de entorno de Resend, Restobase funciona con normalidad sin intentar enviar correos.

No hay ningún dominio quemado en la aplicación. Tanto el remitente como los enlaces al panel se toman dinámicamente de tu propia configuración.

## 1. Verifica tu dominio en Resend

1. Entra a tu panel de Resend y abre la sección **Domains**.
2. Agrega el dominio o subdominio desde el que quieres enviar (por ejemplo, `notify.tudominio.com` o `tudominio.com`).
3. Configura en tu proveedor DNS los registros que indica Resend (SPF, DKIM y opcionalmente DMARC).
4. Espera a que el dominio aparezca como **Verified**.
5. Ve a **API Keys** y crea una clave con permiso **Sending access** restringida a tu dominio verificado.

## 2. Configura las variables de entorno

Agrega estas variables en tu servicio API (`.env`, Docker Compose o Railway):

```bash
RESEND_API_KEY=re_xxxxxxxxxxxxxxxxxxxxxxxxx
RESEND_FROM="Restobase <notifications@tudominio.com>"
# Opcional: URL pública de tu instancia de Restobase para los enlaces dentro de los correos.
# Si se omite, Restobase usa BETTER_AUTH_URL por defecto.
APP_URL=https://tu-instancia-restobase.example.com
```

### Reglas de formato para `RESEND_FROM`

- Formatos válidos: `notifications@tudominio.com` o `Restobase <notifications@tudominio.com>` (se valida al arrancar la API).
- **El dominio después del `@` debe coincidir exactamente con el dominio o subdominio que verificaste en Resend:**
  - Si verificaste el dominio raíz `tudominio.com`, usa `Restobase <notifications@tudominio.com>` (o `alerts@`, `no-reply@`, etc.).
  - Si verificaste un subdominio dedicado como `notify.tudominio.com`, **debes** enviar desde ese subdominio (`Restobase <notifications@notify.tudominio.com>`); de lo contrario, Resend rechazará el envío.
- En archivos `.env`, envuelve el valor entre comillas si usas el formato `Nombre <correo>` para conservar el espacio (en paneles como Railway, escribe `Restobase <notifications@tudominio.com>` sin comillas adicionales).

Reinicia el servicio API después de guardar las variables.

## 3. Configura las reglas desde la interfaz

1. Inicia sesión como administrador y abre **Configuración** desde el menú de usuario en la parte inferior izquierda del sidebar.
2. Entra a la pestaña **Notificaciones**.
3. Verifica que el estado muestre **Conectado**.
4. Usa **Enviar prueba** para confirmar que tu API key y dominio entregan correos correctamente.
5. Ajusta tus reglas:
   - **Activar notificaciones por correo**: interruptor general para alertas automáticas.
   - **Notificar a todos los administradores activos**: incluye automáticamente a todas las cuentas activas con rol `admin`.
   - **Destinatarios adicionales**: correos extra opcionales (por ejemplo, una lista de operaciones).
   - **Reglas de alerta**:
     - **Fallo de respaldo** (activo por defecto): alerta cuando un respaldo programado o manual falla tras agotar sus reintentos. La misma regla envía `backup.degraded` cuando un respaldo a almacenamiento Local se completa con copias faltantes, indicando la ruta que falló.
     - **Fallo de restauración** (activo por defecto): alerta cuando una restauración termina con error.
     - **Restauración completada** (inactivo por defecto): confirma cuando una restauración finaliza correctamente.
     - **Fallo en limpieza de retención** (activo por defecto): alerta cuando la poda automática de respaldos falla.
     - **Eventos de auditoría críticos** (inactivo por defecto): alerta ante eventos de seguridad de severidad alta.

## Notas de arquitectura

- Los correos se encolan de forma asíncrona en una cola dedicada de BullMQ (`notifications`) con 3 reintentos y backoff exponencial, de modo que un fallo en Resend nunca bloquea ni hace fallar respaldos, restauraciones o tareas de retención.
- Las plantillas se adaptan automáticamente a clientes de correo en modo claro y oscuro (`prefers-color-scheme: dark`) e incluyen versión en texto plano.
