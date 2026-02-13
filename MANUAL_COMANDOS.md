# Mini-Uber — Manual de Comandos

Referencia rápida de todos los comandos necesarios para operar, depurar y estudiar el proyecto.

---

## 1. Servicios de Infraestructura (Redis + RabbitMQ)

### 1.1 Redis

```bash
# ── Verificar si está corriendo ──
redis-cli ping                    # Esperar: PONG

# ── Iniciar / Detener / Reiniciar (brew) ──
brew services start redis
brew services stop redis
brew services restart redis

# ── Ver info del servidor ──
redis-cli INFO server | head -15

# ── Ver todas las keys del proyecto ──
redis-cli KEYS '*'
# Típico output:
#   1) "drivers:geo"      ← coordenadas GEO de conductores
#   2) "drivers:status"   ← hash con estado online/offline/busy

# ── Limpiar TODO Redis (cuidado: borra todas las DBs) ──
redis-cli FLUSHALL
```

#### Comandos GEO (los que usa location-service)

```bash
# Agregar coordenada de un conductor
redis-cli GEOADD drivers:geo -99.1332 19.4326 "d1"
#                             ↑ lng    ↑ lat   ↑ memberId

# Ver posición de un conductor
redis-cli GEOPOS drivers:geo "d1"

# Buscar conductores en un radio de 5km desde un punto
redis-cli GEOSEARCH drivers:geo FROMLONLAT -99.1332 19.4326 BYRADIUS 5 km ASC COUNT 10

# Ver distancia entre dos conductores
redis-cli GEODIST drivers:geo "d1" "d2" km

# Eliminar un conductor del mapa
redis-cli ZREM drivers:geo "d1"
```

#### Comandos HASH (estado de conductores)

```bash
# Ver estado de un conductor
redis-cli HGET drivers:status "d1"

# Ver todos los estados
redis-cli HGETALL drivers:status

# Cambiar estado manualmente
redis-cli HSET drivers:status "d1" "online"
redis-cli HSET drivers:status "d1" "offline"

# Borrar estado de un conductor
redis-cli HDEL drivers:status "d1"
```

#### Locks distribuidos (los que usa matching-service)

```bash
# Simular un lock (como hace matching-service)
redis-cli SET lock:ride:abc123 "matching-1" NX PX 5000
#   NX  = solo si NO existe (evita doble asignación)
#   PX  = expira en 5000ms (auto-cleanup)

# Verificar si hay lock
redis-cli GET lock:ride:abc123

# Liberar lock manualmente
redis-cli DEL lock:ride:abc123
```

---

### 1.2 RabbitMQ

```bash
# ── Verificar si está corriendo ──
rabbitmqctl status 2>&1 | head -5
# O más simple, via Management API:
curl -s -o /dev/null -w "%{http_code}" http://guest:guest@localhost:15672/api/overview
# Esperar: 200

# ── Iniciar / Detener / Reiniciar (brew) ──
brew services start rabbitmq
brew services stop rabbitmq
brew services restart rabbitmq

# ── UI de Management (navegador) ──
# http://localhost:15672
# Usuario: guest  |  Password: guest
```

#### Comandos rabbitmqctl

```bash
# Listar colas
rabbitmqctl list_queues name messages_ready messages_unacknowledged consumers

# Listar exchanges
rabbitmqctl list_exchanges name type

# Listar bindings (qué colas escuchan qué routing keys)
rabbitmqctl list_bindings source_name routing_key destination_name

# Purgar una cola (vaciar mensajes sin procesarlos)
rabbitmqctl purge_queue location.q
rabbitmqctl purge_queue matching.q
rabbitmqctl purge_queue notification.q

# Eliminar una cola
rabbitmqctl delete_queue location.q
```

#### Consultas vía Management HTTP API (curl)

