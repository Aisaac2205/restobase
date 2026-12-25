# Actualizar entre versiones mayores

> 🇬🇧 English version: [../en/upgrading.md](../en/upgrading.md)

Qué hacer antes de pasar a una nueva versión mayor. Los comandos de cualquier actualización y cómo volver atrás están en [deployment-self-host.md](deployment-self-host.md#actualizar-y-volver-a-una-versión-anterior).

---

## De 1.x a 2.0

La 2.0 ya no lee las variables de entorno `R2_*`. El almacenamiento de respaldos sale solo de las conexiones de la página **Almacenamiento**, que existen desde la 1.62.0.

### ¿Qué tengo que hacer?

| Su instalación | Antes de actualizar |
|----------------|---------------------|
| Nunca usó `R2_*` | Nada |
| Usa la 1.62.0 o posterior y ya arrancó con las `R2_*` definidas | Haga la [comprobación](#1-comprobar-los-respaldos) y actualice |
| Usa una versión anterior a la 1.62.0 con `R2_*` | [Pase primero por la última 1.x](#2-pasar-por-la-última-1x-si-la-comprobación-no-da-0) |

### 1. Comprobar los respaldos

En la 1.62.0 o posterior, cuente los respaldos completados que no tienen conexión de almacenamiento:

```bash
docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At' <<'SQL'
SELECT count(*) FROM backup_jobs
WHERE status = 'completed' AND "fileKey" IS NOT NULL AND "storageConnectionId" IS NULL;
SQL
```

Si responde `0`, puede actualizar. Fuera de Docker Compose, ejecute la misma consulta en la base de control. Si falla porque `storageConnectionId` no existe, la instalación es anterior a la 1.62.0.

### 2. Pasar por la última 1.x si la comprobación no da 0

1. [Respalde la base de control](deployment-self-host.md#actualizar-y-volver-a-una-versión-anterior).
2. Mantenga definidas `R2_ACCOUNT_ID` (o `R2_ENDPOINT`), `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` y `R2_BUCKET_NAME`. Si falta una, el log dice `R2_* not configured` y no se asigna nada.
3. Inicie una vez la última versión 1.x (1.63.2 o posterior). Al arrancar crea con esas variables la conexión de almacenamiento `R2 (legacy)` y le asigna los respaldos anteriores. El log dice `Pinned N backup job(s) to storage connection …`.
4. En **Almacenamiento**, use **Probar conexión** en `R2 (legacy)`.
5. Repita la comprobación. Debe responder `0`.

### 3. Actualizar

1. Espere a que no haya respaldos ni restauraciones en curso.
2. Respalde la base de control y despliegue la 2.0, API y Web juntas.
3. Borre las variables `R2_*`. La 2.0 las ignora, así que no causan problemas si siguen ahí un tiempo.

En Railway, un servicio que sigue `main` despliega la 2.0 por sí solo cuando se publica. Si el suyo es anterior a la 1.62.0 o su comprobación no da `0`, desactive el auto-deploy y despliegue primero la 1.63.2 (por ejemplo, desde una rama creada en el tag `v1.63.2`).

### Si la API no arranca y dice `Cannot upgrade`

```text
Cannot upgrade: 2 completed backup(s) have no storage connection, and this version no longer reads the R2_* variables.
```

En la 2.0 sería imposible descargar o restaurar esos respaldos, por eso la actualización se detuvo antes de cambiar la base. Los respaldos fallidos nunca la detienen. No hay que restaurar nada: vuelva a la última 1.x y continúe desde el [paso 2](#2-pasar-por-la-última-1x-si-la-comprobación-no-da-0).

### Si usa la API directamente

| En 1.x | En 2.0 |
|--------|--------|
| `GET /api/backups/r2` | `GET /api/backups/stored` |
| `GET /api/backups/r2/enriched` | `GET /api/backups/stored/enriched` |
| `POST /api/restores` solo con `storageKey` | `storageConnectionId` es obligatorio junto con `storageKey`; sin él la respuesta es 400 |

Una restauración por `sourceBackupId` no cambia.
