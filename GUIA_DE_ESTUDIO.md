# Guía de Estudio: Mini-Uber (Microservicios con Node.js + TypeScript)

> Esta guía está diseñada para que repases paso a paso **por qué** y **cómo** se construyó cada parte del proyecto.
> Tiempo estimado de estudio: 4–6 horas (o repártelo en varios días).

---

## Índice

1. [Conceptos previos que debes dominar](#1-conceptos-previos)
2. [Arquitectura general](#2-arquitectura-general)
3. [Fase 1 — El monorepo y la configuración](#3-fase-1--el-monorepo-y-la-configuración)
4. [Fase 2 — El paquete compartido (`shared`)](#4-fase-2--el-paquete-compartido-shared)
5. [Fase 3 — ride-service (persistencia + HTTP)](#5-fase-3--ride-service)
6. [Fase 4 — location-service (Redis GEO)](#6-fase-4--location-service)
7. [Fase 5 — matching-service (búsqueda + locks)](#7-fase-5--matching-service)
8. [Fase 6 — notification-service (SSE)](#8-fase-6--notification-service)
9. [Fase 7 — api-gateway (punto de entrada)](#9-fase-7--api-gateway)
10. [Fase 8 — El flujo completo de un viaje](#10-fase-8--el-flujo-completo)
11. [Ejercicios de práctica](#11-ejercicios-de-práctica)
12. [Recursos recomendados](#12-recursos-recomendados)

---

## 1. Conceptos previos

Antes de meterte al código, asegúrate de entender estos conceptos. Si alguno no te suena, investígalo primero.

### Nivel básico
- **Node.js** — Runtime de JavaScript fuera del navegador.
- **TypeScript** — Superset de JS con tipos estáticos. Aprende: `interface`, `type`, genéricos, `as const`.
- **npm / pnpm** — Manejadores de paquetes. pnpm es más rápido y usa enlaces simbólicos.

### Nivel intermedio
- **Fastify** — Framework HTTP para Node.js (alternativa a Express, más rápido).
- **SQLite** — Base de datos embebida en un solo archivo. No requiere servidor separado.
- **Redis** — Almacén clave-valor en memoria. Aquí lo usamos para:
  - **GEO** (coordenadas geográficas de conductores).
  - **HSET/HGET** (estado de conductores: online/offline).
  - **SET NX PX** (locks distribuidos para evitar asignar un conductor dos veces).

### Nivel avanzado
- **RabbitMQ** — Broker de mensajes (cola de mensajes). Permite comunicación asíncrona entre servicios.
- **Topic Exchange** — Tipo de intercambio en RabbitMQ que enruta mensajes según patrones (ej: `ride.*` matchea `ride.requested` y `ride.assigned`).
- **SSE (Server-Sent Events)** — Protocolo HTTP unidireccional del servidor al cliente para streaming en tiempo real.
- **Microservicios** — Patrón donde cada servicio tiene una responsabilidad y se comunican vía red/mensajes.

### Ejercicio de preparación
```bash
# Verifica que entiendes estos comandos:
redis-cli SET nombre "juan"       # Guardar un valor
redis-cli GET nombre               # Leerlo
redis-cli GEOADD drivers -99.13 19.43 "d1"  # Agregar coordenada
redis-cli GEOSEARCH drivers FROMLONLAT -99.13 19.43 BYRADIUS 5 km ASC  # Buscar cercanos
```

---

## 2. Arquitectura general

```
┌─────────────────────────────────────────────────────────────────┐
│                        Cliente (curl / app)                     │
│                              │                                  │
│                    POST/GET → :3000                              │
│                              │                                  │
│                     ┌────────▼────────┐                         │
│                     │   api-gateway   │ ← Punto de entrada      │
│                     └────────┬────────┘                         │
│                              │                                  │
│              ┌───────────────┼───────────────┐                  │
│              ▼               ▼               ▼                  │
│   ┌──────────────┐  ┌──────────────┐  ┌──────────────┐         │
│   │ ride-service  │  │  RabbitMQ    │  │ notification │         │
│   │  (SQLite)     │  │  (mensajes)  │  │  (SSE)       │         │
│   └──────────────┘  └──────┬───────┘  └──────────────┘         │
│                             │                                   │
│              ┌──────────────┼──────────────┐                    │
│              ▼              ▼              ▼                     │
│   ┌──────────────┐  ┌──────────────┐                            │
│   │  location    │  │  matching    │                            │
│   │  (Redis GEO) │  │  (búsqueda)  │                            │
│   └──────────────┘  └──────────────┘                            │
└─────────────────────────────────────────────────────────────────┘
```

### Flujo de mensajes RabbitMQ (Topic Exchange: `uber.events`)

| Routing Key              | Productor       | Consumidor(es)           |
|--------------------------|-----------------|--------------------------|
| `driver.location.updated`| api-gateway     | location-service         |
| `driver.status.changed`  | api-gateway     | location-service         |
| `ride.requested`         | ride-service     | matching-service, notification-service |
| `ride.assigned`          | matching-service | notification-service     |
| `ride.failed`            | matching-service | notification-service     |

**Pregunta de estudio:** ¿Por qué usamos un Topic Exchange en vez de un Direct Exchange?
> Porque el patrón `ride.*` permite que notification-service reciba TODOS los eventos de ride con una sola suscripción.

---

## 3. Fase 1 — El monorepo y la configuración

### Archivos a estudiar:
- `pnpm-workspace.yaml`
- `package.json` (raíz)
- `tsconfig.base.json`
- `.env`

### ¿Qué es un monorepo?
Un solo repositorio que contiene múltiples paquetes/servicios. pnpm workspaces los conecta automáticamente.

### Estudia `pnpm-workspace.yaml`:
```yaml
packages:
  - "packages/*"
```
Esto le dice a pnpm: "todos los directorios dentro de `packages/` son proyectos independientes".

### Estudia `tsconfig.base.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",        // ← ¿Por qué ES2022? Porque Node 18+ lo soporta.
    "module": "commonjs",      // ← Sistema de módulos de Node.js
    "strict": true,            // ← Habilita TODAS las verificaciones estrictas de TS
    "esModuleInterop": true,   // ← Permite import default de módulos CommonJS
    "declaration": true,       // ← Genera archivos .d.ts (tipos)
    "declarationMap": true     // ← Mapas de los .d.ts para navegación en IDE
  }
}
```

### Estudia `.env`:
Cada servicio lee sus variables de aquí. La función `dotenv.config()` carga este archivo.

### Preguntas de repaso:
1. ¿Qué ventaja tiene un monorepo vs repos separados?
2. ¿Qué hace `"private": true` en package.json?
3. ¿Qué pasa si pones `"strict": false` en tsconfig?

---

## 4. Fase 2 — El paquete compartido (`shared`)

### Archivos a estudiar (en orden):
1. `packages/shared/src/types.ts`
2. `packages/shared/src/config.ts`
3. `packages/shared/src/logger.ts`
4. `packages/shared/src/broker.ts`
5. `packages/shared/src/redis.ts`
6. `packages/shared/src/db.ts`
7. `packages/shared/src/index.ts`

### 4.1 — `types.ts` (Esquemas con Zod)

```typescript
// Zod define schemas que validan datos EN TIEMPO DE EJECUCIÓN
// y también genera tipos TypeScript automáticamente.

const CoordsSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

// z.infer<typeof CoordsSchema> genera: { lat: number; lng: number }
export type Coords = z.infer<typeof CoordsSchema>;
```

**¿Por qué Zod?** Porque TypeScript solo verifica tipos en tiempo de compilación. Cuando llega un JSON del cliente via HTTP, TypeScript no te protege. Zod valida los datos reales.

**Ejercicio:** Intenta enviar coordenadas inválidas:
```bash
curl -X POST http://localhost:3000/drivers/d1/location \
  -H 'Content-Type: application/json' \
  -d '{"lat": 999, "lng": -99.133}'
# ¿Qué error recibes? ¿Quién lo validó?
```

### 4.2 — `config.ts` (Configuración centralizada)

```typescript
const ROOT_DIR = path.resolve(__dirname, "../../..");
// __dirname = directorio del archivo actual (packages/shared/src/)
// ../../.. = sube 3 niveles → raíz del monorepo

config({ path: path.join(ROOT_DIR, ".env") });
// Carga las variables de .env ANTES de leerlas con process.env
```

**Concepto clave:** `path.resolve()` crea rutas absolutas. Esto evita problemas cuando cada servicio se ejecuta desde su propio directorio.

### 4.3 — `broker.ts` (RabbitMQ + Fallback in-memory)

Este es el archivo **más complejo** del paquete shared. Estúdialo en 3 partes:

**Parte A — La interfaz `Broker`:**
```typescript
export interface Broker {
  publish(routingKey: string, payload: unknown): Promise<void>;
  subscribe(queueName: string, bindingKeys: string[], handler: MessageHandler): Promise<void>;
  close(): Promise<void>;
}
```
Esta interfaz define el "contrato". Cualquier broker (real o en memoria) debe implementar estos 3 métodos.

**Parte B — `InMemoryBroker` (líneas ~39-68):**
- Usa un array `inMemorySubs[]` para guardar suscriptores.
- `publish()` recorre los suscriptores y llama a los que coinciden con el routing key.
- `matchRoutingKey()` implementa el matching de patrones de AMQP (`*` = una palabra, `#` = cualquier cantidad).

**Parte C — `AmqpBroker` (líneas ~72-120):**
- `connect()`: se conecta a RabbitMQ y crea un canal.
- `assertExchange()`: crea el exchange "uber.events" de tipo "topic".
- `subscribe()`: crea una cola, la vincula al exchange con binding keys, y consume mensajes.
- `ack(msg)`: le dice a RabbitMQ "procesé este mensaje correctamente".
- `nack(msg, false, false)`: "este mensaje falló, descártalo".

**Parte D — `createBroker()` (líneas ~134-153):**
- Si `DEV_INMEMORY_BROKER=true` → devuelve `InMemoryBroker`.
- Si no → intenta conectarse a RabbitMQ. Si falla, muestra instrucciones de instalación.

**Preguntas de repaso:**
1. ¿Qué patrón de diseño se usa con la interfaz `Broker` + dos implementaciones? (Respuesta: **Strategy Pattern**)
2. ¿Por qué `publish()` en InMemoryBroker usa `setImmediate()`?
3. ¿Qué pasa si un handler lanza una excepción en AmqpBroker?

### 4.4 — `redis.ts` (Conexión a Redis)

```typescript
const client = createClient({ url: env.REDIS_URL });
await client.connect();
```
Simple: crea un cliente Redis y lo conecta. Se reutiliza en location-service y matching-service.

### 4.5 — `db.ts` (SQLite + Migraciones)

```typescript
const db = new Database(env.DB_PATH);
db.pragma("journal_mode = WAL");  // ← Write-Ahead Logging = mejor concurrencia
```

**¿Qué es WAL?** SQLite por defecto bloquea la BD completa al escribir. Con WAL, las lecturas no se bloquean mientras se escribe.

La migración crea la tabla `rides` si no existe:
```sql
CREATE TABLE IF NOT EXISTS rides (
  id TEXT PRIMARY KEY,          -- UUID generado en Node
  rider_id TEXT NOT NULL,       -- ID del pasajero
  pickup_lat REAL NOT NULL,     -- Latitud de recogida
  pickup_lng REAL NOT NULL,     -- Longitud de recogida
  status TEXT NOT NULL,         -- MATCHING | ASSIGNED | FAILED | CANCELLED
  driver_id TEXT,               -- NULL hasta que se asigne
  created_at TEXT NOT NULL,     -- ISO 8601
  updated_at TEXT NOT NULL
);
```

---

## 5. Fase 3 — ride-service

### Archivo: `packages/ride-service/src/index.ts`

### Responsabilidades:
1. **Persiste viajes en SQLite** (INSERT, SELECT, UPDATE).
2. **Expone HTTP** para crear/consultar/actualizar viajes.
3. **Publica evento** `ride.requested` al crear un viaje.

### Flujo de `POST /rides`:
```
Cliente → POST /rides { riderId, pickup }
    │
    ├─ 1. Valida con Zod (CreateRideSchema)
    ├─ 2. Genera UUID con uuid.v4()
    ├─ 3. INSERT INTO rides (...) VALUES (...)
    ├─ 4. broker.publish("ride.requested", { rideId, riderId, pickup })
    └─ 5. Responde { rideId, status: "MATCHING" }
```

### Puntos importantes:
- `PATCH /rides/:id/assign` es llamado **internamente** por matching-service (no por el cliente).
- Los prepared statements (`db.prepare()`) son más seguros contra SQL injection que concatenar strings.

**Ejercicio:** Lee el código y responde:
1. ¿Qué status tiene un viaje cuando se crea?
2. ¿Qué pasa si envías un `riderId` vacío?
3. ¿Por qué usamos `uuid.v4()` en vez de un auto-increment?

---

## 6. Fase 4 — location-service

### Archivo: `packages/location-service/src/index.ts`

### Responsabilidades:
- Consume `driver.location.updated` → ejecuta `GEOADD` en Redis.
- Consume `driver.status.changed` → ejecuta `HSET` en Redis.

### Comandos Redis que usa:

```bash
# Guardar ubicación del conductor (longitud, latitud, id)
GEOADD drivers -99.133 19.432 "d1"

# Guardar estado del conductor
HSET driver:status d1 "online"
```

### ¿Cómo funciona GEOADD?
Redis almacena coordenadas internamente usando un **Geohash** (un string que codifica lat/lng). Esto permite búsquedas espaciales eficientes con `GEOSEARCH`.

### Este servicio NO tiene HTTP.
Es un **worker** puro: solo consume mensajes de RabbitMQ y escribe en Redis. No expone ningún endpoint.

**Preguntas de repaso:**
1. ¿Por qué separar las ubicaciones en Redis en vez de SQLite?
2. ¿Qué pasa si location-service se cae? ¿Se pierden los mensajes? (Pista: colas durables)

---

## 7. Fase 5 — matching-service

### Archivo: `packages/matching-service/src/index.ts`

**Este es el servicio más interesante del proyecto.** Estudia con cuidado.

### Flujo cuando llega un `ride.requested`:

```
1. Recibe evento { rideId, riderId, pickup: { lat, lng } }
          │
2. GEOSEARCH drivers FROMLONLAT lng lat BYRADIUS 2 km ASC COUNT 10
   → Devuelve lista de conductores cercanos ordenados por distancia
          │
3. HGET driver:status <driverId>
   → Filtra solo los que tienen status "online"
          │
4. SET lock:driver:<driverId> 1 NX PX 30000
   → Intenta adquirir un lock (expira en 30s)
   → NX = "solo si No eXiste" (evita doble asignación)
          │
5a. Si lock exitoso:
    → PATCH http://ride-service:3001/rides/:id/assign { driverId }
    → HSET driver:status <driverId> "busy"
    → broker.publish("ride.assigned", { rideId, driverId })
          │
5b. Si ningún conductor disponible:
    → broker.publish("ride.failed", { rideId, reason: "..." })
```

### El lock distribuido — Concepto clave

```typescript
const locked = await redis.set(`lock:driver:${driverId}`, "1", {
  NX: true,    // Solo si la clave NO existe
  PX: 30000,   // Expira en 30 segundos
});
```

**¿Por qué necesitamos locks?**
Imagina que 2 pasajeros piden un viaje al mismo tiempo y el conductor `d1` está cerca de ambos. Sin lock, ambos matching-service intentarían asignar `d1` a ambos viajes. Con `SET NX`, solo el primero en ejecutar gana — el segundo obtiene `null` y pasa al siguiente conductor.

**¿Por qué PX 30000 (expiración)?**
Si el servicio se cae después de adquirir el lock pero antes de liberar al conductor, el lock expirará solo en 30 segundos. Sin expiración, el conductor quedaría bloqueado para siempre.

**Preguntas de repaso:**
1. ¿Qué es una "race condition"? ¿Cómo la evitamos aquí?
2. ¿Qué pasa si GEOSEARCH no encuentra ningún conductor?
3. ¿Por qué ordenamos ASC (ascendente) en GEOSEARCH?
4. ¿Qué pasaría si dos instancias de matching-service corrieran en paralelo?

---

## 8. Fase 6 — notification-service

### Archivo: `packages/notification-service/src/index.ts`

### Responsabilidades:
- Consume `ride.*` (todos los eventos de ride).
- Mantiene un Map de conexiones SSE por `rideId`.
- Cuando llega un evento, lo envía por SSE a los clientes conectados.

### ¿Qué es SSE (Server-Sent Events)?

A diferencia de WebSockets (bidireccional), SSE es **unidireccional**: el servidor envía datos al cliente. Es ideal para notificaciones.

```
Cliente                     Servidor
  │                            │
  │─── GET /rides/:id/stream ─→│  (conexión HTTP abierta)
  │                            │
  │←── event: ride.requested ──│  (servidor envía)
  │←── event: ride.assigned  ──│  (servidor envía)
  │                            │
  │─── (cierra conexión) ─────→│
```

### Formato SSE (estándar HTTP):
```
event: ride.assigned
data: {"rideId":"abc","driverId":"d1"}

```
**Nota:** La línea vacía final es obligatoria — indica el fin de un mensaje SSE.

### Código clave:
```typescript
// Headers necesarios para SSE:
reply.raw.writeHead(200, {
  "Content-Type": "text/event-stream",  // ← Le dice al cliente que es SSE
  "Cache-Control": "no-cache",          // ← No cachear
  Connection: "keep-alive",             // ← Mantener conexión abierta
});
```

**Preguntas de repaso:**
1. ¿Cuál es la diferencia entre SSE y WebSockets?
2. ¿Por qué usamos `reply.raw` en vez del método normal de Fastify?
3. ¿Qué pasa si el cliente se desconecta? ¿Cómo lo detectamos?

---

## 9. Fase 7 — api-gateway

### Archivo: `packages/api-gateway/src/index.ts`

### Responsabilidades:
1. **Punto de entrada HTTP** único para el cliente.
2. **Publica eventos de driver** a RabbitMQ (location, status).
3. **Proxea HTTP** al ride-service (crear/consultar rides).
4. **Proxea SSE** del notification-service.

### ¿Por qué un API Gateway?
El cliente no debería saber cuántos microservicios existen ni en qué puertos están. El gateway abstrae esa complejidad.

```
Sin gateway:                    Con gateway:
Cliente → :3001 (rides)         Cliente → :3000 (todo)
Cliente → :3004 (SSE)               └── internamente → :3001, :3004
Cliente → :3002 (location)
```

### Endpoints:

| Método | Ruta                          | Acción                                    |
|--------|-------------------------------|-------------------------------------------|
| POST   | `/drivers/:id/location`       | Publica `driver.location.updated`         |
| POST   | `/drivers/:id/online`         | Publica `driver.status.changed` (online)  |
| POST   | `/drivers/:id/offline`        | Publica `driver.status.changed` (offline) |
| POST   | `/rides`                      | Proxy → ride-service POST /rides          |
| GET    | `/rides/:id`                  | Proxy → ride-service GET /rides/:id       |
| GET    | `/rides/:id/stream`           | Proxy SSE → notification-service          |
| GET    | `/health`                     | Health check                              |

### El proxy SSE:
```typescript
// El gateway abre una conexión HTTP al notification-service
// y "pipea" (reenvía) los bytes directamente al cliente.
const proxyRes = await fetch(url);
proxyRes.body.pipe(reply.raw);
```

**Preguntas de repaso:**
1. ¿Qué patrón de diseño es el API Gateway?
2. ¿Por qué el gateway publica eventos en vez de que el cliente envíe directamente a RabbitMQ?
3. ¿Qué pasa si ride-service está caído cuando llega un request?

---

## 10. Fase 8 — El flujo completo de un viaje

Repasa este flujo completo. Sigue el código en cada servicio.

```
1. CONDUCTOR SE CONECTA
   curl POST /drivers/d1/online
   → api-gateway publica "driver.status.changed" { driverId: "d1", status: "online" }
   → location-service consume → HSET driver:status d1 "online"

2. CONDUCTOR ENVÍA UBICACIÓN
   curl POST /drivers/d1/location { lat: 19.43, lng: -99.13 }
   → api-gateway publica "driver.location.updated" { driverId: "d1", lat, lng }
   → location-service consume → GEOADD drivers -99.13 19.43 "d1"

3. PASAJERO PIDE VIAJE
   curl POST /rides { riderId: "u1", pickup: { lat: 19.43, lng: -99.13 } }
   → api-gateway → proxy → ride-service:
     → INSERT INTO rides (status = "MATCHING")
     → publica "ride.requested" { rideId, riderId, pickup }

4. MATCHING-SERVICE BUSCA CONDUCTOR
   → consume "ride.requested"
   → GEOSEARCH drivers FROMLONLAT -99.13 19.43 BYRADIUS 2 km ASC
   → Encuentra d1 → HGET driver:status d1 → "online" ✓
   → SET lock:driver:d1 1 NX PX 30000 → OK ✓
   → PATCH ride-service/rides/:id/assign { driverId: "d1" }
   → HSET driver:status d1 "busy"
   → publica "ride.assigned" { rideId, driverId: "d1" }

5. NOTIFICACIÓN EN TIEMPO REAL
   → notification-service consume "ride.assigned"
   → Si hay clientes SSE conectados para ese rideId → les envía el evento
   → curl GET /rides/:id/stream ← recibe: event: ride.assigned

6. CONSULTA FINAL
   curl GET /rides/:id
   → { status: "ASSIGNED", driver_id: "d1" }
```

---

## 11. Ejercicios de práctica

### Nivel 1 — Comprensión
1. **Dibuja el diagrama** de flujo de un viaje en papel, sin mirar esta guía.
2. **Identifica** qué servicio escribe en SQLite, cuál en Redis, y cuáles solo publican/consumen mensajes.
3. **Explica** por qué notification-service se suscribe a `ride.*` y no a `ride.requested, ride.assigned, ride.failed` por separado.

### Nivel 2 — Experimentación
4. **Mata un servicio** (Ctrl+C en una terminal) y observa qué pasa con los demás.
5. **Agrega un log** en matching-service que muestre la distancia de cada conductor encontrado.
6. **Modifica** el radio de búsqueda de 2km a 500m y prueba. ¿Se asigna conductor?
7. **Prueba la validación:** envía lat=999 o un JSON malformado. ¿Qué responde?

### Nivel 3 — Extensión
8. **Agrega un endpoint** `POST /rides/:id/cancel` que cambie el status a CANCELLED y publique `ride.cancelled`.
9. **Agrega un campo** `dropoff` (destino) al esquema de rides.
10. **Implementa un nuevo servicio** `billing-service` que consuma `ride.assigned` y calcule un precio estimado basado en la distancia.
11. **Agrega métricas:** contador de rides creados, asignados y fallidos que se pueda consultar con `GET /metrics`.

### Nivel 4 — Diseño
12. **¿Cómo escalarías** matching-service a 3 instancias? ¿Qué problemas tendrías? ¿El lock de Redis los resuelve?
13. **¿Cómo implementarías** "el conductor acepta o rechaza" antes de asignar definitivamente?
14. **¿Qué cambiarías** para usar PostgreSQL en vez de SQLite?

---

## 12. Recursos recomendados

### Node.js + TypeScript
- [TypeScript Handbook](https://www.typescriptlang.org/docs/handbook/) — documentación oficial
- [Node.js Best Practices](https://github.com/goldbergyoni/nodebestpractices)

### Fastify
- [Fastify Docs](https://fastify.dev/docs/latest/) — documentación oficial
- Compáralo con Express: Fastify valida schemas, es más rápido y tiene mejor soporte TS.

### RabbitMQ
- [RabbitMQ Tutorials](https://www.rabbitmq.com/tutorials) — los tutoriales oficiales son excelentes
- Empieza por el Tutorial 1 (Hello World), luego el 5 (Topics).
- [Management UI](http://localhost:15672) — usuario: `guest`, contraseña: `guest`. Ve las colas, exchanges y mensajes en vivo.

### Redis
- [Redis Commands](https://redis.io/commands/) — referencia de todos los comandos
- [Redis GEO](https://redis.io/docs/latest/develop/data-types/geospatial/) — documentación de comandos geoespaciales
- Juega con `redis-cli` directamente para entender cada comando antes de verlo en código.

### Patrones de arquitectura
- [Microservices.io](https://microservices.io/patterns/) — catálogo de patrones de microservicios
- Busca: API Gateway, Event-Driven Architecture, Saga Pattern, Circuit Breaker.

### Zod
- [Zod Docs](https://zod.dev/) — validación y tipado en runtime

---

## Orden de estudio recomendado

| Día | Qué estudiar | Tiempo |
|-----|-------------|--------|
| 1   | Conceptos previos + Fase 1 (monorepo) + Fase 2 (shared: types, config, logger) | 1.5h |
| 2   | Fase 2 (shared: broker, redis, db) — lee el código línea por línea | 1.5h |
| 3   | Fase 3 (ride-service) + Fase 4 (location-service) + experimenta con curl | 1h |
| 4   | Fase 5 (matching-service) — este es el más importante, tómate tu tiempo | 1.5h |
| 5   | Fase 6 (notification-service) + Fase 7 (api-gateway) + flujo completo | 1h |
| 6   | Ejercicios nivel 2 y 3 — modifica código y experimenta | 1.5h |

---

> **Tip final:** La mejor forma de aprender es **romper cosas intencionalmente** y ver qué pasa. Mata servicios, envía datos inválidos, cambia configuraciones. Cada error te enseña cómo funciona el sistema.
