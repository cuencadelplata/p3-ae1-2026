# Informe de validación de integración E2E

**Generado:** 2026-12-05T20:49:33-03:00  
**Objetivo:** integración local de los nueve módulos  
**Suite:** `node --env-file=.env --test tests-integracion/flujo-completo.e2e.mjs`

## Veredicto

**Overall: FAIL / NEEDS_SIGNOFF.** La última corrida E2E registrada llegó a
15/19 pruebas; no se conservó su exit code. El fallo principal fue que M7 real
no podía persistir pagos con `SUPABASE_URL=http://supabase.invalid`, y los fallos
de comprobante e historial fueron consecuencia de que el viaje no finalizó.

Se construyó y arrancó el sandbox contractual de M7. Sin embargo, al recrear
M5, M6, M8 y M9 para que lo usaran, el stack no volvió a estar listo. No se
repitió el E2E: M5, M6, M8 y M9 fallaron o excedieron el tiempo de espera en las
comprobaciones de inicio. No se debe declarar completa la integración ni
confundir el sandbox con M7 real.

## Evidencia de esta revalidación

| Etapa | Estado | Exit code | Evidencia |
|---|---|---:|---|
| Build del sandbox M7 | PASS | 0 | `docker build -t m7-sandbox:local .\modulo8\infra\m7-payments-sandbox` terminó correctamente. |
| Salud del sandbox | PASS | 0 | Contenedor `m8-m7-sandbox`, en `reservas-network`, respondió HTTP 200 en `/health`; configurado con `UNREGISTERED_TRIPS=not_found`. |
| Clave del contrato M7 | PASS | n/a | Las huellas de `M7_API_KEY` coinciden entre M6, M7 y M8; ningún valor secreto se imprimió. |
| Compose con URLs de sandbox | PASS | 0 | `docker compose config --quiet` pasó con overrides temporales; M5, M6, M8 y M9 se recrearon apuntando a `http://m8-m7-sandbox:4020`. |
| Arranque de servicios recreados | FAIL | 1 en `up`; salud posterior no estable | M5/M6/M8/M9 quedaron unhealthy; pruebas HTTP posteriores dieron cancelación, timeout o HTTP 502. |
| Dependencias comunes | PARTIAL | n/a | M3 y la readiness de M4 respondieron HTTP 200. M2 pasó a DEGRADED y después tuvo timeout. RabbitMQ tuvo health checks agotados; M5 registró conexiones y modo degradado intermitentes. |
| E2E posterior al sandbox | UNVERIFIED | n/a | No se ejecutó porque falló el startup del stack. |

## Restricción de recursos observada

Después de detener el contenedor M7 real (no utilizable por su URL Supabase
inválida y reemplazado temporalmente por el sandbox), Windows seguía indicando
CPU al 100% y aproximadamente 0,4 GB de memoria física libre. Los health
checks de Docker y varias APIs se agotaron durante ese período. Esto impide
atribuir los timeouts actuales a una regresión de código o certificar el E2E.

## Alcance y brechas

- M7 está simulado por un sandbox en memoria; los pagos se pierden al reiniciar.
  Esto verifica el contrato consumido por M6/M8, no persistencia ni integración
  real con Supabase/Mercado Pago.
- M3 está usando el fallback local porque el hostname Supabase configurado no
  resuelve.
- No hubo una corrida E2E verde con los nueve módulos. La corrida previa fue
  parcial (15/19); la posterior al sandbox quedó bloqueada antes de iniciar.
- `M1_OPERADOR_PASSWORD` está en el entorno del contenedor M1, pero no en el
  `.env` raíz; la suite requiere pasarlo al proceso Node sin publicarlo.
- No se creó ningún commit. El cambio de URLs se aplicó a contenedores locales,
  no a `.env` ni a archivos versionados.

## Para reanudar

1. Cerrar aplicaciones innecesarias y asegurar recursos suficientes para Docker
   (al menos 4 CPU y 6 GB de RAM si el equipo lo permite); el estado observado
   fue 100% de CPU y solo 0,4 GB libres.
2. Verificar `docker info` y esperar a que M1–M9, Redis, PostgreSQL y RabbitMQ
   respondan antes de correr la suite. No continuar si M5 está en modo degradado,
   M6 devuelve 502 o M8/M9 no responden.
3. Mantener claro el alcance: el sandbox M7 sirve para integración contractual.
   Para validar M7 real hace falta una URL Supabase válida y sus credenciales.
4. Cuando el stack esté estable, repetir
   `node --env-file=.env --test tests-integracion/flujo-completo.e2e.mjs`,
   guardar salida y exit code, y marcar PASS solo con exit code 0 y todas las
   pruebas aprobadas.
