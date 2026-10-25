# Maratón Clásico - Videojuego por Equipos (5 integrantes)
**Dominio:** [maraton.ederbravo.com](https://maraton.ederbravo.com)

Videojuego web en tiempo real basado en el clásico juego de mesa mexicano *Maratón*, adaptado para eventos competitivos donde los participantes juegan en escuadras de 5 integrantes contra su némesis común: **La Ignorancia**.

---

## 🎯 Dinámica para Equipos de 5 Personas

1. **Pantalla Principal (Proyector/TV):** Muestra el tablero de 42 KM, dados 3D animados, reloj de tensión y la posición de todos los peones y La Ignorancia.
2. **Control Móvil (Smartphones):** Cada uno de los 5 integrantes ingresa escaneando el código QR de la pantalla principal.
3. **Pizarra de Deliberación en Vivo:** Cuando se lanza la pregunta, cada integrante vota por una opción y los compañeros ven los votos de sus aliados en tiempo real.
4. **Vocero / Capitán Rotativo:** En cada ronda, el rol de confirmar la respuesta del equipo rota automáticamente entre los 5 integrantes para que todos tengan protagonismo.
5. **Comodines de Equipo:**
   - 🛡️ *Freno a la Ignorancia:* Hace retroceder 2 KM a La Ignorancia.
   - ⚡ *Zancada Doble:* Duplica los KM en disputa (¡cuidado: si fallan, la Ignorancia avanza el doble!).
   - 🎯 *50/50:* Elimina 2 opciones erróneas.
   - 🔄 *Relevo de Pregunta:* Cambia la pregunta si la categoría no es su fuerte.
6. **Modo Mesa Tradicional:** Interfaz para moderador con control manual de kilómetros y lector de preguntas con respuestas resaltadas.

---

## 🚀 Arquitectura Técnica

- **Backend:** Node.js 22 LTS + Express + Socket.IO en contenedor Docker.
- **Audio:** Sintetizador procedural Web Audio API (cero latencia, sin archivos de audio externos).
- **Red:** Red interna `edge`, sin puertos expuestos al host.
- **Ingreso:** Caddy Ingress en `maraton.ederbravo.com`.
- **Datos Persistentes:** `/srv/data/maraton`.
- **Salud:** Endpoint `GET /healthz`.

---

## 🛠️ Comandos de Operación

```bash
# Iniciar stack
sudo docker compose up -d --build

# Ver logs
sudo docker compose logs -f

# Pruebas unitarias
node --test test/*.test.js
```
