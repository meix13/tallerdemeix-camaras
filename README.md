# El Taller de Meix — Cámaras y Salas Privadas (`tallerdemeix-camaras`)

Módulo para **Foundry VTT (v12 / v13 / v14)** que transforma por completo la experiencia de vídeo y cámaras de tu mesa: **8 temas visuales integrados** (+ editor de marcos PNG personalizados por PJ y GM), **cámaras flotantes** arrastrables sobre el tablero, **Modo Conversación al centro**, **Ventana Externa para 2º monitor** y **Salas Privadas instantáneas** sin desconectar LiveKit.

Diseñado para trabajar junto a **[El Taller de Meix — LiveKit A/V](https://tallerdemeix.com)** (`tallerdemeix-livekit`), y compatible también con WebRTC nativo de Foundry.

---

## Capturas en acción

| Modo Conversación (Cuadrícula) | Modo Destacar Orador |
| :---: | :---: |
| ![Modo Conversación Cuadrícula](docs/images/00a-modo-conversacion-cuadricula.jpg) | ![Modo Destacar Orador](docs/images/00b-modo-destacar-orador.jpg) |

| Ventana Externa (2º Monitor) |
| :---: |
| ![Ventana Externa](docs/images/00c-ventana-externa-segundo-monitor.jpg) |

---

## Temas visuales incluidos

Incluye **temas visuales completos** listos para elegir en 1 clic (tanto en la barra lateral, en cámaras flotantes, en el Modo Conversación como en la Ventana Externa), además de un **Editor de Marcos PNG** para subir marcos transparentes distintos para cada jugador y el Máster:

> **Diferencia entre la edición pública (Foundry VTT / GitHub) y la descarga desde El Taller de Meix:**
> - **Edición pública (GitHub / Foundry VTT):** Todos los marcos integrados están construidos **100% en CSS y SVG vectorial** (sin imágenes generadas por IA) para cumplir íntegramente la política de contenido visual de Foundry VTT, e incluye la plantilla `800×600 px` para que subas tus propios marcos PNG.
> - **Descarga desde [El Taller de Meix](https://tallerdemeix.com):** Incluye además los **7 marcos ilustrados en PNG** (generados con apoyo de IA y retocados manualmente) listos para usar.

| Polaroid | Fantasía Medieval |
| :---: | :---: |
| ![Tema Polaroid](docs/images/01-polaroid.jpg) | ![Tema Fantasía Medieval](docs/images/02-fantasia-medieval.jpg) |

| Sci-Fi / Cyberpunk | Clásico Madera |
| :---: | :---: |
| ![Tema Sci-Fi](docs/images/03-scifi-cyberpunk.jpg) | ![Tema Clásico Madera](docs/images/04-clasico-madera.jpg) |

| Expediente Confidencial | Cámara de Seguridad (VHS) |
| :---: | :---: |
| ![Tema Expediente Confidencial](docs/images/05-expediente-confidencial.jpg) | ![Tema Cámara de Seguridad](docs/images/06-camara-seguridad-vhs.jpg) |

| Credencial de Agentes | Supervivientes |
| :---: | :---: |
| ![Tema Credencial de Agentes](docs/images/07-credencial-agentes.jpg) | ![Tema Supervivientes](docs/images/08-supervivientes.jpg) |

---

## Características principales

1. **8 Temas visuales + Editor de Marcos PNG por PJ y GM:**
   - Cambia al instante entre *Polaroid, Fantasía Medieval, Sci-Fi, Clásico Madera, Expediente Confidencial, Cámara de Seguridad (VHS), Credencial de Agentes* y *Supervivientes*, o sube tus propios marcos PNG transparentes (`800×600 px`) individuales por personaje.
   - Retrato de personaje opcional en esquina (circular, cuadrado o PNG sin borde).
2. **Cámaras Flotantes sobre el tablero:**
   - Saca cualquier cámara de la barra lateral, arrástrala libremente, redimensiónala a mano o por ancho exacto en píxeles (con botones **Aplicar a todas** e **Igualar a la del GM**). Al sacar todas las cámaras, la barra lateral se oculta automáticamente.
3. **Modo Conversación al Centro:**
   - Alterna entre la barra normal y el centro de pantalla (`Alt + C`, barra de herramientas *El Taller de Meix* o píldora flotante del GM) en modo **Cuadrícula** o **Destacar Orador** (manual o automático por voz).
4. **Ventana Externa para 2º Monitor (para Máster y jugadores):**
   - Lleva las cámaras a una ventana independiente con la misma estética y temas, con modo **Cuadrícula** o **Lienzo libre**, proporción `4:3 / 16:9`, destacar localmente a 1 o 2 personas y ocultar las cámaras en Foundry sin reconectar ni duplicar ancho de banda.
5. **Salas Privadas instantáneas (Máster + X jugadores):**
   - Crea conversaciones privadas en 1 clic sin desconectar LiveKit, conservando intactos los volúmenes individuales configurados en Foundry.

---

## Instalación

- **Foundry VTT / GitHub (Gratis, 100% CSS/SVG sin assets IA):** Instálalo desde el directorio de módulos de Foundry VTT o usando el manifiesto público de GitHub:  
  `https://github.com/meix13/tallerdemeix-camaras/releases/latest/download/module.json`
- **El Taller de Meix (con marcos PNG ilustrados):** Disponible desde tu Área Privada en **[https://tallerdemeix.com](https://tallerdemeix.com)**.
