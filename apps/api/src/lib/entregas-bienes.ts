import { prisma } from "./prisma.js";
import { HttpError } from "./http.js";
import { registrarAuditoria } from "./audit.js";

export interface ItemEntregaBienInput {
  bienId: number;
}

export interface CrearEntregaBienInput {
  fecha: Date;
  areaDestinoId: number;
  personaDestinoId?: number | null;
  firmanteNombre: string;
  firmanteDni: string;
  observaciones?: string | null;
  items: ItemEntregaBienInput[];
  usuarioId: number;
  usuarioNombre: string;
  ip?: string | null;
}

export const incluirEntregaBien = {
  areaDestino: { select: { id: true, nombre: true } },
  personaDestino: {
    select: { id: true, nombre: true, apellido: true, dni: true },
  },
  usuario: { select: { id: true, nombre: true, apellido: true } },
  anuladaPor: { select: { id: true, nombre: true, apellido: true } },
  detalles: {
    orderBy: { orden: "asc" as const },
    include: {
      bien: {
        select: {
          id: true,
          codigoInventario: true,
          descripcion: true,
          activo: true,
          areaId: true,
          subresponsableId: true,
        },
      },
    },
  },
} as const;

function nombreCompleto(
  persona: { nombre: string; apellido: string } | null | undefined,
) {
  return persona ? `${persona.nombre} ${persona.apellido}`.trim() : null;
}

function numeroEntrega(ejercicio: number, numero: number) {
  return `EB-${ejercicio}-${String(numero).padStart(6, "0")}`;
}

export async function crearEntregaBien(input: CrearEntregaBienInput) {
  const ids = input.items.map((item) => item.bienId);
  const unicos = new Set(ids);

  if (unicos.size !== ids.length) {
    throw new HttpError(400, "No se puede repetir un bien en la entrega");
  }

  if (input.items.length === 0) {
    throw new HttpError(400, "La entrega debe tener al menos un bien");
  }

  const ejercicio = input.fecha.getUTCFullYear();

  return prisma.$transaction(async (tx) => {
    const area = await tx.area.findUnique({
      where: { id: input.areaDestinoId },
      include: {
        responsable: { select: { id: true, nombre: true, apellido: true, dni: true } },
      },
    });

    if (!area) {
      throw new HttpError(404, "Área destino no encontrada");
    }

    if (!area.activo) {
      throw new HttpError(400, "El área destino está inactiva");
    }

    let persona: {
      id: number;
      nombre: string;
      apellido: string;
      dni: string | null;
      activo: boolean;
    } | null = null;

    if (input.personaDestinoId) {
      persona = await tx.persona.findUnique({
        where: { id: input.personaDestinoId },
        select: { id: true, nombre: true, apellido: true, dni: true, activo: true },
      });

      if (!persona) {
        throw new HttpError(404, "Persona destino no encontrada");
      }

      if (!persona.activo) {
        throw new HttpError(400, "La persona destino está inactiva");
      }
    }

    const bienes = await tx.bien.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        codigoInventario: true,
        descripcion: true,
        activo: true,
        areaId: true,
        area: { select: { id: true, nombre: true } },
        subresponsableId: true,
        subresponsable: {
          select: { id: true, nombre: true, apellido: true, dni: true },
        },
      },
    });

    if (bienes.length !== ids.length) {
      throw new HttpError(400, "Uno o más bienes no existen");
    }

    const porId = new Map(bienes.map((item) => [item.id, item]));

    for (const item of input.items) {
      const bien = porId.get(item.bienId)!;
      if (!bien.activo) {
        throw new HttpError(
          400,
          `El bien "${bien.codigoInventario}" está dado de baja`,
        );
      }
    }

    const [contador] = await tx.$queryRaw<{ ultimoNumero: number }[]>`
      INSERT INTO "ContadorEntregaBien" ("ejercicio", "ultimoNumero", "updatedAt")
      VALUES (${ejercicio}, 1, NOW())
      ON CONFLICT ("ejercicio")
      DO UPDATE SET
        "ultimoNumero" = "ContadorEntregaBien"."ultimoNumero" + 1,
        "updatedAt" = NOW()
      RETURNING "ultimoNumero"
    `;

    const entrega = await tx.entregaBien.create({
      data: {
        numero: numeroEntrega(ejercicio, contador.ultimoNumero),
        fecha: input.fecha,
        areaDestinoId: area.id,
        areaNombreSnapshot: area.nombre,
        personaDestinoId: persona?.id ?? null,
        personaNombreSnapshot: nombreCompleto(persona),
        personaDniSnapshot: persona?.dni ?? null,
        firmanteNombre: input.firmanteNombre,
        firmanteDni: input.firmanteDni,
        usuarioId: input.usuarioId,
        usuarioNombreSnapshot: input.usuarioNombre,
        observaciones: input.observaciones ?? null,
      },
    });

    const itemsOrdenados = [...input.items].sort(
      (a, b) => a.bienId - b.bienId,
    );

    for (const [indice, item] of itemsOrdenados.entries()) {
      const bien = porId.get(item.bienId)!;
      const areaAnteriorId = bien.areaId;
      const subresponsableAnteriorId = bien.subresponsableId;
      const personaDestinoId = persona?.id ?? null;
      const referencia = `Entrega ${entrega.numero}`;
      const observaciones = input.observaciones
        ? `${referencia}: ${input.observaciones}`
        : referencia;

      await tx.bien.update({
        where: { id: bien.id },
        data: {
          areaId: area.id,
          subresponsableId: personaDestinoId,
        },
      });

      await tx.entregaBienDetalle.create({
        data: {
          entregaBienId: entrega.id,
          bienId: bien.id,
          codigoInventarioSnapshot: bien.codigoInventario,
          descripcionSnapshot: bien.descripcion,
          areaAnteriorId,
          areaAnteriorNombre: bien.area?.nombre ?? null,
          subresponsableAnteriorId,
          subresponsableAnteriorNombre: nombreCompleto(bien.subresponsable),
          subresponsableAnteriorDni: bien.subresponsable?.dni ?? null,
          orden: indice + 1,
        },
      });

      if (areaAnteriorId !== area.id) {
        await tx.movimientoUbicacion.create({
          data: {
            bienId: bien.id,
            tipo: areaAnteriorId ? "TRANSFERENCIA" : "ASIGNACION",
            areaOrigenId: areaAnteriorId,
            areaDestinoId: area.id,
            entregaBienId: entrega.id,
            usuarioId: input.usuarioId,
            motivo: referencia,
            observaciones,
          },
        });
      }

      if (subresponsableAnteriorId !== personaDestinoId) {
        await tx.movimientoCustodia.create({
          data: {
            bienId: bien.id,
            tipo: personaDestinoId
              ? subresponsableAnteriorId
                ? "TRANSFERENCIA"
                : "ASIGNACION"
              : "DEVOLUCION",
            personaOrigenId: subresponsableAnteriorId,
            personaDestinoId,
            entregaBienId: entrega.id,
            usuarioId: input.usuarioId,
            observaciones,
          },
        });
      }
    }

    const completa = await tx.entregaBien.findUniqueOrThrow({
      where: { id: entrega.id },
      include: incluirEntregaBien,
    });

    await registrarAuditoria(tx, {
      usuarioId: input.usuarioId,
      accion: "CREAR",
      entidad: "EntregaBien",
      entidadId: entrega.id,
      datosNuevos: {
        numero: completa.numero,
        fecha: completa.fecha,
        areaDestino: completa.areaNombreSnapshot,
        personaDestino: completa.personaNombreSnapshot,
        firmante: completa.firmanteNombre,
        firmanteDni: completa.firmanteDni,
        observaciones: completa.observaciones,
        items: completa.detalles.map((detalle) => ({
          bienId: detalle.bienId,
          codigoInventario: detalle.codigoInventarioSnapshot,
          descripcion: detalle.descripcionSnapshot,
        })),
      },
      ip: input.ip,
    });

    return completa;
  });
}

