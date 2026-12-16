#!/usr/bin/env bash
# Copia los módulos de lib/ que usa el servidor a supabase/functions/_shared/ (byte a byte).
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p supabase/functions/_shared
for n in precio envio pedido pagos arrepentimiento consulta validacion carrito filas email servidor-pago servidor-arrepentimiento db-pedidos; do
  [ -f "lib/$n.mjs" ] && cp "lib/$n.mjs" "supabase/functions/_shared/$n.mjs"
done
echo "compartido: copiado"
