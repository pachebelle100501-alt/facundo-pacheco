# Señales rápidas, historial y manejo de operaciones abiertas

1. **Señales al instante (alertas).** `/api/saltos` tarda unos 30 s. Cada lectura queda guardada en el servidor y en el celular; `?ya=1` devuelve la última en el momento y la nueva reemplaza sola. El aviso abre directo la señal, con el tiempo que queda.
2. **Historial.** Sección en la terminal de alertas: volumen (celular, servidor y 8 días de `/api/saltos-historial`) y Trading Latino (`/latino/log`).
3. **Operaciones abiertas (terminal real).** Cambiar, agregar y quitar TP, mover el stop, cerrar 25 %, 50 % o todo. También debajo del gráfico. Siempre con confirmación.
4. **Break even.** Al ejecutarse el TP1 llega un aviso y el stop pasa a la entrada con un toque. Opción automática: el celular guarda un permiso para firmar (llave que no se puede leer) y lo hace con la app cerrada. Ninguna clave va a un servidor nuevo.