```bash
# Ver overview general
curl -s http://guest:guest@localhost:15672/api/overview | python3 -m json.tool

# Listar todas las colas con stats
curl -s http://guest:guest@localhost:15672/api/queues/%2F | \
  python3 -c "
import sys, json
for q in json.load(sys.stdin):
    print(f\"{q['name']:20s} ready={q['messages_ready']} unacked={q.get('messages_unacknowledged',0)} consumers={q['consumers']}\")
"

# Ver un exchange específico
curl -s http://guest:guest@localhost:15672/api/exchanges/%2F/uber.events | python3 -m json.tool

# Ver bindings del exchange uber.events
curl -s http://guest:guest@localhost:15672/api/exchanges/%2F/uber.events/bindings/source | \
  python3 -c "
import sys, json
for b in json.load(sys.stdin):
    print(f\"  {b['routing_key']:30s} → {b['destination']}\")
"

# Publicar un mensaje de prueba directamente en RabbitMQ
curl -s -u guest:guest -X POST http://localhost:15672/api/exchanges/%2F/uber.events/publish \
  -H "Content-Type: application/json" \
  -d '{
    "routing_key": "driver.status.changed",
    "payload": "{\"driverId\":\"d-test\",\"status\":\"online\"}",
    "payload_encoding": "string",
    "properties": {"delivery_mode": 2}
  }'
# Respuesta: {"routed":true} si hay cola que lo reciba
```

---

## 2. El Proyecto Mini-Uber

### 2.1 Levantar todo

```bash
# Prerequisitos: Redis y RabbitMQ corriendo (ver sección 1)

# Instalar dependencias (solo primera vez o cuando cambie package.json)
pnpm install

# Levantar TODOS los servicios + dashboard
pnpm dev

# O levantar solo el dashboard (si el backend ya está corriendo)
pnpm dashboard
```

### 2.2 Levantar servicios individualmente

```bash
pnpm --filter @mini-uber/ride-service dev           # Puerto 3001
pnpm --filter @mini-uber/location-service dev        # Puerto 3002
pnpm --filter @mini-uber/matching-service dev        # Puerto 3003
pnpm --filter @mini-uber/notification-service dev    # Puerto 3004
pnpm --filter @mini-uber/api-gateway dev             # Puerto 3000
pnpm --filter @mini-uber/dashboard dev               # Puerto 5173
```

### 2.3 URLs importantes

| Servicio          | URL                          |
|-------------------|------------------------------|
| API Gateway       | http://localhost:3000         |
| Dashboard         | http://localhost:5173         |
| RabbitMQ UI       | http://localhost:15672        |
| Redis             | localhost:6379 (redis-cli)   |

---

## 3. Probar el Flujo con curl

Estos comandos simulan lo que hace el dashboard pero desde la terminal.

### Paso 1: Poner un conductor online

```bash
curl -s -X POST http://localhost:3000/drivers/d1/online | python3 -m json.tool
# Esperar: { "ok": true, "status": "online" }
```

### Paso 2: Enviar ubicación del conductor

```bash
curl -s -X POST http://localhost:3000/drivers/d1/location \
  -H "Content-Type: application/json" \
  -d '{"lat": 19.4326, "lng": -99.1332}' | python3 -m json.tool
# Esperar: { "ok": true }
```

### Paso 3: Solicitar un viaje (pickup cerca del conductor)

```bash
curl -s -X POST http://localhost:3000/rides \
  -H "Content-Type: application/json" \
  -d '{"riderId": "rider-1", "pickup": {"lat": 19.4330, "lng": -99.1335}}' | python3 -m json.tool
# Esperar: { "id": "...", "status": "MATCHING", ... }
# ¡Guardar el "id" para los siguientes pasos!
```

### Paso 4: Consultar estado del viaje

```bash
# Reemplazar RIDE_ID con el id del paso anterior
curl -s http://localhost:3000/rides/RIDE_ID | python3 -m json.tool
# Si matching-service encontró conductor: status = "ASSIGNED"
# Si no encontró: status = "FAILED"
```

### Paso 5: Escuchar eventos SSE

```bash
# Esto abre una conexión que se queda escuchando (Ctrl+C para salir)
curl -N http://localhost:3000/rides/RIDE_ID/stream
# Verás eventos como:
#   event: connected
#   data: {"rideId":"..."}
#
#   event: ride.assigned
#   data: {"rideId":"...","driverId":"d1","etaSeconds":...}
```

