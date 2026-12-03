import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Divider,
  IconButton,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import DeleteOutlineOutlinedIcon from "@mui/icons-material/DeleteOutlineOutlined";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { ErrorCarga } from "../components/ErrorCarga";
import { alertaError } from "../lib/errors";
import { hoyISO } from "../lib/format";
import type {
  Area,
  Bien,
  EntregaBien,
  Paginado,
  Persona,
} from "../types";

export function EntregaBienFormPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const [areaDestinoId, setAreaDestinoId] = useState("");
  const [personaDestinoId, setPersonaDestinoId] = useState("");
  const [firmanteNombre, setFirmanteNombre] = useState("");
  const [firmanteDni, setFirmanteDni] = useState("");
  const [fecha, setFecha] = useState(hoyISO());
  const [observaciones, setObservaciones] = useState("");
  const [lineas, setLineas] = useState<Bien[]>([]);
  const [busqueda, setBusqueda] = useState("");

  const busquedaDiferida = useDeferredValue(busqueda);
  const bienInicialId = Number(searchParams.get("bienId") ?? "");

  const { data: areas, isLoading: cargandoAreas, error: errorAreas } = useQuery<Area[]>({
    queryKey: ["areas"],
    queryFn: async () => (await api.get("/catalogos/areas")).data,
  });

  const { data: personas, error: errorPersonas } = useQuery<Persona[]>({
    queryKey: ["personas"],
    queryFn: async () => (await api.get("/catalogos/personas")).data,
  });

  const { data: bienes, isFetching: buscandoBienes, error: errorBienes } =
    useQuery<Paginado<Bien>>({
      queryKey: ["bienes-entrega", busquedaDiferida],
      queryFn: async () => {
        const params: Record<string, string | number> = {
          activo: "true",
          page: 1,
          limit: 50,
        };
        if (busquedaDiferida.trim()) params.q = busquedaDiferida.trim();
        return (await api.get("/bienes", { params })).data;
      },
      staleTime: 30_000,
    });

  const { data: bienInicial } = useQuery<Bien>({
    queryKey: ["bien", bienInicialId],
    queryFn: async () => (await api.get(`/bienes/${bienInicialId}`)).data,
    enabled: Number.isInteger(bienInicialId) && bienInicialId > 0,
  });

  useEffect(() => {
    if (!bienInicial?.activo) return;
    setLineas((actuales) =>
      actuales.some((linea) => linea.id === bienInicial.id)
        ? actuales
        : [bienInicial, ...actuales],
    );
  }, [bienInicial]);

  const areasActivas = useMemo(
    () => (areas ?? []).filter((area) => area.activo),
    [areas],
  );

  const personasActivas = useMemo(
    () => (personas ?? []).filter((persona) => persona.activo),
    [personas],
  );

  const areaSeleccionada = useMemo(
    () => areasActivas.find((area) => String(area.id) === areaDestinoId),
    [areasActivas, areaDestinoId],
  );

  const opciones = useMemo(() => {
    const seleccionados = new Set(lineas.map((linea) => linea.id));
    return (bienes?.items ?? []).filter((item) => !seleccionados.has(item.id));
  }, [bienes, lineas]);

  const cambiarArea = (value: string) => {
    setAreaDestinoId(value);
    const area = areasActivas.find((item) => String(item.id) === value);

    if (area?.responsable) {
      setPersonaDestinoId(String(area.responsable.id));
      setFirmanteNombre(
        `${area.responsable.nombre} ${area.responsable.apellido}`.trim(),
      );
      setFirmanteDni(area.responsable.dni ?? "");
    } else {
      setPersonaDestinoId("");
      setFirmanteNombre("");
      setFirmanteDni("");
    }
  };

  const cambiarPersona = (value: string) => {
    setPersonaDestinoId(value);
    const persona = personasActivas.find((item) => String(item.id) === value);

    if (persona) {
      setFirmanteNombre(`${persona.nombre} ${persona.apellido}`.trim());
      setFirmanteDni(persona.dni ?? "");
      return;
    }

    if (!value) return;

    if (areaSeleccionada?.responsable) {
      setFirmanteNombre(
        `${areaSeleccionada.responsable.nombre} ${areaSeleccionada.responsable.apellido}`.trim(),
      );
      setFirmanteDni(areaSeleccionada.responsable.dni ?? "");
    } else {
      setFirmanteNombre("");
      setFirmanteDni("");
    }
  };

  const agregar = (bien: Bien | null) => {
    if (!bien) return;
    setLineas((actuales) =>
      actuales.some((linea) => linea.id === bien.id)
        ? actuales
        : [...actuales, bien],
    );
    setBusqueda("");
  };

  const quitar = (id: number) => {
    setLineas((actuales) => actuales.filter((linea) => linea.id !== id));
  };

  const dniLimpio = firmanteDni.replace(/\D/g, "");
  const dniValido = /^\d{7,8}$/.test(dniLimpio);

  const puedeGuardar =
    Boolean(areaDestinoId) &&
    Boolean(fecha) &&
    firmanteNombre.trim().length >= 3 &&
    dniValido &&
    lineas.length > 0;

  const crear = useMutation({
    mutationFn: async () => {
      if (!puedeGuardar) {
        throw new Error("Completá los datos del acta y agregá al menos un bien");
      }

      return (
        await api.post<EntregaBien>("/entregas-bienes", {
          fecha: fecha || undefined,
          areaDestinoId: Number(areaDestinoId),
          personaDestinoId: personaDestinoId
            ? Number(personaDestinoId)
            : null,
          firmanteNombre: firmanteNombre.trim(),
          firmanteDni: dniLimpio,
          observaciones: observaciones.trim() || null,
          bienes: lineas.map((linea) => linea.id),
        })
      ).data;
    },
    onSuccess: async (entrega) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["bienes"] }),
        queryClient.invalidateQueries({ queryKey: ["bien"] }),
        queryClient.invalidateQueries({ queryKey: ["bienes-entrega"] }),
        queryClient.invalidateQueries({ queryKey: ["entregas-bienes"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
      navigate(`/entregas-bienes/${entrega.id}?nueva=1`);
    },
    onError: alertaError,
  });

  const errorCatalogos = errorAreas || errorPersonas || errorBienes;

  return (
    <Stack spacing={2.5}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
        <IconButton onClick={() => navigate("/entregas-bienes")} title="Volver">
          <ArrowBackIcon />
        </IconButton>
        <Box>
          <Typography variant="h4">Nueva entrega de bienes</Typography>
          <Typography color="text.secondary">
            Una entrega genera un acta y actualiza la ubicación y custodia de los bienes.
          </Typography>
        </Box>
      </Box>

      {errorCatalogos && (
        <ErrorCarga
          error={errorCatalogos}
          titulo="No se pudieron cargar las áreas, personas o bienes"
        />
      )}

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 2 }}>
            Datos del acta
          </Typography>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
              gap: 2,
            }}
          >
            <TextField
              select
              label="Área destino"
              value={areaDestinoId}
              onChange={(event) => cambiarArea(event.target.value)}
              disabled={cargandoAreas}
              required
              helperText="Área que quedará asignada a los bienes."
            >
              {areasActivas.map((area) => (
                <MenuItem key={area.id} value={String(area.id)}>
                  {area.nombre}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="Custodio / subresponsable"
              value={personaDestinoId}
              onChange={(event) => cambiarPersona(event.target.value)}
              helperText="Opcional. Si no seleccionás, los bienes quedarán sólo en el área."
            >
              <MenuItem value="">Sin custodio</MenuItem>
              {personasActivas.map((persona) => (
                <MenuItem key={persona.id} value={String(persona.id)}>
                  {persona.apellido}, {persona.nombre}
                  {persona.area ? ` · ${persona.area.nombre}` : ""}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Fecha del acta"
              type="date"
              value={fecha}
              onChange={(event) => setFecha(event.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
              required
            />
            <TextField
              label="Firmante real"
              value={firmanteNombre}
              onChange={(event) => setFirmanteNombre(event.target.value)}
              helperText="Nombre y apellido de quien firma el acta."
              required
            />
            <TextField
              label="DNI del firmante"
              value={firmanteDni}
              onChange={(event) => setFirmanteDni(event.target.value)}
              helperText="7 u 8 dígitos."
              error={Boolean(firmanteDni) && !dniValido}
              slotProps={{ htmlInput: { inputMode: "numeric", maxLength: 12 } }}
              required
            />
            <TextField
              label="Observaciones"
              value={observaciones}
              onChange={(event) => setObservaciones(event.target.value)}
              multiline
              minRows={2}
              sx={{ gridColumn: { md: "1 / -1" } }}
            />
          </Box>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Box
            sx={{
              display: "flex",
              flexDirection: { xs: "column", md: "row" },
              justifyContent: "space-between",
              gap: 1.5,
              alignItems: { md: "center" },
              mb: 2,
            }}
          >
            <Box>
              <Typography variant="h6">Bienes entregados</Typography>
              <Typography variant="body2" color="text.secondary">
                Buscá y agregá cada bien. Se actualizará su ubicación y custodia.
              </Typography>
            </Box>
            <Typography variant="body2" color="text.secondary">
              {lineas.length} {lineas.length === 1 ? "bien" : "bienes"}
            </Typography>
          </Box>

          <Autocomplete
            options={opciones}
            value={null}
            inputValue={busqueda}
            onInputChange={(_event, value, reason) => {
              if (reason === "input" || reason === "clear") setBusqueda(value);
            }}
            onChange={(_event, value) => agregar(value)}
            getOptionLabel={(option) =>
              `${option.codigoInventario} · ${option.descripcion}`
            }
            isOptionEqualToValue={(option, value) => option.id === value.id}
            loading={buscandoBienes}
            noOptionsText="Sin bienes disponibles"
            renderInput={(params) => (
              <TextField
                {...params}
                label="Buscar bien"
                placeholder="Código, descripción, serie o patente"
                slotProps={{
                  ...params.slotProps,
                  input: {
                    ...params.slotProps.input,
                    endAdornment: (
                      <>
                        {buscandoBienes ? (
                          <CircularProgress color="inherit" size={18} />
                        ) : null}
                        {params.slotProps.input.endAdornment}
                      </>
                    ),
                  },
                }}
              />
            )}
          />

          <TableContainer sx={{ mt: 2 }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Código</TableCell>
                  <TableCell>Bien</TableCell>
                  <TableCell>Área actual</TableCell>
                  <TableCell>Custodio actual</TableCell>
                  <TableCell align="right" sx={{ width: 60 }} />
                </TableRow>
              </TableHead>
              <TableBody>
                {lineas.map((linea) => (
                  <TableRow key={linea.id}>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontWeight: 700 }}>
                        {linea.codigoInventario}
                      </Typography>
                    </TableCell>
                    <TableCell>{linea.descripcion}</TableCell>
                    <TableCell>{linea.area?.nombre ?? "Sin área"}</TableCell>
                    <TableCell>
                      {linea.subresponsable
                        ? `${linea.subresponsable.apellido}, ${linea.subresponsable.nombre}`
                        : "Sin custodio"}
                    </TableCell>
                    <TableCell align="right">
                      <IconButton
                        size="small"
                        title="Quitar"
                        onClick={() => quitar(linea.id)}
                      >
                        <DeleteOutlineOutlinedIcon fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
                {lineas.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5}>
                      <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{ py: 2, textAlign: "center" }}
                      >
                        Todavía no agregaste bienes.
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          </TableContainer>

          <Divider sx={{ my: 2 }} />

          <Alert severity="info">
            Se generará un acta con {lineas.length}{" "}
            {lineas.length === 1 ? "bien" : "bienes"}. La ubicación y custodia
            anteriores quedarán registradas para poder anular la entrega.
          </Alert>

          <Box
            sx={{
              display: "flex",
              justifyContent: "flex-end",
              gap: 1.5,
              mt: 2,
            }}
          >
            <Button onClick={() => navigate("/entregas-bienes")}>
              Cancelar
            </Button>
            <Button
              variant="contained"
              onClick={() => crear.mutate()}
              disabled={!puedeGuardar || crear.isPending}
              startIcon={
                crear.isPending ? (
                  <CircularProgress size={18} color="inherit" />
                ) : undefined
              }
            >
              {crear.isPending ? "Registrando..." : "Confirmar entrega"}
            </Button>
          </Box>
        </CardContent>
      </Card>
    </Stack>
  );
}
