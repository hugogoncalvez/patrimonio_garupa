import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { HttpError } from "../lib/http.js";
import { registrarAuditoria } from "../lib/audit.js";
import { idOpcional, idParam, textoOpcional } from "../lib/zod.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import {
  anularEntregaBien,
  crearEntregaBien,
  incluirEntregaBien,
} from "../lib/entregas-bienes.js";
import { generarActaEntregaBienesPdf } from "../lib/acta-entrega-bienes-pdf.js";

export const entregasBienesRouter = Router();

entregasBienesRouter.use(requireAuth);

const crearSchema = z
  .object({
    fecha: z.coerce.date().optional(),
    areaDestinoId: idParam,
    personaDestinoId: idOpcional,
    firmanteNombre: z
      .string()
      .trim()
      .min(3, "Ingresá el nombre del firmante")
      .max(150),
    firmanteDni: z
      .string()
      .trim()
      .transform((value) => value.replace(/\D/g, ""))
      .refine((value) => /^\d{7,8}$/.test(value), {
        message: "El DNI debe tener 7 u 8 dígitos",
      }),
    observaciones: textoOpcional(2000),
    bienes: z
      .array(idParam)
      .min(1, "Agregá al menos un bien")
      .max(100, "Máximo 100 bienes por entrega"),
  })
  .superRefine((data, ctx) => {
    const ids = new Set<number>();
    data.bienes.forEach((bienId, index) => {
      if (ids.has(bienId)) {
        ctx.addIssue({
          code: "custom",
          path: ["bienes", index],
          message: "El bien está repetido",
        });
      }
      ids.add(bienId);
    });
  });

const listQuerySchema = z.object({
  q: z.string().trim().optional(),
  areaId: idParam.optional(),
  personaId: idParam.optional(),
  estado: z.enum(["REGISTRADA", "ANULADA"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const anularSchema = z.object({
  motivo: z.string().trim().min(5, "Indicá el motivo de anulación").max(500),
});

entregasBienesRouter.get("/", async (req, res) => {
  const query = listQuerySchema.parse(req.query);
  const where: Record<string, unknown> = {};

  if (query.areaId) where.areaDestinoId = query.areaId;
  if (query.personaId) where.personaDestinoId = query.personaId;
  if (query.estado) where.estado = query.estado;
  if (query.q) {
    where.OR = [
      { numero: { contains: query.q, mode: "insensitive" } },
      { firmanteNombre: { contains: query.q, mode: "insensitive" } },
      { areaNombreSnapshot: { contains: query.q, mode: "insensitive" } },
      { personaNombreSnapshot: { contains: query.q, mode: "insensitive" } },
    ];
  }

  const [items, total] = await prisma.$transaction([
    prisma.entregaBien.findMany({
      where,
      orderBy: [{ fecha: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      include: {
        areaDestino: { select: { id: true, nombre: true } },
        personaDestino: {
          select: { id: true, nombre: true, apellido: true, dni: true },
        },
        _count: { select: { detalles: true } },
      },
    }),
    prisma.entregaBien.count({ where }),
  ]);

  res.json({
    items,
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.max(1, Math.ceil(total / query.limit)),
  });
});

entregasBienesRouter.post("/", async (req, res) => {
  const data = crearSchema.parse(req.body);

  const entrega = await crearEntregaBien({
    fecha: data.fecha ?? new Date(),
    areaDestinoId: data.areaDestinoId,
    personaDestinoId: data.personaDestinoId,
    firmanteNombre: data.firmanteNombre,
    firmanteDni: data.firmanteDni,
    observaciones: data.observaciones,
    items: data.bienes.map((bienId) => ({ bienId })),
    usuarioId: req.usuario!.id,
    usuarioNombre: `${req.usuario!.apellido}, ${req.usuario!.nombre}.`,
    ip: req.ip,
  });

  res.status(201).json(entrega);
});

entregasBienesRouter.get("/:id/acta.pdf", async (req, res) => {
  const id = idParam.parse(req.params.id);
  const entrega = await prisma.entregaBien.findUnique({
    where: { id },
    include: incluirEntregaBien,
  });

  if (!entrega) {
    throw new HttpError(404, "Entrega no encontrada");
  }

  const pdf = await generarActaEntregaBienesPdf(entrega);

  await registrarAuditoria(prisma, {
    usuarioId: req.usuario!.id,
    accion: "IMPRIMIR",
    entidad: "EntregaBien",
    entidadId: id,
    ip: req.ip,
  });

  const descargar = req.query.descargar === "1";
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader(
    "Content-Disposition",
    `${descargar ? "attachment" : "inline"}; filename="${entrega.numero}.pdf"`,
  );
  res.send(Buffer.from(pdf));
});

entregasBienesRouter.post(
  "/:id/anular",
  requireRole("CONTABLE"),
  async (req, res) => {
    const id = idParam.parse(req.params.id);
    const { motivo } = anularSchema.parse(req.body);

    const entrega = await anularEntregaBien(
      id,
      motivo,
      req.usuario!.id,
      req.ip,
    );

    res.json(entrega);
  },
);

entregasBienesRouter.get("/:id", async (req, res) => {
  const id = idParam.parse(req.params.id);
  const entrega = await prisma.entregaBien.findUnique({
    where: { id },
    include: incluirEntregaBien,
  });

  if (!entrega) {
    throw new HttpError(404, "Entrega no encontrada");
  }

  res.json(entrega);
});