### Health check

```bash
curl -s http://localhost:3000/health | python3 -m json.tool
# { "status": "ok", "service": "api-gateway" }
```

### Debug broker stats

```bash
curl -s http://localhost:3000/debug/broker | python3 -m json.tool
# Requiere: DEBUG_ROUTES=true en .env
```

---

## 4. Verificar Estado del Sistema (troubleshooting)

### Checklist rápido

```bash
echo "=== Redis ==="
redis-cli ping

echo "=== RabbitMQ ==="
curl -s -o /dev/null -w "HTTP %{http_code}\n" http://guest:guest@localhost:15672/api/overview

echo "=== API Gateway ==="
curl -s -o /dev/null -w "HTTP %{http_code}\n" http://localhost:3000/health

echo "=== Ride Service ==="
curl -s -o /dev/null -w "HTTP %{http_code}\n" http://localhost:3001/health 2>/dev/null || echo "NOT RUNNING"

echo "=== Colas RabbitMQ ==="
rabbitmqctl list_queues name messages_ready consumers 2>/dev/null
```

### Problemas comunes

| Problema | Causa probable | Solución |
|----------|---------------|----------|
| `ECONNREFUSED :5672` | RabbitMQ no está corriendo | `brew services start rabbitmq` |
| `ECONNREFUSED :6379` | Redis no está corriendo | `brew services start redis` |
| Ride se queda en MATCHING | matching-service no está corriendo, o no hay drivers online cerca | Verificar que matching-service corre y que hay un driver online con ubicación cercana |
| SSE no recibe eventos | notification-service no está corriendo | Verificar que notification-service corre |
| `/debug/broker` retorna 404 | `DEBUG_ROUTES` no está habilitado | Poner `DEBUG_ROUTES=true` en `.env` y reiniciar |
| Colas con 0 consumers | Los servicios backend no están corriendo | `pnpm dev` para levantar todo |

### Limpiar estado para empezar de cero

```bash
# 1. Limpiar Redis (ubicaciones + estados de drivers)
redis-cli DEL drivers:geo drivers:status

# 2. Purgar colas de RabbitMQ
rabbitmqctl purge_queue location.q
rabbitmqctl purge_queue matching.q
rabbitmqctl purge_queue notification.q

# 3. Borrar base de datos SQLite
rm -f data/uber.sqlite

# 4. Reiniciar servicios
# Ctrl+C en la terminal de pnpm dev, y luego:
pnpm dev
```

---

## 5. Comandos de Desarrollo

```bash
# Build de todos los paquetes
pnpm build

# Limpiar artefactos (dist/ + data/)
pnpm clean

# Ver logs de un servicio específico al correr con concurrently:
# Los logs tienen prefijo de color:
#   [ride]         → ride-service
#   [location]     → location-service
#   [matching]     → matching-service
#   [notification] → notification-service
#   [gateway]      → api-gateway
#   [dashboard]    → dashboard (Vite)
```

---

## 6. Referencia Rápida de Routing Keys

| Routing Key              | Publicado por       | Consumido por                     | Descripción                       |
|--------------------------|---------------------|-----------------------------------|-----------------------------------|
| `driver.location.updated`| api-gateway         | location-service                  | Conductor envió nueva ubicación   |
| `driver.status.changed`  | api-gateway         | location-service                  | Conductor cambió online/offline   |
| `ride.requested`         | ride-service        | matching-service                  | Pasajero solicitó un viaje        |
| `ride.assigned`          | matching-service    | notification-service, ride-service| Viaje asignado a un conductor     |
| `ride.failed`            | matching-service    | notification-service, ride-service| No se encontró conductor          |

### Colas y sus bindings

| Cola              | Binding Keys                               | Servicio            |
|-------------------|--------------------------------------------|---------------------|
| `location.q`      | `driver.location.updated`, `driver.status.changed` | location-service   |
| `matching.q`      | `ride.requested`                           | matching-service    |
| `notification.q`  | `ride.*`                                   | notification-service|
