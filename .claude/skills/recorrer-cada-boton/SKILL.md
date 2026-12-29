---
name: recorrer-cada-boton
description: Seguir cada botón, casilla o formulario desde el clic hasta lo que queda en pantalla, para encontrar los que no hacen lo que dicen aunque el código no falle. Usar después de cambiar un estado compartido, antes de entregar una pantalla o cuando alguien dice «el botón no hace nada».
---

# Recorrido de cada botón

Hay errores que no rompen nada: el botón existe, llama a una función que existe y nada falla, pero lo segundo que hace deshace lo primero. Se encuentran siguiendo el recorrido completo, no leyendo cada función por separado.

Ejemplo real: «Correo nuevo» abría el editor y después soltaba el correo elegido. Soltarlo, de paso, cerraba el editor. El botón no hacía nada.

## 1. Elegí qué recorrer

- Una pantalla nueva: todos sus botones, casillas, formularios y atajos.
- Un estado compartido que cambió: todos los lugares que lo usan, también los de otras pantallas.
- Un botón que no anda: ese, y los que tocan lo mismo.

## 2. Anotá qué cambia cada función

Antes de mirar botones, una línea por función que guarda estado:

`elegirCorreo(x)` → pone: correo, mensajes. **De paso borra:** editor abierto.

Lo que una función borra sin que su nombre lo diga es lo que esconde los errores. En una página sin librerías el estado también vive en el DOM, en variables del módulo, en la dirección y en `localStorage`.

## 3. Seguí cada botón, en orden

Escribí qué promete el texto del botón. Después, cada llamada: qué lee, qué pone, qué borra. Compará el final con la promesa. Buscá estos seis:

1. **Se deshace solo:** una llamada posterior borra lo que puso una anterior.
2. **Carrera:** dos respuestas que llegan en cualquier orden, o una vieja que pisa a la nueva.
3. **Dato viejo:** la función usa el valor de cuando se creó, no el de ahora.
4. **Falta el paso:** «Guardar» valida y nunca guarda; «Borrar» marca y nunca borra; el servidor ya no tiene esa ruta.
5. **Camino muerto:** la acción está detrás de una condición que ahí nunca se cumple.
6. **Alguien más lo pisa:** otro código que mira ese estado lo vuelve atrás enseguida.

Probá también dos clics seguidos, volver atrás, y el botón después de un error.

## 4. Comprobalo

Leer da una sospecha. Se confirma con el botón apretado en la pantalla o con una prueba que lo aprieta y mira cómo queda todo, no solo que se llamó a la función. Si no se pudo abrir la pantalla, decí «por comprobar».

## Qué entregás

- Una tabla: botón, qué promete, qué queda, resultado. Los que andan también van: muestra qué se recorrió.
- Por cada falla: archivo y línea, cuál de los seis es, el recorrido con el paso que lo rompe, lo esperado y lo obtenido.
- La prueba que la habría encontrado.
- Lo que quedó sin recorrer.

No sirve para una respuesta mal armada del servidor, un problema de estilo o de velocidad.

## De dónde sale

Adaptada para Laplace de `click-path-audit`, publicada en [ECC](https://github.com/affaan-m/ECC) (MIT) como aporte de su comunidad.
