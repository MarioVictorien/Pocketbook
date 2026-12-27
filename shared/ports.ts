export function readPort(
  environment: Record<string, string | undefined>,
  variableName: 'FRONT_PORT' | 'SERVER_PORT',
): number {
  const rawValue = environment[variableName];
  const port = Number(rawValue);
  if (!rawValue || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(
      `${variableName} est absent ou invalide. Renseignez-le dans le fichier .env (voir .env.example).`,
    );
  }
  return port;
}
