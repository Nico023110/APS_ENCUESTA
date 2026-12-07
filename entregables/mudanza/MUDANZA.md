# Mudanza de Vercel a ebs.saludladera.gov.co

Meta: desde el **sábado 5 de diciembre de 2026 a las 12 del mediodía** todos trabajan en `https://ebs.saludladera.gov.co` (antes era el martes 1 de diciembre; se movió el 2 de diciembre). El link nuevo no se muestra ni se comparte antes de esa hora.

Lo que cada teléfono guarda —fichas sin subir, la copia para buscar sin señal, el acceso sin señal— queda atado a la dirección vieja (`aps-encuesta.vercel.app`) y **no pasa solo** a la nueva. Por eso nadie se cambia sin subir todo antes, y la copia final de Neon se saca después del corte.

## Lo que ya está listo (y apagado)

| Pieza | Qué hace |
|---|---|
| `mudanza.js` y `mudanza.json` | El aviso dentro de la app. Se enciende con `"mostrar": true`; `"activa"` se deja siempre en `false` (era el interruptor de la primera versión del aviso, que mostraba el link nuevo desde el principio, y un teléfono sin actualizar todavía la tiene). Sólo aparece en la dirección vieja, nunca en la nueva. Prueba: `node pruebas/mudanza.test.js`. Muestra con capturas: `entregables/mudanza/muestra/muestra_aviso.html`. |
| `entregables/mudanza/instructivo_1_antes.png` y `instructivo_2_ya.png` | Imágenes para WhatsApp. Se vuelven a generar con `node entregables/mudanza/generar_instructivo.js` si cambian las fechas. La 1 trae el link nuevo: no se usa mientras el link no se comparta. |
| `entregables/mudanza/mensajes_whatsapp.txt` | Los tres mensajes: aviso, recordatorio y apertura. |
| `bd/fichas_despues_del_corte.js` | Cuenta lo que llegó a Neon después de la copia final. Sólo lectura. |
| `C:\APS_ENCUESTA_SERVIDOR` | La carpeta de instalación del servidor, `sacar_copia_neon.js` y `preparar_base.ps1 -Reemplazar`. |

**Importante:** el aviso sólo puede aparecer en los teléfonos que ya tengan la versión de la app con `mudanza.js`. Esa versión llega a cada teléfono la próxima vez que abre la app con señal. Por eso conviene subirla a Vercel **apagada** cuanto antes. Encenderla después es sólo cambiar `mudanza.json`, y eso sí llega en la siguiente apertura con señal, porque se pide a la red cada vez.

## Calendario propuesto

| Cuándo | Qué | Quién |
|---|---|---|
| Lun 23 nov | Subir a Vercel la app con el aviso **apagado**. Hecho. | Desarrollo |
| Lo antes posible | TI crea en el DNS interno `ebs.saludladera.gov.co → 192.168.0.213` y se prueba desde un teléfono en el wifi de la entidad y desde otro con datos móviles. | TI |
| Mié 2 o jue 3 dic | **Encender el aviso** (paso 1) y enviar el mensaje 1. | Coordinación y desarrollo |
| Vie 4 dic | Mensaje 2 (recordatorio). | Coordinación |
| Sáb 5 dic, 12 del mediodía | **Corte y apertura**, automáticos y a la misma hora. Vercel dice «esta ya no es la dirección», da el link nuevo y ya no deja empezar fichas; sí terminar la que está en pantalla y subir lo pendiente. Mensaje 3. | Automático y coordinación |
| Sáb 5 dic, desde las 12 | **Copia final** y reemplazo de datos en el servidor (paso 2). Ojo: lo que alguien registre en el servidor nuevo antes del reemplazo se pierde con él; hacerlo apenas pase el corte. | Desarrollo y Claude en el servidor |
| Desde el lun 7 dic | Revisión diaria de lo que llega tarde (paso 3). | Desarrollo |
| Unas 2 semanas sin que llegue nada | Apagar Vercel y archivar Neon (paso 4). | Desarrollo |

Las horas del corte y de la apertura se cambian en `mudanza.json`. Si se quiere un margen para la copia final, se pone la apertura más tarde que el corte: entre las dos, Vercel dice cuándo abre la dirección nueva y todavía no da el botón para ir.

## Qué ve cada persona en la dirección vieja

| Fase | En la app y el acceso |
|---|---|
| Apagado | Nada. |
| Aviso (antes del corte) | Una franja delgada azul clara arriba: «La aplicación se migrará al servidor institucional el sábado 5 de diciembre a las 12 del mediodía. Antes de esa hora, todas las fichas deben estar sincronizadas.» Sin el link nuevo, sin botones y sin cerrarse. Si le faltan fichas por sincronizar, lo dice al final en ámbar. No bloquea nada. |
| Cerrada (corte → apertura) | Sólo si se deja un margen entre las dos. Un bloque azul que no se cierra: «se está migrando», cuándo abre la nueva y cuántas fichas le faltan, con «Sincronizar ahora». «Nueva encuesta» y «Empezar otra» quedan bloqueados, con explicación. |
| Mudada (desde la apertura) | Un bloque azul que no se cierra: «Esta ya no es la dirección de la aplicación. Ahora se usa en ebs.saludladera.gov.co, el servidor institucional, con el mismo usuario y contraseña.» A quien le falta subir algo se lo pide primero, con «Sincronizar ahora»; con todo arriba, el botón «Ir a ebs.saludladera.gov.co». Fichas nuevas bloqueadas. En Instalar: «no instale esta». |

