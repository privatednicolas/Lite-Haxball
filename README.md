<div align="center">

# Haxball Lite

**[English](#english) · [Español](#español)**

![Electron](https://img.shields.io/badge/Electron_22-2B2E3A?style=flat&logo=electron&logoColor=9FEAF9)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat&logo=nodedotjs&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat&logo=javascript&logoColor=black)
![NSIS](https://img.shields.io/badge/NSIS_Installer-004680?style=flat)
![Chromium](https://img.shields.io/badge/Chromium_Flags-4285F4?style=flat&logo=googlechrome&logoColor=white)

**High-performance Electron desktop client for HaxBall · Cliente Electron de alto rendimiento para HaxBall**

</div>

---

## English

Three builds of a desktop client for [HaxBall](https://www.haxball.com), each tuned for a different performance profile. The goal was to get input lag as close to zero as possible on low-spec hardware, without touching the game's own source code.

### Builds

| Build | Description | Chromium flags |
|-------|-------------|----------------|
| **BPC** | Best Performance Config — baseline optimized build | `--disable-gpu-vsync` `--ignore-gpu-blocklist` `--enable-zero-copy` |
| **NUFPS** | No Uncapped FPS — GPU in-process, no sandbox | `--in-process-gpu` `--disable-gpu-sandbox` |
| **UFPS** | Uncapped FPS — no frame rate limit | `--disable-frame-rate-limit` `--in-process-gpu` `--disable-gpu-sandbox` |

### Features

- **`haxopt.js` module** — keydown deduplication with a 6 ms window using `performance.now()`, preventing duplicate inputs from reaching the game
- **Local HTTP server** — serves `game-min.js` from disk to avoid CORS issues without modifying the game's source code
- **Bilingual NSIS installer** (Spanish / English) generated with electron-builder, producing a standard `.exe`
- **Extension system** — modular JS extensions loaded at runtime:
  - Spotify integration
  - Stretched screen mode
  - Custom header
  - Ad blocker

### Project Structure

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

### Run Locally

```bash
cd builds/BPC   # or NUFPS or UFPS
npm install
npm start
```

### Build Installer

```bash
npm run build
```

Outputs an NSIS `.exe` installer to `dist/`.

### How it works

HaxBall runs entirely in a browser tab. Wrapping it in Electron allows fine-grained control over Chromium's rendering pipeline — flags like `--disable-gpu-vsync` and `--disable-frame-rate-limit` unlock behavior that isn't possible in a standard browser. The local HTTP server lets the client intercept and serve the game script, enabling extensions and patches without touching the original hosted file.

### Tech

Electron · Node.js · electron-builder · Chromium flags · NSIS

---

## Español

Tres builds de un cliente de escritorio para [HaxBall](https://www.haxball.com), cada uno optimizado para un perfil de rendimiento distinto. El objetivo fue reducir el input lag al mínimo posible en hardware de gama baja, sin modificar el código fuente del juego.

### Builds disponibles

| Build | Descripción | Flags de Chromium |
|-------|-------------|-------------------|
| **BPC** | Best Performance Config — configuración base optimizada | `--disable-gpu-vsync` `--ignore-gpu-blocklist` `--enable-zero-copy` |
| **NUFPS** | No Uncapped FPS — GPU en proceso, sin sandbox | `--in-process-gpu` `--disable-gpu-sandbox` |
| **UFPS** | Uncapped FPS — sin límite de frame rate | `--disable-frame-rate-limit` `--in-process-gpu` `--disable-gpu-sandbox` |

### Características

- **Módulo `haxopt.js`** — deduplicación de keydown en una ventana de 6 ms con `performance.now()`, evitando que inputs duplicados lleguen al juego
- **Servidor HTTP local** — sirve `game-min.js` desde disco para evitar problemas de CORS sin modificar el código fuente del juego
- **Instalador NSIS bilingüe** (español / inglés) generado con electron-builder, produce un `.exe` estándar
- **Sistema de extensiones** — módulos JS cargados en tiempo de ejecución:
  - Integración con Spotify
  - Modo pantalla estirada
  - Header personalizado
  - Bloqueo de ads

### Estructura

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

### Ejecutar localmente

```bash
cd builds/BPC   # o NUFPS o UFPS
npm install
npm start
```

### Compilar instalador

```bash
npm run build
```

Genera un instalador `.exe` NSIS en `dist/`.

### Cómo funciona

HaxBall corre completamente en una pestaña del navegador. Empaquetarlo en Electron permite controlar el pipeline de renderizado de Chromium con precisión — flags como `--disable-gpu-vsync` y `--disable-frame-rate-limit` desbloquean comportamientos imposibles de lograr en un navegador estándar. El servidor HTTP local permite interceptar y servir el script del juego, habilitando extensiones y patches sin tocar el archivo original hospedado.

### Tecnologías

Electron · Node.js · electron-builder · Chromium flags · NSIS

---

<div align="center">
MIT License · Made by <a href="https://github.com/privatednicolas">privatednicolas</a>
</div>
