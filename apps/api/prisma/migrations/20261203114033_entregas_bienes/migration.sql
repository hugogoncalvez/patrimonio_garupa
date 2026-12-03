-- AlterTable
ALTER TABLE "MovimientoCustodia" ADD COLUMN     "entregaBienId" INTEGER;

-- AlterTable
ALTER TABLE "MovimientoUbicacion" ADD COLUMN     "entregaBienId" INTEGER;

-- CreateTable
CREATE TABLE "ContadorEntregaBien" (
    "ejercicio" INTEGER NOT NULL,
    "ultimoNumero" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContadorEntregaBien_pkey" PRIMARY KEY ("ejercicio")
);

-- CreateTable
CREATE TABLE "EntregaBien" (
    "id" SERIAL NOT NULL,
    "numero" VARCHAR(30) NOT NULL,
    "fecha" DATE NOT NULL,
    "areaDestinoId" INTEGER NOT NULL,
    "areaNombreSnapshot" VARCHAR(120) NOT NULL,
    "personaDestinoId" INTEGER,
    "personaNombreSnapshot" VARCHAR(220),
    "personaDniSnapshot" VARCHAR(20),
    "firmanteNombre" VARCHAR(150) NOT NULL,
    "firmanteDni" VARCHAR(20) NOT NULL,
    "usuarioId" INTEGER,
    "usuarioNombreSnapshot" VARCHAR(220),
    "observaciones" TEXT,
    "estado" "EstadoEntrega" NOT NULL DEFAULT 'REGISTRADA',
    "anuladaPorId" INTEGER,
    "fechaAnulacion" TIMESTAMP(3),
    "motivoAnulacion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EntregaBien_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntregaBienDetalle" (
    "id" SERIAL NOT NULL,
    "entregaBienId" INTEGER NOT NULL,
    "bienId" INTEGER NOT NULL,
    "codigoInventarioSnapshot" VARCHAR(40) NOT NULL,
    "descripcionSnapshot" VARCHAR(300) NOT NULL,
    "areaAnteriorId" INTEGER,
    "areaAnteriorNombre" VARCHAR(120),
    "subresponsableAnteriorId" INTEGER,
    "subresponsableAnteriorNombre" VARCHAR(220),
    "subresponsableAnteriorDni" VARCHAR(20),
    "orden" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EntregaBienDetalle_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EntregaBien_numero_key" ON "EntregaBien"("numero");

-- CreateIndex
CREATE INDEX "EntregaBien_fecha_idx" ON "EntregaBien"("fecha");

-- CreateIndex
CREATE INDEX "EntregaBien_areaDestinoId_idx" ON "EntregaBien"("areaDestinoId");

-- CreateIndex
CREATE INDEX "EntregaBien_personaDestinoId_idx" ON "EntregaBien"("personaDestinoId");

-- CreateIndex
CREATE INDEX "EntregaBien_estado_idx" ON "EntregaBien"("estado");

-- CreateIndex
CREATE INDEX "EntregaBienDetalle_bienId_idx" ON "EntregaBienDetalle"("bienId");

-- CreateIndex
CREATE UNIQUE INDEX "EntregaBienDetalle_entregaBienId_bienId_key" ON "EntregaBienDetalle"("entregaBienId", "bienId");

-- CreateIndex
CREATE INDEX "MovimientoCustodia_entregaBienId_idx" ON "MovimientoCustodia"("entregaBienId");

-- CreateIndex
CREATE INDEX "MovimientoUbicacion_entregaBienId_idx" ON "MovimientoUbicacion"("entregaBienId");

-- AddForeignKey
ALTER TABLE "EntregaBien" ADD CONSTRAINT "EntregaBien_areaDestinoId_fkey" FOREIGN KEY ("areaDestinoId") REFERENCES "Area"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntregaBien" ADD CONSTRAINT "EntregaBien_personaDestinoId_fkey" FOREIGN KEY ("personaDestinoId") REFERENCES "Persona"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntregaBien" ADD CONSTRAINT "EntregaBien_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntregaBien" ADD CONSTRAINT "EntregaBien_anuladaPorId_fkey" FOREIGN KEY ("anuladaPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntregaBienDetalle" ADD CONSTRAINT "EntregaBienDetalle_entregaBienId_fkey" FOREIGN KEY ("entregaBienId") REFERENCES "EntregaBien"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntregaBienDetalle" ADD CONSTRAINT "EntregaBienDetalle_bienId_fkey" FOREIGN KEY ("bienId") REFERENCES "Bien"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntregaBienDetalle" ADD CONSTRAINT "EntregaBienDetalle_areaAnteriorId_fkey" FOREIGN KEY ("areaAnteriorId") REFERENCES "Area"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntregaBienDetalle" ADD CONSTRAINT "EntregaBienDetalle_subresponsableAnteriorId_fkey" FOREIGN KEY ("subresponsableAnteriorId") REFERENCES "Persona"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoCustodia" ADD CONSTRAINT "MovimientoCustodia_entregaBienId_fkey" FOREIGN KEY ("entregaBienId") REFERENCES "EntregaBien"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoUbicacion" ADD CONSTRAINT "MovimientoUbicacion_entregaBienId_fkey" FOREIGN KEY ("entregaBienId") REFERENCES "EntregaBien"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