export async function anularEntregaBien(
  id: number,
  motivo: string,
  usuarioId: number,
  ip?: string | null,
) {
  return prisma.$transaction(async (tx) => {
    const entrega = await tx.entregaBien.findUnique({
      where: { id },
      include: incluirEntregaBien,
    });

    if (!entrega) {
      throw new HttpError(404, "Entrega no encontrada");
    }

    if (entrega.estado === "ANULADA") {
      throw new HttpError(400, "La entrega ya está anulada");
    }

    const ids = entrega.detalles.map((detalle) => detalle.bienId);

    const posterior = await tx.entregaBienDetalle.findFirst({
      where: {
        bienId: { in: ids },
        entregaBienId: { not: id },
        entregaBien: {
          estado: "REGISTRADA",
          id: { gt: id },
        },
      },
      select: {
        bienId: true,
        entregaBien: { select: { numero: true } },
      },
    });

    if (posterior) {
      throw new HttpError(
        400,
        `No se puede anular: hay una entrega posterior registrada (${posterior.entregaBien.numero})`,
      );
    }

    for (const detalle of entrega.detalles) {
      const bien = detalle.bien;

      if (!bien.activo) {
        throw new HttpError(
          400,
          `No se puede anular: el bien "${detalle.codigoInventarioSnapshot}" está dado de baja`,
        );
      }

      if (
        bien.areaId !== entrega.areaDestinoId ||
        (bien.subresponsableId ?? null) !== (entrega.personaDestinoId ?? null)
      ) {
        throw new HttpError(
          400,
          `No se puede anular: el bien "${detalle.codigoInventarioSnapshot}" fue reasignado después de la entrega`,
        );
      }
    }

    for (const detalle of entrega.detalles) {
      const referencia = `Anulación ${entrega.numero}`;
      const observaciones = `${referencia}: ${motivo}`;

      await tx.bien.update({
        where: { id: detalle.bienId },
        data: {
          areaId: detalle.areaAnteriorId,
          subresponsableId: detalle.subresponsableAnteriorId,
        },
      });

      if (entrega.areaDestinoId !== detalle.areaAnteriorId) {
        await tx.movimientoUbicacion.create({
          data: {
            bienId: detalle.bienId,
            tipo: "DEVOLUCION",
            areaOrigenId: entrega.areaDestinoId,
            areaDestinoId: detalle.areaAnteriorId,
            entregaBienId: entrega.id,
            usuarioId,
            motivo: referencia,
            observaciones,
          },
        });
      }

      if (
        (entrega.personaDestinoId ?? null) !==
        detalle.subresponsableAnteriorId
      ) {
        await tx.movimientoCustodia.create({
          data: {
            bienId: detalle.bienId,
            tipo: "DEVOLUCION",
            personaOrigenId: entrega.personaDestinoId,
            personaDestinoId: detalle.subresponsableAnteriorId,
            entregaBienId: entrega.id,
            usuarioId,
            observaciones,
          },
        });
      }
    }

    const actualizada = await tx.entregaBien.update({
      where: { id },
      data: {
        estado: "ANULADA",
        anuladaPorId: usuarioId,
        fechaAnulacion: new Date(),
        motivoAnulacion: motivo,
      },
      include: incluirEntregaBien,
    });

    await registrarAuditoria(tx, {
      usuarioId,
      accion: "ANULAR",
      entidad: "EntregaBien",
      entidadId: id,
      datosAnteriores: entrega,
      datosNuevos: actualizada,
      ip,
    });

    return actualizada;
  });
}
