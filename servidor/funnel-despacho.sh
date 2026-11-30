#!/bin/sh
# Despacho en https://despacho.<tu-tailnet>.ts.net (puerto 443), para redes que solo dejan salir por el 443 (la de la empresa).
# Es un segundo «equipo» de Tailscale en Docker que solo reenvía al motor (127.0.0.1:8791). El 443 del propio servidor
# sigue igual y solo dentro de Tailscale (matinal, /api, /atgo/, /youtube): abrirlo a internet las haría públicas.
# Primera vez:  TS_AUTHKEY=tskey-auth-... sh servidor/funnel-despacho.sh   (clave de un solo uso del panel de Tailscale)
# Después (para actualizar o recrearlo): sh servidor/funnel-despacho.sh   (el estado queda en ~/.despacho/tailscale-despacho)
set -eu
PUERTO=${PUERTO:-8791}
IMAGEN=tailscale/tailscale:v1.104.7
NOMBRE=despacho-tailscale
DIR="$HOME/.despacho/tailscale-despacho"   # estado del nodo: fuera del repositorio
SOCK=/tmp/tailscaled.sock
mkdir -p "$DIR"; chmod 700 "$DIR"
# Funnel en el 443 del nodo «despacho», todo hacia el motor
cat > "$DIR/serve.json" <<EOF
{"TCP":{"443":{"HTTPS":true}},"Web":{"\${TS_CERT_DOMAIN}:443":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:$PUERTO"}}}},"AllowFunnel":{"\${TS_CERT_DOMAIN}:443":true}}
EOF
if [ ! -s "$DIR/tailscaled.state" ] && [ -z "${TS_AUTHKEY:-}" ]; then
  echo "Falta la clave: crea una en https://login.tailscale.com/admin/settings/keys (de un solo uso) y ejecuta:"
  echo "  TS_AUTHKEY=tskey-auth-... sh $0"; exit 1
fi
arrancar() {   # $1: clave (vacía = sin clave, con el estado guardado)
  docker rm -f "$NOMBRE" >/dev/null 2>&1 || true
  # Red del servidor (llega a 127.0.0.1) y modo usuario, en otro puerto UDP para no chocar con el Tailscale del servidor
  docker run -d --name "$NOMBRE" --restart unless-stopped --network host \
    -e TS_HOSTNAME=despacho -e TS_STATE_DIR=/var/lib/tailscale -e TS_USERSPACE=true -e TS_SOCKET=$SOCK \
    -e TS_SERVE_CONFIG=/config/serve.json -e TS_AUTH_ONCE=true -e TS_TAILSCALED_EXTRA_ARGS=--port=41642 \
    ${1:+-e TS_AUTHKEY="$1"} \
    -v "$DIR:/var/lib/tailscale" -v "$DIR/serve.json:/config/serve.json:ro" "$IMAGEN" >/dev/null
}
esperar() {
  i=0
  while [ $i -lt 40 ]; do
    if docker exec "$NOMBRE" tailscale --socket=$SOCK status --json 2>/dev/null | grep -q '"BackendState": "Running"'; then return 0; fi
    i=$((i + 1)); sleep 3
  done
  echo "El nodo no ha arrancado. Mira: docker logs $NOMBRE | tail -20"; exit 1
}
arrancar "${TS_AUTHKEY:-}"
esperar
# Con la sesión ya guardada, se rehace sin la clave (no queda en la configuración del contenedor)
if [ -n "${TS_AUTHKEY:-}" ]; then arrancar ""; esperar; fi
DOM=$(docker exec "$NOMBRE" tailscale --socket=$SOCK status --json | sed -n 's/.*"DNSName": "\([^"]*\)\.".*/\1/p' | head -1)
echo
echo "Listo. En Despacho › ⚙ › Servidor pon como dirección:"
echo "  https://$DOM"
echo "(la clave de acceso es la misma de siempre)"
