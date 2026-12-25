# Runbook DevOps

> 🇬🇧 English version: [../en/devops-runbook.md](../en/devops-runbook.md)

Guía operativa para correr Restobase en producción. Cubre qué monitorear, qué backupear, cómo rotar, cómo responder a incidentes comunes. Inclinada hacia "hacé esto el día uno, te vas a agradecer el día noventa".

---

## 1. Checklist pre-producción

Antes de pasar a producción, confirmá:

### Infraestructura

- [ ] La API y Web de Restobase corren en una sola réplica cada una (multi-réplica rompe el scheduler — ver [scheduler-architecture.md](scheduler-architecture.md))
- [ ] La DB PostgreSQL de control es **dedicada** (no compartida con otras apps)
- [ ] La DB de control tiene backups automáticos configurados (Restobase NO se backupea a sí mismo)
- [ ] HTTPS está terminado delante del service web (Railway lo hace solo; para self-host, usar Caddy/nginx/Traefik)
- [ ] `CORS_ORIGIN` está seteado al dominio exacto del frontend (sin wildcards)
- [ ] `NODE_ENV=production` está seteado en el service de la API

### Secretos

- [ ] Las credenciales de cada conexión de almacenamiento R2/S3 son **dedicadas** para Restobase (no compartidas con otras apps)
- [ ] El bucket R2/S3 tiene **versionado habilitado** (defensa contra borrado accidental)
- [ ] Cada ruta de una conexión Local es un volumen montado en **todas** las réplicas de la API
- [ ] `BETTER_AUTH_SECRET` está en un secrets manager, no en `.env`
- [ ] No hay archivos `.env` commiteados (`git log --all --full-history -- '*.env'` debería estar vacío)

### Auth

- [ ] `BETTER_AUTH_SECRET` está seteado con al menos 32 bytes de entropía aleatoria
- [ ] `BETTER_AUTH_URL` coincide con el dominio público de la API (se usa para el dominio de cookie/CORS)
- [ ] El usuario admin seed existe (verificar vía `/api/auth/admin/users` o consulta a la tabla `user`)
- [ ] Al menos un usuario no-admin fue creado y puede loguearse exitosamente

### Aplicación

- [ ] La migration `InitialSchema` fue generada (ver [database-migrations.md](database-migrations.md))
- [ ] El endpoint `/health` devuelve 200 desde el entorno deployado
- [ ] Hay al menos una conexión registrada y testeada
- [ ] Se completó un ciclo end-to-end de backup → restore-a-DEV exitoso

---

## 2. Qué monitorear

### Alertas críticas (paginar a alguien ya)

| Métrica | Threshold | Por qué |
|---------|-----------|---------|
| Status de `/health` de la API | No-200 por > 2 min | Restobase está caído |
| Cantidad de conexiones de la DB de control | > 80% de `max_connections` | Leak de conexiones o issue de escala |
| Tasa de errores 4xx del almacenamiento (R2/S3) | Sostenida > 5 min | Credenciales revocadas, bucket mal configurado |
| Tasa de fallo de backup jobs | > 20% en la última hora | Patrón de fallas, no un caso aislado |

### Alertas de warning (acknowledge en pocas horas)

| Métrica | Threshold | Por qué |
|---------|-----------|---------|
| Duración de backup job | 2× el promedio rolling de 7 días | Crecimiento de DB, ralentización de red |
| Crecimiento del almacenamiento (bucket o rutas locales) | Spike repentino o aplanamiento repentino | Retención mal configurada o jobs atascados |
| `nextRunAt` de cronjob | Más de 1 hora en el pasado con `isActive: true` | El scheduler no está disparando |
| Volumen de audit log | Cambio de un orden de magnitud | O un bug o un evento de seguridad |

### Paneles recomendados del dashboard

- Tasa de 5xx de la API (últimas 24h)
- Distribución de estado de backup jobs (completed / failed / running) en el tiempo
- Tamaño y cantidad de objetos del almacenamiento
- Conexiones activas por environment
- Últimas entradas del audit log con filtro por usuario

Para stacks de Prometheus/Grafana, Restobase **no** expone `/metrics` actualmente. Trackeá en la capa de infra (stats del container, pg_stat_*).

---

## 3. Operaciones rutinarias

### 3.1 Agregar una nueva conexión a DB gestionada

1. Verificar conectividad desde el host de Restobase (`nc -zv <host> <port>`) — ver [troubleshooting §2](troubleshooting.md).
2. Crear un usuario DB dedicado con permisos mínimos ([flow-database-management.md §permisos](flow-database-management.md)).
3. Registrar la conexión desde la UI de Restobase.
4. Testear la conexión desde la UI.
5. Disparar un backup manual; verificar que aparezca en el almacenamiento y en el historial.
6. Configurar el schedule del cronjob.

### 3.2 Rotar credenciales o corregir el host de una conexión

