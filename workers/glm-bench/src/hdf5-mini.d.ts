// Tipos do leitor GLM em JS puro (src/glm/hdf5-mini.js), usado sem alterações.
declare module '*/glm/hdf5-mini.js' {
  export function parseGlmFlashes(bytes: ArrayBuffer | Uint8Array): Promise<{ lat: Float32Array; lon: Float32Array }>;
  export function glmStartTime(key: string): Date | null;
  export const GLM_BUCKET: string;
}
