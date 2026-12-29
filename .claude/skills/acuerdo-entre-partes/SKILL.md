---
name: acuerdo-entre-partes
description: Acordar en un solo archivo los datos que se pasan dos partes (pantalla y servidor, dos servicios, un programa y su archivo) antes de programar cualquiera de las dos. Usar cuando las hacen personas o encargos distintos, o cuando los campos ya se desencontraron alguna vez.
---

# Primero el acuerdo entre partes

Cada parte pasa sus propias pruebas y juntas no andan: una manda `user_name` y la otra espera `userName`. Se evita con un solo acuerdo escrito, contra el que se prueban las dos.

No hace falta si las dos partes son del mismo módulo, cambian juntas y nadie más las usa. Ahí alcanza con un tipo compartido.

## 1. Un solo lugar

Un archivo del repositorio, que un programa pueda leer. Usá el formato que ya tenga el proyecto; si no tiene, JSON Schema, u OpenAPI si es una API web. No sumes una librería solo para esto.

Los mismos datos no se vuelven a escribir en un documento, en los ejemplos y en el código. Si cada copia cambia sola, ninguna manda.

Anotá quién lo usa, quién lo cumple y quién aprueba un cambio.

## 2. Empezá por quien lo usa

Preguntá qué tiene que mostrar o hacer, no qué hay en la base:

- Qué datos necesita de verdad. Lo mínimo.
- Qué significa que falte, que esté vacío y que sea `null`. Son tres cosas.
- Los identificadores van como texto: un número grande se redondea en JavaScript.
- La plata, con su moneda y sin decimales flotantes; las fechas, con su zona horaria.
- Qué valores puede tomar cada lista cerrada y qué hacer con uno desconocido.
- Qué errores hay y cuáles cambian lo que ve la persona.

Una fila de la base no es un acuerdo: deja a la vista nombres internos y ata la pantalla a la base.

## 3. Las dos partes se prueban contra el mismo archivo

- Los datos de ejemplo de la pantalla salen del acuerdo o se validan con él.
- El servidor prueba **la respuesta que sale de verdad**, ya convertida a JSON. Los tipos solos no alcanzan: se pueden forzar.
- Se prueba cada camino distinto: éxito, cada error, lista vacía, campos en `null` y modo de prueba. El modo de prueba es el que más se olvida.
- Al final, un recorrido completo con las dos partes juntas.

## 4. Para cambiarlo

1. Primero el acuerdo, después el código. Nunca al revés.
2. Lo revisan las partes afectadas.
3. Agregar un campo opcional no suele romper: comprobalo con lo viejo.
4. Quitar, renombrar o cambiar qué significa un campo rompe. Va en etapas: se suma lo nuevo, se pasan todos y recién ahí se saca lo viejo.

## Qué entregás

La ruta del acuerdo y su versión, quién lo usa y quién lo cumple, un ejemplo de cada respuesta y error, y las pruebas que corren las dos partes.

## De dónde sale

Adaptada para Laplace de `contract-first`, de Affaan Mustafa ([ECC](https://github.com/affaan-m/ECC), MIT).
