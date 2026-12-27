#!/usr/bin/env python3
"""Genera index.html de la app instalable a partir de app/index.html (la versión de Claude).
Uso: python3 build.py ruta/a/app/index.html"""
import re, sys, pathlib
src = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else 'src/index.html').read_text(encoding='utf-8')
out = src
# 1) quitar el script de recarga en caliente propio de Claude
out, n = re.subn(r'<script type="module">const h=self\.claude\?\.hot.*?</script>\s*', '', out, flags=re.S)
assert n == 1, 'hot script not found'
# 2) cabecera de app instalable + Firebase + puente
head = '''<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icons/icon-192-teja.png">
<link rel="apple-touch-icon" href="icons/apple-touch-icon-teja.png">
<meta name="theme-color" content="#b4532f">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Coche">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<script src="vendor/firebase-app-compat.js"></script>
<script src="vendor/firebase-auth-compat.js"></script>
<script src="vendor/firebase-firestore-compat.js"></script>
<script src="firebase-config.js"></script>
<script src="shim.js"></script>
'''
out = out.replace('</title>\n', '</title>\n' + head, 1)
assert 'shim.js' in out
# 3) respetar la zona segura del iPhone a pantalla completa y no dejar ampliar la página
out = out.replace('name="viewport" content="width=device-width,initial-scale=1"', 'name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover"', 1)
out = out.replace('main{max-width:1100px;margin:0 auto;padding:12px}', 'main{max-width:1100px;margin:0 auto;padding:12px;padding-top:max(12px,env(safe-area-inset-top));padding-bottom:max(12px,env(safe-area-inset-bottom))}', 1)
pathlib.Path('index.html').write_text(out, encoding='utf-8')
print('index.html', len(out))
