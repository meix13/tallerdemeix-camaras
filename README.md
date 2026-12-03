# El Taller de Meix — Cámaras y Salas Privadas (`tallerdemeix-camaras`)

Módulo para **Foundry VTT (v12 / v13 / v14)** que amplía y transforma la experiencia de vídeo y cámaras de tu mesa: lleva las cámaras al **centro de la pantalla** con estética de fotografías **Polaroid envejecidas**, permite crear **Salas Privadas instantáneas**, redimensionar libremente la barra lateral y **sacar las cámaras a una Ventana Externa** para arrastrarlas a un segundo monitor.

Diseñado para trabajar junto a **[El Taller de Meix — LiveKit A/V](https://tallerdemeix.com)** (`tallerdemeix-livekit`), aunque también es compatible con WebRTC nativo de Foundry.

## Características principales

1. **Modo Conversación al Centro (estética Polaroid):**
   - El Máster alterna las cámaras de todos los jugadores entre la barra normal y el centro de la pantalla (con botón flotante, barra de herramientas de escena o atajo `Alt + C`).
   - Entra en **Pantalla Completa** plegando el sidebar derecho (desplegable encima en cualquier momento) con escalado inteligente sin recortes (`4:3` o `16:9`).
   - Dos distribuciones: **Cuadrícula** y **Destacar Orador** (manual hasta 2 protagonistas o automático por voz con retardos configurables).
2. **Ventana Externa para 2º Monitor (para Máster y jugadores):**
   - Cualquier participante puede abrir las cámaras en una ventana independiente con la **misma estética Polaroid**, arrastrarla a un segundo monitor y maximizarla sin reconectar ni duplicar ancho de banda.
   - Permite **destacar localmente a 1 o 2 personas** (solo para ti, sin afectar al resto de la mesa), cambiar proporción `4:3 / 16:9`, poner Pantalla Completa y ocultar las cámaras en la ventana principal de Foundry.
3. **Salas Privadas instantáneas (Máster + X jugadores):**
   - Crea conversaciones privadas con un clic sin desconectar LiveKit: el grupo privado solo se ve y escucha entre sí mientras el resto sigue hablando con normalidad en la Sala Principal.
4. **Barra lateral redimensionable en Modo Normal:**
   - Tirador lateral de arrastre y ajuste deslizante (`160px` a `580px`) con scroll vertical suave.

## Instalación

Disponible para suscriptores en **[https://tallerdemeix.com](https://tallerdemeix.com)**.
Copia tu URL personal de manifiesto desde tu panel de suscriptor y pégala en Foundry VTT → *Add-on Modules → Install Module → Manifest URL*.
