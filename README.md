# Nexo 46 · Turnos fijos

Demo de reservas para el club: turnos fijos semanales (ej. lunes y jueves 20:00) para un grupo de 4,
donde **cada fecha se paga entera, en un solo pago**, y el turno queda registrado recién cuando está pago.
Incluye el panel de la dueña con quién debe, la agenda y los ajustes.

> Demo: los pagos son simulados y los datos se guardan en el navegador (localStorage).

## Correr

```bash
npm install
npm run dev          # desarrollo
npm run build        # producción en dist/
npm run build:single # un solo index.html para compartir
```

## Turno real (etapa 2, solo pruebas)

`/turno/` y `/personal/` son las pantallas conectadas a un servidor y una base compartida. La demo no cambia.
Cómo funciona, cómo probarlo y qué claves lleva: [servidor/README.md](servidor/README.md).

## Stack
React 18 + TypeScript + Vite, GSAP para animaciones, lucide-react para íconos.

## Pendiente con la clienta
- Qué pasa si uno de los 4 no paga (en Ajustes hay tres políticas para elegir).
- Precio real del turno y plazo de pago.
- Integración real con Mercado Pago (un link de pago por jugador y fecha, o débito automático semanal).

## Skills incluidas
En `.claude/skills`: frontend-design (Anthropic), gsap-* (GreenSock), ui-ux-pro-max, emil-design-eng,
mobile-native, web-design-guidelines y las de Laplace (frontend y QA).
