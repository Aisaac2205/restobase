# Resumen de QA y pruebas End-to-End — Restobase

> 🇬🇧 English version: [../en/qa-report.md](../en/qa-report.md)

Este documento resume cómo se verifica Restobase de extremo a extremo (E2E) usando [Playwright](https://playwright.dev) contra un stack hermético de Docker Compose, junto con las suites de pruebas unitarias del repositorio.

Para la guía completa de Playwright, opciones de CLI y resolución de problemas, consulta [e2e-testing.md](e2e-testing.md). Para cobertura de pruebas unitarias de caja blanca, consulta [testing-coverage.md](testing-coverage.md).

---

## Niveles de prueba

Restobase combina dos niveles complementarios de pruebas:

| Nivel | Enfoque | Herramientas | Comando | Alcance |
|-------|---------|--------------|---------|---------|
| **End-to-End (E2E)** | Caja negra | Playwright (`@restobase/e2e`) + Docker Compose | `pnpm test:e2e` | Contratos HTTP de la API, flujos de interfaz en Chromium real y pipelines completos de backup y restore en PostgreSQL/MySQL |
| **Rendimiento (opcional)** | Benchmark de caja negra | Playwright (`e2e/tests/perf`) | `pnpm test:e2e:perf` | Velocidad de backup/restore, concurrencia en BullMQ, carga en frío de pantallas y latencia de API |
| **Unitarias e integración** | Caja blanca | Jest (`apps/api`), Vitest (`apps/web`, `apps/landing`) | `pnpm test`, `pnpm test:coverage` | Lógica de negocio aislada, guards, repositorios, hooks/componentes de React y cobertura de código |

---

## Entorno E2E hermético

Las pruebas E2E se ejecutan contra una copia completa y aislada de Restobase definida en `docker-compose.e2e.yml` y configurada mediante `.env.e2e` (copiado desde `.env.e2e.example`):

| Servicio | Función |
|----------|---------|
| `api` | API NestJS de Restobase (build de producción) |
| `web` | App web React servida por nginx (`http://localhost:5173`) |
| `db` | Base de datos de control de Restobase (`postgres:16-alpine`) |
| `redis` | Colas de BullMQ (`redis:7-alpine`) |
| `db-test-pg` | Instancia PostgreSQL de prueba para backups y restores (`postgres:18-alpine`, configurable vía `E2E_PG_IMAGE`) |
| `db-test-mysql` | Instancia MySQL de prueba para backups y restores (`mysql:8.0`) |
| `minio` y `minio-init` | Almacenamiento de objetos compatible con S3 en lugar de Cloudflare R2 mediante `R2_ENDPOINT` |

Al usar un proyecto Compose dedicado (`restobase-e2e`), MinIO local y credenciales exclusivas de prueba en `.env.e2e.example`, no requiere cuenta en la nube ni secretos reales, y no deja datos residuales al detenerse.

---

## Estructura de la suite E2E (`e2e/`)

Playwright divide la suite funcional en cuatro proyectos:

| Proyecto | Carpeta | Qué verifica |
|----------|---------|--------------|
| `setup` | `e2e/tests/setup` | Inicia sesión una vez y guarda `storageState` para los demás tests |
| `api` | `e2e/tests/api` | Autenticación, RBAC (`401`/`403`), CRUD de conexiones y ocultación de contraseñas, cronjobs, formato de errores y contratos de solo lectura |
| `pipeline` | `e2e/tests/pipeline` | Backups y restores reales de PostgreSQL y MySQL de extremo a extremo: descarga del dump, verificación SHA-256, manifiesto, dry runs, rechazo de restore hacia `PROD`, manejo de fallos e integridad de datos |
| `ui-chromium` | `e2e/tests/ui` | Login, navegación lateral y control por roles, gestión de conexiones, dashboard e inicio de backups desde la pantalla de Dumps en Chromium |

---

## Cómo ejecutar las pruebas End-to-End

Requisitos: Node.js (`>=22.23.5 <23`, fijado en `.nvmrc`), `pnpm` 10+, Docker con Compose y los puertos locales `5173`, `3000`, `5435`, `3307`, `9000` y `9001` disponibles.

Ejecutar desde la raíz del repositorio:

| Paso / Objetivo | Comando | Notas |
|-----------------|---------|-------|
| 1. Crear configuración E2E local (una vez) | `cp .env.e2e.example .env.e2e` | Usa credenciales de prueba; ignorado por Git |
| 2. Instalar dependencias del workspace | `pnpm install` | Instala `@restobase/e2e` y Playwright |
| 3. Instalar Chromium para Playwright (una vez) | `pnpm e2e:install` | Descarga el binario de Chromium para las specs de UI |
| 4. Construir y levantar el stack E2E | `pnpm docker:e2e` | Construye imágenes de producción y espera a que los servicios estén saludables |
| 5. Ejecutar la suite funcional E2E | `pnpm test:e2e` | Ejecuta `setup`, `api`, `pipeline` y `ui-chromium` |
| 6. Detener y limpiar el stack E2E | `pnpm docker:e2e:down` | Elimina contenedores, volúmenes y redes |

### Comandos E2E adicionales

| Objetivo | Comando |
|----------|---------|
| Abrir el informe HTML de la última ejecución | `pnpm test:e2e:report` |
| Ejecutar guardando trazas y capturas de todos los tests | `pnpm test:e2e:evidence` (ver con `pnpm test:e2e:evidence:report`) |
| Ejecutar la suite opcional de rendimiento | `pnpm test:e2e:perf` (resultados en `e2e/perf-results/`) |
| Ejecutar tests unitarios y cobertura (sin Docker) | `pnpm test`, `pnpm test:coverage` |

---

## Alcance y limitaciones

- **Navegadores**: las specs de UI corren actualmente en Chromium.
- **Almacenamiento de objetos**: MinIO local reemplaza a Cloudflare R2 en las ejecuciones E2E, por lo que no se mide la latencia de red hacia R2 ni comportamientos exclusivos de R2 salvo que se configure un bucket real.
- **Ejecución en CI**: lint, typecheck, auditoría, build y tests unitarios/integración corren en GitHub Actions; la suite E2E con Docker se ejecuta bajo demanda de forma local.
