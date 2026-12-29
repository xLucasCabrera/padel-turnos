---
name: lista-para-publicarse
description: Decidir si una app está lista para publicarse y qué la frena, con evidencia del propio proyecto. Usar antes de publicar por primera vez, de cobrar, de abrir cuentas o de un cambio grande.
---

# ¿Está lista para publicarse?

Pruebas en verde quiere decir que pasó lo que alguien pensó en probar. Esta revisión busca lo que nadie probó.

## Reglas

- **Evidencia propia:** código, configuración, pruebas y registros del proyecto. No subas nada a un analizador de afuera.
- **Solo lectura.** No publiques, no toques la configuración ni arregles acá.
- Anotá el commit que miraste. Si cambia, lo afectado se mira otra vez.
- Un secreto encontrado no se copia: se dice dónde está.

## Qué mirar

| Tema | Preguntas |
| --- | --- |
| **Seguridad** | ¿Cada ruta privada comprueba quién sos y si ese dato es tuyo, del lado del servidor? ¿Hay claves en el código o en lo que llega al navegador? |
| **Datos** | ¿Las migraciones se probaron con datos viejos? ¿Hay un respaldo que se haya restaurado? |
| **Pagos y avisos de afuera** | ¿Se comprueba la firma? ¿El mismo aviso dos veces cobra o entrega dos veces? ¿Y si llega tarde o en otro orden? |
| **Funcionamiento** | ¿Cómo se vuelve a la versión anterior? ¿Quién se entera si se cae, y cómo? ¿Qué pasa si no contesta un servicio externo? |
| **Uso** | ¿El recorrido principal anda de punta a punta, con errores y sin datos? ¿Se entiende qué pasó cuando algo falla? |

Mirá solo lo que el proyecto tiene. Si algo no aplica, decilo.

## Lo que frena

Con uno solo, el veredicto es **no está lista**:

- una ruta con datos privados sin control de acceso;
- una clave expuesta;
- un aviso de pago que, repetido, cobra o entrega dos veces;
- una migración que puede perder datos, sin respaldo comprobado;
- ninguna forma probada de volver atrás;
- el recorrido principal roto.

## Qué entregás

1. **Veredicto:** lista, lista con condiciones o no está lista. Sin puntaje: un 82 no dice qué hacer.
2. **Lo que frena,** con archivo, cómo se reproduce y qué lo destraba.
3. **Lo importante que no frena.**
4. **Qué comprobaste** y con qué salida, y **qué no pudiste comprobar.** Lo que falta no cuenta como aprobado.
5. **El próximo paso,** uno solo.

Publicar lo decide Lucas.

## De dónde sale

Adaptada para Laplace de `production-audit`, de Affaan Mustafa ([ECC](https://github.com/affaan-m/ECC), MIT).
