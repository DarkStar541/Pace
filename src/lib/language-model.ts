type ModelSession = {
  prompt(input: string, options: { signal: AbortSignal }): Promise<string>;
  destroy(): void;
};
type LocalLanguageModel = {
  availability(): Promise<string>;
  create(options: {
    initialPrompts?: { role: "system"; content: string }[];
    signal: AbortSignal;
  }): Promise<ModelSession>;
};

export const languageModel = () =>
  (globalThis as typeof globalThis & { LanguageModel?: LocalLanguageModel }).LanguageModel;

export type OnDeviceAvailability = "available" | "downloadable" | "unavailable";

export async function onDeviceCaptureAvailability(): Promise<OnDeviceAvailability> {
  try {
    const status = await languageModel()?.availability();
    if (status === "available") return status;
    if (status === "downloadable" || status === "downloading") return "downloadable";
  } catch {
    // Standard browser drafting remains available.
  }
  return "unavailable";
}

export async function downloadOnDeviceModel(signal: AbortSignal) {
  const model = languageModel();
  if (!model) throw new Error("On-device AI is unavailable.");
  const session = await model.create({ signal });
  session.destroy();
}
