# Haxball Lite — Clientes Electron de alto rendimiento

Tres builds de un cliente de escritorio para HaxBall optimizados para distintos perfiles de rendimiento.

## Builds disponibles

| Build | Descripción | Flags de Chromium |
|-------|-------------|-------------------|
| **BPC** | Best Performance Config — configuración base optimizada | `--disable-gpu-vsync`, `--ignore-gpu-blocklist`, `--enable-zero-copy` |
| **NUFPS** | No Uncapped FPS — GPU en proceso, sin sandbox | `--in-process-gpu`, `--disable-gpu-sandbox` |
| **UFPS** | Uncapped FPS — sin límite de frame rate | `--disable-frame-rate-limit`, `--in-process-gpu`, `--disable-gpu-sandbox` |

## Características

- Módulo `haxopt.js`: deduplicación de keydown en ventana de 6 ms con `performance.now()`
- Servidor HTTP local para servir `game-min.js` desde disco y evitar CORS sin tocar el código del juego
- Instalador NSIS bilingüe (español / inglés) generado con electron-builder
- Extensiones: integración con Spotify, pantalla estirada, header personalizado, bloqueo de ads

## Estructura

```
builds/
├── BPC/        ← Best Performance Config
├── NUFPS/      ← No Uncapped FPS
└── UFPS/       ← Uncapped FPS
    ├── main.js
    ├── preload.js
    ├── game-min.js
    ├── package.json
    └── extensions/
```

## Ejecutar localmente

```bash
cd builds/BPC   # o NUFPS o UFPS
npm install
npm start
```

## Compilar instalador

```bash
npm run build
```

Genera un instalador `.exe` NSIS en `dist/`.

## Tecnologías

Electron · Node.js · electron-builder · Chromium flags · NSIS
