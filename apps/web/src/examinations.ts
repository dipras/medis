export const examinationModules = [
  {
    key: "blood",
    label: "Tes darah",
    hint: "Darah utuh, serum, dan plasma",
    group: "laboratory",
  },
  {
    key: "laboratory",
    label: "Laboratorium lainnya",
    hint: "Urine, feses, dan pemeriksaan lab lainnya",
    group: "laboratory",
  },
  {
    key: "radiology",
    label: "Radiologi",
    hint: "Pemeriksaan pencitraan dan laporan radiologi",
    group: "radiology",
  },
  {
    key: "other",
    label: "Tes penunjang",
    hint: "Pemeriksaan penunjang di luar lab dan radiologi",
    group: "other",
  },
] as const;
export type ExaminationModule = (typeof examinationModules)[number]["key"];
export type ExaminationSelection = {
  module?: ExaminationModule;
  testId?: string;
};
export function matchesExaminationModule(
  test: any,
  module?: ExaminationModule,
) {
  if (!module) return true;
  const blood = test.allowedSpecimens.some((type: string) =>
    ["darah_utuh", "serum", "plasma"].includes(type),
  );
  return module === "blood" || module === "laboratory"
    ? test.category.group === "laboratory" &&
        (module === "blood" ? blood : !blood)
    : test.category.group === module;
}