**Inhabilitada (desde el 7 de diciembre, `"inhabilitar": true`).** En vez del bloque y la alerta, una pantalla completa que tapa el acceso, la aplicación e Instalar y no se cierra: «El sistema se migró al servidor institucional» y la dirección nueva en grande como enlace. Sólo si el equipo tiene fichas sin sincronizar dice cuántas y deja pasar a sincronizarlas («Entrar para sincronizar» en el acceso, «Sincronizar ahora» dentro). Lo que suban así llega a Neon: revisarlo con el paso 3. Para volver al bloque anterior, `"inhabilitar": false`. Capturas: `entregables/mudanza/muestra_pantalla/`.

Además, **al entrar a la aplicación** (no en el acceso ni en Instalar) sale una ventana de alerta con lo mismo de la fase, que se cierra con «Entendido». Sale una vez por apertura de la app (no al cambiar de pantalla ni al recargar) y otra vez al pasar la fecha. Antes de la fecha muestra la fecha destacada y, si faltan fichas, «Sincronizar ahora»; tampoco dice el link nuevo. Si la app pide la contraseña al abrir, la alerta espera a que se escriba.

## Paso 1 — Encender el aviso

1. En `mudanza.json`:
   - ponga `"mostrar": true` (y deje `"activa": false`, siempre);
   - revise `corte` y `apertura` (hora de Colombia, terminan en `-05:00`);
   - `mensaje` vacío usa el texto automático; si escribe algo, reemplaza el texto del aviso.
2. Commit y push a `main`. Vercel publica solo.
3. Compruebe que `https://aps-encuesta.vercel.app/login` muestre la franja, sin el link nuevo.

## Paso 2 — Corte y copia final (sábado 5 de diciembre, apenas pase el corte)

1. Espere a que suban los rezagados. En el equipo de desarrollo puede ver cuánto está llegando con `node bd/fichas_despues_del_corte.js --desde "2026-12-05 12:00"`.
2. Saque la copia final. Anote la hora que trae el nombre del archivo, `neon_AAAAMMDD_HHMM.dump`: es el «desde» del paso 3.

   ```
   cd C:\APS_ENCUESTA_SERVIDOR
   node despliegue\sacar_copia_neon.js --env C:\APS_ENCUESTA\.env.local
   ```
3. Copie el archivo a la máquina del servidor. En Claude, allá: «Reemplaza los datos con esta copia nueva». Corre `preparar_base.ps1 -Respaldo … -Reemplazar` y guarda antes la base que había.
4. Si la versión de la app cambió desde la instalación, actualícela también en el servidor (sección «Actualizar la aplicación» del `CLAUDE.md` de la carpeta de instalación).
5. Compruebe:
   - `comprobar.ps1 -Dominio ebs.saludladera.gov.co`;
   - entrar con un usuario real;
   - que el historial tenga las fichas de esa semana.

## Paso 3 — Lo que llega tarde (todos los días, unas dos semanas)

```
node bd/fichas_despues_del_corte.js --desde "AAAA-MM-DD HH:MM"
```

`--desde` es la hora de la copia final. El script dice cuántas fichas nuevas, segundas visitas y correcciones llegaron a Neon después de esa hora, y cuánta gente sigue entrando a Vercel. Si aparece algo, hay que pasarlo al servidor nuevo. La herramienta para eso se prepara cuando haga falta, con los casos reales a la vista.

## Paso 4 — Apagar Vercel

Cuando pasen unas dos semanas sin que llegue nada:

1. Saque una última copia de Neon y guárdela en `C:\respaldos_aps` del servidor.
2. En Vercel, mande toda la dirección vieja a la nueva (redirección en `vercel.json`) o pause el proyecto.
3. Después pause o borre Neon. Con la copia guardada no se pierde nada.

## Para TI

- **DNS interno.** Hoy, dentro de la entidad, `ebs.saludladera.gov.co` no resuelve. El DNS interno (192.168.0.1 y 192.168.0.2) es dueño de `saludladera.gov.co` y no tiene `ebs`; desde internet sí resuelve a 200.29.117.35. Los computadores que salen por el proxy entran, pero los teléfonos en el wifi de la entidad no. Hay que crear `ebs.saludladera.gov.co → 192.168.0.213`.
- **Lo que ya funciona** (verificado el 23 de noviembre desde internet): HTTPS válido, HSTS, archivos privados bloqueados y API respondiendo.
- **Respaldos.** Llevarse fuera de la máquina la copia diaria de `C:\respaldos_aps`.
- **Acceso a la máquina.** Entrar por VPN, nunca con el escritorio remoto abierto a internet.

## Preguntas que van a llegar

- **«¿Tengo que crear otra cuenta?»** No: mismo usuario y contraseña.
- **«Cambié mi contraseña hace poco y no me deja entrar.»** La base nueva es la copia del sábado 5 de diciembre al mediodía. Una contraseña cambiada después de esa hora en Vercel no está allá: se restablece desde Usuarios.
- **«No me abre sin señal.»** La primera vez hay que entrar con señal en cada teléfono. Desde ahí funciona sin señal 30 días.
- **«No encuentro una ficha.»** Puede que se haya subido a Vercel después de la copia: aparece en el paso 3.
- **«En el wifi de la entidad no abre.»** Falta el DNS interno, que es tarea de TI. Mientras tanto, con datos móviles sí abre.