Una conexión que no es PROD se puede editar directamente desde la UI. Una conexión PROD no (la edición está bloqueada por diseño, [security-model §1.1](security-model.md#11-las-conexiones-prod-son-inmutables-desde-la-api)) y no hay rotación built-in, así que credenciales nuevas o un host, puerto o base de datos incorrectos implican reemplazarla:

1. En la DB origen, crear un usuario nuevo con los mismos permisos que el viejo (omitir este paso si solo el host es incorrecto).
2. En Restobase: registrar una conexión PROD NUEVA con las credenciales nuevas o el host corregido. Recibe un slug nuevo.
3. Migrar los cronjobs para apuntar a la conexión nueva (desde la UI). Eliminar una conexión no detiene sus cronjobs.
4. Correr un backup de verificación.
5. Una vez estable, eliminar la conexión vieja como admin: la UI pide su nombre exacto y la contraseña actual (confirmación reforzada; 5 contraseñas incorrectas en 15 minutos responden `429`). La eliminación es un soft delete en Restobase y nunca toca la DB origen. Los dumps bajo el slug viejo siguen en el almacenamiento, pero la app ya no puede restaurarlos, así que conviene conservar la conexión vieja mientras todavía puedan necesitarse.
6. En la DB origen, eliminar el usuario viejo.

### 3.3 Rotar el password de la DB propia de Restobase

1. En la DB de control: `ALTER USER restobase_control WITH PASSWORD 'nuevo-password-fuerte';`
2. Actualizar `DATABASE_URL` en la config del service de la API.
3. Redeploy (rolling restart está bien, una sola réplica).
4. Confirmar que `/health` devuelve 200.

### 3.4 Rotar credenciales de almacenamiento (R2/S3)

1. En el proveedor, crear una clave nueva con lectura y escritura sobre el bucket de Restobase (en Cloudflare: R2 → Manage R2 API Tokens → token con scope `Object Read & Write`).
2. En Restobase → **Almacenamiento** → **Editar** la conexión y pegar la access key y la secret key nuevas (un secreto en blanco conserva el actual). No hace falta redeploy.
3. Apretar **Probar**.
4. Disparar un backup manual; confirmar que llega al bucket.
5. Revocar la clave vieja en el proveedor.

### 3.5 Restaurar un dump a un target no-PROD

1. Desde la UI de Restobase → Restore → elegir el dump.
2. Elegir la conexión target (debe ser DEV o SQA — PROD está bloqueado).
3. Confirmar el prompt de type-to-confirm.
4. Monitorear el restore job hasta `completed`.
5. Verificar en la DB target consultando una tabla conocida.

---

## 4. Playbooks de respuesta a incidentes

### 4.1 Restobase está totalmente caído

**Triaje en este orden**:

1. **¿El container de la API está corriendo?**
   ```bash
   docker ps | grep restobase-api
   # O en Railway: Service → Deployments → chequear status
   ```
2. **¿Los logs dicen algo?**
   ```bash
   docker logs --tail 200 restobase-api
   ```
3. **¿La DB de control es alcanzable desde la API?**
   ```bash
   docker exec restobase-api pg_isready -h <DB_HOST> -p <DB_PORT>
   ```
4. **¿Better Auth está respondiendo?**
   ```bash
   curl -I <API_URL>/api/auth/ok
   ```

Si 1 falla: reiniciar el container. Si 2 muestra que la API crasheó al arrancar: chequear [troubleshooting §1.1](troubleshooting.md). Si 3 falla: la DB está caída o la red rota. Si 4 falla: Better Auth no está respondiendo — verificar que `BETTER_AUTH_SECRET` y `BETTER_AUTH_URL` estén seteados correctamente y que la API tenga acceso a la DB.

### 4.2 Los backups empiezan a fallar todos

1. Chequear los mensajes de error de los últimos 5 jobs fallados: ¿son todos el mismo error?
2. Si "`pg_dump` version mismatch": [troubleshooting §3.2](troubleshooting.md).
3. Si "connection timeout": ¿el proveedor de DB cambió algo? Chequear status page del proveedor.
4. Si errores del almacenamiento: chequear status del proveedor (Cloudflare, AWS), después **Probar** la conexión en **Almacenamiento** y sus credenciales.
5. Si es algo más raro: abrir los logs de la API y mirar el stack trace real.

### 4.3 Almacenamiento cerca de quota

1. Listar dumps viejos:
   ```sql
   SELECT file_key, file_size_mb, created_at
   FROM backup_jobs
   WHERE status = 'completed' AND created_at < NOW() - INTERVAL '90 days'
   ORDER BY created_at;
   ```
2. Decidir política de retención con stakeholders.
3. Hoy no hay cleanup automático. Borrado manual:
   - Desde la consola del proveedor, ej. la UI de R2 de Cloudflare (lento, doloroso con muchos objetos).
   - O con CLI `rclone` / `aws s3` contra el endpoint del bucket (o borrando archivos en las rutas de una conexión Local).
4. Después del borrado, actualizar las filas de `backup_jobs` para marcarlos como archivados/borrados (o dejarlos como registro histórico — `connectionName` igual va a mostrar `(eliminada)` si la conexión origen ya no está).

### 4.4 Actividad sospechosa en audit logs

1. Filtrar audit log por usuario:
   ```sql
   SELECT * FROM audit_logs WHERE user_id = '<sospechoso>' ORDER BY created_at DESC LIMIT 100;
   ```
2. Buscar patrones: intentos fallidos de modificar PROD (bien — los guards funcionaron), confirmaciones fallidas repetidas de `DELETE /connections/:id` sobre una conexión PROD (una sesión robada probando la contraseña del admin), intentos inusuales de restore-desde-PROD, creación masiva de conexiones.
3. Si se comprometió una sesión: revocarla vía la API admin de Better Auth, o rotar `BETTER_AUTH_SECRET` para invalidar TODAS las sesiones simultáneamente. Rotar las credenciales de almacenamiento de Restobase como defensa en profundidad.
4. El audit log **no es criptográficamente inmutable** — un DBA con acceso a la DB de control puede editarlo ([security-model.md §3](security-model.md)). Exportá las filas sospechosas a un sistema separado antes de investigar, por si las adulteran.

---

## 5. Backup y Supervivencia de la DB de Control

Restobase respalda sus bases de datos gestionadas, pero no se respalda a sí misma.

Si la base de datos de control se destruye, se pierde:
- Cada conexión registrada (credenciales, hosts y nombres).
- La capacidad de descifrar contraseñas si no se preserva la variable `ENCRYPTION_KEY`.
- La programación de los cronjobs.
- El historial completo de auditoría.
- Las conexiones de almacenamiento y el catálogo e índice que mapea los volcados guardados en ellas.

Consulte el procedimiento integral de reconstrucción en [disaster-recovery.md](disaster-recovery.md).

### Custodia Crítica de ENCRYPTION_KEY
Las contraseñas de las conexiones y las credenciales de almacenamiento se guardan cifradas con AES-256-GCM. Un respaldo de la base de control resulta inútil sin la clave exacta de 64 caracteres hexadecimales configurada en `ENCRYPTION_KEY`. Guarde esta clave en un baúl de contraseñas externo y fuera de la infraestructura principal.

### Estrategia Mínima Aceptable
- `pg_dump` diario de la base de control hacia un destino externo y aislado (nunca en el mismo almacenamiento que utiliza Restobase).
- Retención mínima de 30 días para copias diarias.
- Comando recomendado para volcado de control:
  ```bash
  pg_dump -h db.internal -p 5432 -U restobase_user -d restobase -F c -f "restobase_control_$(date +%Y%m%d_%H%M%S).dump"
  ```

### Estrategia de Grado de Producción
- Archivado continuo de WAL (WAL-G o pgBackRest) con recuperación en el punto del tiempo (PITR).
- Replicación geográfica de la base de control.
- Simulacros trimestrales de reconstrucción completa siguiendo [disaster-recovery.md](disaster-recovery.md).

En despliegues en Railway, active los respaldos automáticos del complemento de PostgreSQL. En servidores dedicados o contenedores propios, configure una tarea cron en un servidor independiente.

---

## 6. Procedimiento de upgrade / deploy

Para un deploy rutinario (nueva versión de imagen):

1. Verificar que CI pasó en `main` y la imagen se publicó.
2. Chequear el changelog (`CHANGELOG.md` o GitHub Releases) por breaking changes.
3. Si hay migrations nuevas: confirmar que corrieron exitosamente en un entorno no-prod primero.
4. Deployar el service de la API primero, después el del Web (para que el Web pegue una API compatible).
5. Mirar logs por 5 minutos; si hay errores, rollback al tag de imagen anterior.
6. Smoke test: listar conexiones, disparar un backup manual, verificar que aparezca.

Para un upgrade de versión mayor:
- Leer [upgrading.md](upgrading.md) y las notas de migración del release.
- Tomar un backup manual de la DB de control **antes** del deploy.
- Tener un plan de rollback documentado por escrito.

---

## 7. Lo que NO está automatizado aún

Cosas que esperarías que estén automatizadas pero no lo están, hoy:

- **Políticas de lifecycle / retención del bucket (R2/S3)** para dumps viejos
- **Audit trail de cronjobs** (los cronjobs corren in-process y no pasan por el interceptor de audit HTTP)
- **Recordatorios de rotación de secretos**
- **Health check más allá de `/health` 200** (sin health de dependencias, sin chequeo de latencia de DB)
- **Endpoint de métricas** (`/metrics` para Prometheus)
- **Logs estructurados en JSON** (hoy los logs están desestructurados estilo nest)

Buenos candidatos para el roadmap — ver [architecture-roadmap.md](architecture-roadmap.md).
