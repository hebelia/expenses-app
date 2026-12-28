#!/usr/bin/env bash
# Prepara una versión para publicar: copia el instalador firmado y actualiza version.json y el enlace del README.
# No borres los instaladores anteriores: un móvil puede haber encontrado esa versión y descargarla más tarde.
# Uso: ./publicar.sh <app-release.apk> "Qué cambió, en una frase"
set -euo pipefail
cd "$(dirname "$0")"
aapt2=$(ls "$ANDROID_HOME"/build-tools/*/aapt2 | tail -1)
datos=$("$aapt2" dump badging "$1" | sed -n 1p)
codigo=$(sed -E "s/.*versionCode='([0-9]+)'.*/\1/" <<<"$datos")
nombre=$(sed -E "s/.*versionName='([^']+)'.*/\1/" <<<"$datos")
archivo="mis-gastos-$nombre.apk"
cp "$1" "instalador/$archivo"
python3 - "$codigo" "$nombre" "$archivo" "$2" <<'PY'
import hashlib, json, re, sys
codigo, nombre, archivo, novedades = sys.argv[1:]
huella = hashlib.sha256(open('instalador/' + archivo, 'rb').read()).hexdigest()
json.dump({'codigo': int(codigo), 'nombre': nombre, 'archivo': archivo, 'sha256': huella, 'novedades': novedades},
          open('instalador/version.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
readme = open('README.md', encoding='utf-8').read()
open('README.md', 'w', encoding='utf-8').write(re.sub(r'instalador/mis-gastos-[\w.-]+?\.apk', 'instalador/' + archivo, readme))
PY
echo "Lista la versión $nombre ($codigo)."
