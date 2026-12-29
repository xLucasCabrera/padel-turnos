---
name: cambios-de-base-sin-perder-datos
description: Cambiar tablas o datos guardados por pasos que se pueden comprobar, sin perder información ni cortar la app. Usar al agregar, renombrar, borrar o convertir columnas, tablas o índices de una base que ya tiene datos.
---

# Cambios de base sin perder datos

El código se vuelve atrás; un dato borrado, no.

## Reglas

- **Todo cambio es una migración guardada en el repo.** Nada a mano en la base publicada.
- **Una migración que ya corrió no se edita.** Se corrige con otra nueva.
- **La forma y los datos van en migraciones separadas.** Mezcladas, tardan más y se recuperan peor.
- **Cada una dice cómo se vuelve atrás,** o que no se puede y qué se hace en ese caso.
- Usá la herramienta de migraciones del proyecto. Si no hay, proponela; no la sumes por tu cuenta.

## Renombrar, cambiar un tipo o borrar

Nunca de una sola vez: por un rato conviven la versión vieja de la app y la nueva.

1. **Sumar** la columna o tabla nueva, que acepte vacío o tenga un valor inicial.
2. **Escribir en las dos** desde la app.
3. **Copiar lo viejo** por tandas, que se pueda cortar y retomar sin duplicar.
4. **Comparar:** cantidad de filas, vacíos y valores distintos. Se sigue solo con cero diferencias, o con cada una explicada.
5. **Leer de la nueva.**
6. **Borrar la vieja** en otra entrega, cuando pasó el plazo para volver atrás y nada la usa.

Antes de borrar, buscá quién la usa: código, vistas, funciones, permisos por fila, informes y tareas programadas.

## Lo que traba una base con datos

- Una columna obligatoria sin valor inicial falla si ya hay filas.
- Un cambio de tipo puede reescribir la tabla entera y frenar la app.
- En PostgreSQL, un índice sobre una tabla grande va con `CREATE INDEX CONCURRENTLY`, fuera de una transacción. Poné un `lock_timeout` corto: mejor que falle a que espere trabando a todos.
- Mirá la documentación de la versión que usa el proyecto. No todas se comportan igual.

## La prueba

En una copia, nunca en la base publicada:

- con datos viejos y raros: vacíos, repetidos, textos largos, fechas de otro formato;
- con una cantidad de filas parecida a la real, anotando cuánto tarda;
- cortada por la mitad y vuelta a correr;
- con la versión vieja de la app funcionando sobre la base ya cambiada;
- volviendo atrás, si dijiste que se puede.

Los datos de prueba se inventan. No copies datos personales.

## Antes de tocar la base publicada

Un respaldo que se restauró de verdad, el resultado de la prueba y el **OK de Lucas para ese cambio**. Sin las tres cosas, se entrega la migración y no se corre.

## Qué entregás

Los pasos con su migración, qué se comprueba entre uno y otro, cuánto tardó en la copia, cómo se vuelve atrás y qué paso queda para otra entrega.

## De dónde sale

Adaptada para Laplace de `database-migrations`, de Affaan Mustafa ([ECC](https://github.com/affaan-m/ECC), MIT).
