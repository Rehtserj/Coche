# Coche

App para apuntar la gasolina y los gastos de los coches. Se instala en el móvil y guarda los datos en Firebase, compartidos entre dos cuentas.

- `index.html` se genera con `python3 build.py <ruta a la versión de Claude>/index.html`.
- `shim.js` conecta la app con Firebase y con el lector de fotos de Claude.
- `firebase-config.js` lleva la configuración web del proyecto de Firebase. No es secreta.
- `firestore.rules` son las reglas que hay que pegar en Firestore, con los dos emails.
- `vendor/` contiene Firebase 13.5.1 (compat), copiado de npm.

Fotos: el botón **Fotos** abre el lector en Claude. Allí pulsas **Copiar datos**, vuelves a la app y pulsas **Pegar**.
