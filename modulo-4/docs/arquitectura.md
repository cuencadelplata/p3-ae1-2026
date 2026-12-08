# Arquitectura del Modulo 4

## Diagrama de componentes

```mermaid
flowchart LR
  M3[M3 Conductores] -. contrato / driverId .-> API
  M5[M5 Solicitud y Despacho] -->|buscar candidatos y cambiar disponibilidad| API[M4 API REST]
  M2[M2 Direcciones] -->|POST /geocode| API
  UI[M4 UI - Nginx] -->|REST / JSON| API
  API -->|validar token y rol CONDUCTOR| M1[M1 Identidad y Acceso]
  API -->|ubicacion actual con TTL + idempotencia de eventos| REDIS[(Redis)]
  API -->|historial de ubicaciones| PG[(PostgreSQL)]
  API -->|geocodificacion| GEO[Proveedor de geocodificacion]
  M6[M6 Ciclo del viaje] -->|viaje.iniciado / finalizado / cancelado| RMQ{{RabbitMQ}}
  RMQ -->|cola m4.trip-events.queue| API
  API -->|driver.availability_changed| RMQ
  RMQ -. mensajes con error .-> DLQ[(DLQ m4.dlq)]
  DEV[Docente / desarrollador] -->|OpenAPI| SCALAR[Scalar]
  SCALAR --> API
```

La UI y la API son aplicaciones y contenedores independientes. Nginx sirve los archivos de la UI y redirige las solicitudes `/api`, `/health` y `/docs` al contenedor de la API.

| Componente | Uso en M4 | Codigo |
|---|---|---|
| Redis | Ubicacion actual de cada conductor (expira a los `LOCATION_TTL_SECONDS`) y registro de eventos ya procesados | `src/infrastructure/redis/` |
| PostgreSQL | Historial de ubicaciones | `src/infrastructure/postgres/` |
| RabbitMQ | Consume eventos de viaje de M6 y publica cambios de disponibilidad | `src/infrastructure/rabbitmq/` |
| M1 | Valida el token del conductor (con limite de espera `M1_TIMEOUT_MS`) | `src/infrastructure/auth/m1-auth.adapter.ts` |

## Diagrama de secuencia del recorrido critico

```mermaid
sequenceDiagram
  actor Conductor
  participant UI as M4 UI
  participant API as M4 API
  participant M5 as M5 Despacho

  Conductor->>UI: Publica coordenadas y disponibilidad
  UI->>API: PUT /drivers/{id}/location
  API-->>UI: Ubicacion con updatedAt y expiresAt
  M5->>API: GET /drivers/nearby
  API-->>M5: Candidatos ordenados, distancia y ETA
  M5->>API: PATCH /drivers/{id}/availability
  API-->>M5: Conductor no disponible
```

## Diagrama de secuencia de eventos de viaje

```mermaid
sequenceDiagram
  participant M6 as M6 Viajes
  participant RMQ as RabbitMQ
  participant API as M4 Consumidor
  participant R as Redis

  M6->>RMQ: viaje.iniciado (eventId, driverId)
  RMQ->>API: Entrega desde m4.trip-events.queue
  API->>API: Valida formato y tipo de evento
  API->>R: Ya se proceso este eventId?
  alt Evento nuevo
    API->>R: Guarda disponibilidad = false
    API->>RMQ: Publica driver.availability_changed
    API->>R: Marca eventId como procesado
    API-->>RMQ: ACK
  else Falla al procesar (hasta 3 reintentos)
    API->>RMQ: Republica con x-retry-count + 1
  else Formato invalido, tipo desconocido o 3 reintentos agotados
    API-->>RMQ: NACK sin reencolar, el mensaje va a la DLQ
  end
```

## Caso concurrente

Dos actualizaciones del mismo conductor pueden llegar fuera de orden por latencia de red. Antes de guardar, M4 compara la marca temporal recibida con `updatedAt`. Si el mensaje es anterior, devuelve `409 STALE_LOCATION_UPDATE` y conserva la ubicacion mas reciente.
