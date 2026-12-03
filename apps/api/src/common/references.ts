import { BadRequestException } from "@nestjs/common";

const day = 86400000;
export function localDayStart(date: string, timeZone = "Asia/Jakarta") {
  const target = Date.parse(date + "T00:00:00Z");
  let instant = target;
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  for (let i = 0; i < 4; i++) {
    const parts = formatter.formatToParts(new Date(instant));
    const value = (type: string) =>
      Number(parts.find((p) => p.type === type)!.value);
    const shown = Date.UTC(
      value("year"),
      value("month") - 1,
      value("day"),
      value("hour"),
      value("minute"),
      value("second"),
    );
    const next = target - (shown - instant);
    if (next === instant) break;
    instant = next;
  }
  return new Date(instant);
}
function anniversary(birth: Date, months: number) {
  const year =
    birth.getUTCFullYear() + Math.floor((birth.getUTCMonth() + months) / 12);
  const month = (birth.getUTCMonth() + months) % 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(year, month, Math.min(birth.getUTCDate(), last));
}
export function calendarAge(
  birthDate: Date | string,
  examinedAt: Date | string,
  timeZone = "Asia/Jakarta",
) {
  const birth = new Date(new Date(birthDate).toISOString().slice(0, 10));
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(examinedAt));
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  const date = `${part("year")}-${part("month")}-${part("day")}`;
  const end = new Date(date);
  if (end < birth)
    throw new BadRequestException("Pemeriksaan sebelum tanggal lahir");
  let months =
    (end.getUTCFullYear() - birth.getUTCFullYear()) * 12 +
    end.getUTCMonth() -
    birth.getUTCMonth();
  if (end.getTime() < anniversary(birth, months)) months--;
  const days = Math.round((end.getTime() - birth.getTime()) / day);
  return {
    years: Math.floor(months / 12),
    months,
    weeks: Math.floor(days / 7),
    days,
    date,
    timeZone,
    policy: "completed-calendar-units; anniversary-clamped-to-last-day",
  };
}
export function selectReference(
  parameter: any,
  context: {
    age: ReturnType<typeof calendarAge>;
    sex: string;
    instrument?: string | null;
    method?: string | null;
    context?: string;
  },
) {
  const configured = parameter.references?.length
    ? parameter.references
    : [parameter.reference ?? { kind: "na" }];
  const matches = configured
    .filter((r: any) => {
      const age =
        context.age[
          (r.ageUnit ?? "years") as "years" | "months" | "weeks" | "days"
        ];
      return (
        (!r.sex || r.sex === context.sex) &&
        (r.ageMin === undefined || age >= r.ageMin) &&
        (r.ageMax === undefined ||
          (r.ageMaxExclusive ? age < r.ageMax : age <= r.ageMax)) &&
        (!r.instrument || r.instrument === context.instrument) &&
        (!r.method || r.method === (parameter.method || context.method)) &&
        (!r.context || r.context === context.context)
      );
    })
    .sort((a: any, b: any) => (b.priority ?? 0) - (a.priority ?? 0));
  if (
    matches.length > 1 &&
    (matches[0].priority ?? 0) === (matches[1].priority ?? 0)
  )
    throw new BadRequestException(
      `Nilai rujukan ${parameter.name} bertumpang tindih; tetapkan prioritas berbeda pada master`,
    );
  return {
    ...parameter,
    configuredReferences: configured,
    reference: matches[0] ?? {
      kind: "na",
      text: "Tidak ada nilai rujukan untuk konteks pasien ini",
    },
  };
}
export function refreshReferenceSnapshot(snapshot: any, record: any) {
  const age = calendarAge(
    record.patient.birthDate,
    record.examinedAt,
    process.env.FACILITY_TIMEZONE ?? "Asia/Jakarta",
  );
  const parameters = snapshot.parameters.map((p: any) =>
    selectReference(
      {
        ...p,
        references: p.configuredReferences ??
          p.references ?? [p.configuredReference ?? p.reference],
      },
      {
        age,
        sex: record.patient.sex,
        instrument: snapshot.instrument,
        method: snapshot.method,
        context: record.referenceContext,
      },
    ),
  );
  return {
    ...snapshot,
    parameters,
    ageAtExamination: age.years,
    calendarAge: age,
    patientContext: {
      birthDate: new Date(record.patient.birthDate).toISOString().slice(0, 10),
      sex: record.patient.sex,
      revision: record.patient.revision,
    },
  };
}
