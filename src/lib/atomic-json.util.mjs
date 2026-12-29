import fs from "node:fs";
import path from "node:path";

/**
 * Escribe un valor serializable en JSON de forma atómica mediante archivo temporal y rename.
 *
 * @param {string} targetPath Ruta de destino del archivo JSON.
 * @param {unknown} data Objeto o valor a serializar.
 * @returns {string} Ruta absoluta escrita.
 * @throws {Error} Si `targetPath` está vacío o falla la escritura/renombrado.
 */
export function writeJsonAtomically(targetPath, data) {
  if (typeof targetPath !== "string" || targetPath.trim().length === 0) {
    throw new Error("writeJsonAtomically requires a non-empty target path");
  }

  const resolvedPath = path.resolve(targetPath.trim());
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });

  // Se incluye PID para evitar colisiones entre procesos concurrentes o runs de pruebas.
  const tempFilePath = `${resolvedPath}.${process.pid}.tmp`;
  const serialized = `${JSON.stringify(data, null, 2)}\n`;

  try {
    fs.writeFileSync(tempFilePath, serialized, "utf8");
    fs.renameSync(tempFilePath, resolvedPath);
  } catch (error) {
    // Limpia el temporal huérfano si falla la persistencia o el intercambio atómico.
    if (fs.existsSync(tempFilePath)) {
      fs.unlinkSync(tempFilePath);
    }
    throw error;
  }

  return resolvedPath;
}
