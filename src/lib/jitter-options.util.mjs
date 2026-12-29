/**
 * Convierte un valor a entero no negativo o devuelve un fallback seguro.
 *
 * @param {unknown} value Valor candidato.
 * @param {number} fallbackValue Valor por defecto.
 * @returns {number} Entero no negativo.
 */
function toNonNegativeInt(value, fallbackValue) {
  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return fallbackValue;
  }
  return parsed;
}

/**
 * Normaliza un rango de jitter en minutos garantizando `max >= min`.
 *
 * @param {number} minMinutes Mínimo en minutos.
 * @param {number} maxMinutes Máximo en minutos.
 * @returns {{ minMinutes: number, maxMinutes: number }} Rango normalizado.
 */
export function normalizeJitterRange(minMinutes, maxMinutes) {
  const safeMin = toNonNegativeInt(minMinutes, 0);
  const rawMax = toNonNegativeInt(maxMinutes, safeMin);
  return {
    minMinutes: safeMin,
    maxMinutes: rawMax < safeMin ? safeMin : rawMax,
  };
}

/**
 * Intenta consumir un token de flag de jitter (`--jitter`, `--no-jitter`, `--jitter-min`, `--jitter-max`).
 *
 * @param {{
 *   argv: string[],
 *   index: number,
 *   flag: string,
 *   inlineValue: string | undefined,
 *   state: { minMinutes: number, maxMinutes: number, enabled: boolean, explicit: boolean }
 * }} params Estado y token actual.
 * @returns {{ matched: boolean, nextIndex: number }} Resultado del consumo.
 */
export function consumeJitterFlag({ argv, index, flag, inlineValue, state }) {
  if (flag === "--no-jitter") {
    state.enabled = false;
    return { matched: true, nextIndex: index };
  }

  if (flag === "--jitter") {
    state.explicit = true;
    state.enabled = true;
    return { matched: true, nextIndex: index };
  }

  if (flag === "--jitter-min") {
    const rawValue = inlineValue !== undefined ? inlineValue : argv[index + 1];
    const nextIndex =
      inlineValue === undefined && rawValue !== undefined ? index + 1 : index;
    state.minMinutes = toNonNegativeInt(rawValue, state.minMinutes);
    state.explicit = true;
    return { matched: true, nextIndex };
  }

  if (flag === "--jitter-max") {
    const rawValue = inlineValue !== undefined ? inlineValue : argv[index + 1];
    const nextIndex =
      inlineValue === undefined && rawValue !== undefined ? index + 1 : index;
    state.maxMinutes = toNonNegativeInt(rawValue, state.maxMinutes);
    state.explicit = true;
    return { matched: true, nextIndex };
  }

  return { matched: false, nextIndex: index };
}
